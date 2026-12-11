import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Request } from 'express';
import { initializeApp, getApps, getApp, cert, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { AdminPermissions, AdminRole } from '../src/types/smm.ts';
import {
  createFullOwnerPermissions,
  DEFAULT_OWNER_EMAIL,
  normalizeEmail,
  sanitizePermissionsForAdmin,
} from '../src/utils/rbac.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveProjectConfigPath(): string {
  const candidates = [
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

const configPath = resolveProjectConfigPath();

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
  authDomain?: string;
}

export const firebaseConfig: FirebaseAppletConfig = JSON.parse(
  fs.readFileSync(configPath, 'utf8')
);

export function parseServiceAccountEnv(raw?: string): ServiceAccount | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const candidates = [trimmed];
  if (!trimmed.startsWith('{')) {
    try {
      candidates.push(Buffer.from(trimmed, 'base64').toString('utf8'));
    } catch {
      // Ignore invalid base64
    }
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      const projectId = typeof parsed.project_id === 'string' ? parsed.project_id : typeof parsed.projectId === 'string' ? parsed.projectId : '';
      const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email : typeof parsed.clientEmail === 'string' ? parsed.clientEmail : '';
      const privateKeyRaw = typeof parsed.private_key === 'string' ? parsed.private_key : typeof parsed.privateKey === 'string' ? parsed.privateKey : '';
      if (projectId && clientEmail && privateKeyRaw) {
        return {
          projectId,
          clientEmail,
          privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
        };
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

const serviceAccount = parseServiceAccountEnv(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);

const app = getApps().length
  ? getApp()
  : initializeApp(
      serviceAccount
        ? {
            credential: cert(serviceAccount),
            projectId: serviceAccount.projectId || firebaseConfig.projectId,
          }
        : {
            projectId: firebaseConfig.projectId,
          }
    );

export const adminAuth = getAuth(app);

const databaseId = firebaseConfig.firestoreDatabaseId?.trim();
export const adminDb =
  databaseId && databaseId !== '(default)'
    ? getFirestore(app, databaseId)
    : getFirestore(app);

export const ADMIN_SESSION_MAX_AGE_SECONDS = 12 * 60 * 60; // Default 12 hours

export function getConfiguredOwnerEmail(): string {
  const envVal = process.env.OWNER_EMAIL || process.env.ADMIN_EMAIL || DEFAULT_OWNER_EMAIL;
  return normalizeEmail(envVal) || DEFAULT_OWNER_EMAIL;
}

export function getConfiguredAdminEmail(): string {
  return getConfiguredOwnerEmail();
}

export function emailToInviteId(email: string): string {
  const norm = normalizeEmail(email).replace(/[^a-z0-9_-]/g, '_');
  return `inv_${norm}`.slice(0, 128);
}

export function getSafeClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

export function isIamPermissionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  const msg = typeof record.message === 'string' ? record.message : '';
  const lower = msg.toLowerCase();
  return (
    record.code === 7 ||
    record.code === 16 ||
    record.code === 'PERMISSION_DENIED' ||
    record.code === 'UNAUTHENTICATED' ||
    msg.includes('7 PERMISSION_DENIED') ||
    msg.includes('16 UNAUTHENTICATED') ||
    msg.includes('PERMISSION_DENIED') ||
    lower.includes('could not refresh access token') ||
    lower.includes('could not load the default credentials') ||
    lower.includes('unable to detect a project id') ||
    lower.includes('failed to determine project id') ||
    lower.includes('metadata.google.internal') ||
    lower.includes('credential implementation provided')
  );
}

export function isOwnerEmailMatch(decoded: DecodedIdToken): boolean {
  const configured = getConfiguredOwnerEmail();
  if (!configured) return false;
  const email = normalizeEmail(decoded.email);
  return Boolean(decoded.email_verified === true && email && email === configured);
}

export function isAdminEmailMatch(decoded: DecodedIdToken): boolean {
  return isOwnerEmailMatch(decoded);
}

export async function ensureUserAndAdminBootstrap(
  decoded: DecodedIdToken,
  fallbackName?: string
): Promise<{
  isAdmin: boolean;
  role: AdminRole;
  permissions: AdminPermissions;
  claimsUpdated: boolean;
  iamAvailable: boolean;
  suspendedAdmin?: boolean;
  profile: Record<string, unknown>;
}> {
  const email = (decoded.email || '').trim();
  const normEmail = normalizeEmail(email);
  const ownerMatch = isOwnerEmailMatch(decoded);
  const emptyPerms = sanitizePermissionsForAdmin(null);

  let role: AdminRole = ownerMatch ? 'owner' : 'user';
  let permissions: AdminPermissions = ownerMatch ? createFullOwnerPermissions() : emptyPerms;
  let claimsUpdated = false;
  let suspendedAdmin = false;

  try {
    const adminDocId = normEmail || decoded.uid;
    const adminRef = adminDb.collection('admins').doc(adminDocId);
    const legacyAdminRef = adminDocId !== decoded.uid ? adminDb.collection('admins').doc(decoded.uid) : null;
    const userRef = adminDb.collection('users').doc(decoded.uid);
    const inviteRef = normEmail ? adminDb.collection('adminInvites').doc(emailToInviteId(normEmail)) : null;

    const [adminSnapPrimary, adminSnapLegacy, userSnap, inviteSnap] = await Promise.all([
      adminRef.get(),
      legacyAdminRef ? legacyAdminRef.get() : Promise.resolve(null),
      userRef.get(),
      inviteRef ? inviteRef.get() : Promise.resolve(null),
    ]);
    const adminSnap = adminSnapPrimary.exists ? adminSnapPrimary : adminSnapLegacy;

    if (ownerMatch) {
      role = 'owner';
      permissions = createFullOwnerPermissions();
      await adminRef.set(
        {
          uid: adminDocId,
          email: normEmail,
          role: 'owner',
          status: 'Active',
          permissions,
          grantedBy: 'OWNER_EMAIL_BOOTSTRAP',
          lastLoginAt: FieldValue.serverTimestamp(),
          ...(adminSnapPrimary.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
        },
        { merge: true }
      );
    } else if (decoded.email_verified === true) {
      if (adminSnap && adminSnap.exists) {
        const aData = adminSnap.data()!;
        if (aData.status === 'Suspended') {
          suspendedAdmin = true;
          role = 'user';
          permissions = emptyPerms;
        } else {
          role = aData.role === 'owner' ? 'user' : 'admin';
          permissions = sanitizePermissionsForAdmin(aData.permissions);
          await adminSnap.ref.update({
            lastLoginAt: FieldValue.serverTimestamp(),
            email: normEmail || String(aData.email || ''),
          });
        }
      } else if (inviteRef && inviteSnap && inviteSnap.exists) {
        const inv = inviteSnap.data()!;
        if (inv.status === 'Pending') {
          role = 'admin';
          permissions = sanitizePermissionsForAdmin(inv.permissions);
          await Promise.all([
            adminRef.set({
              uid: adminDocId,
              email: normEmail,
              role: 'admin',
              status: 'Active',
              permissions,
              grantedBy: String(inv.invitedBy || getConfiguredOwnerEmail()),
              createdAt: FieldValue.serverTimestamp(),
              lastLoginAt: FieldValue.serverTimestamp(),
            }),
            inviteRef.update({
              status: 'Accepted',
              acceptedUid: decoded.uid,
              acceptedAt: FieldValue.serverTimestamp(),
            }),
          ]);
        }
      }
    }

    const isAdmin = role === 'owner' || role === 'admin';
    const expectedClaimRole = isAdmin ? role : 'user';
    if (
      decoded.admin !== isAdmin ||
      decoded.role !== expectedClaimRole
    ) {
      try {
        await adminAuth.setCustomUserClaims(decoded.uid, {
          admin: isAdmin,
          role: expectedClaimRole,
        });
        claimsUpdated = true;
      } catch (claimErr) {
        if (!isIamPermissionError(claimErr)) {
          console.error('[auth] Failed to sync custom claims:', claimErr);
        }
      }
    }

    if (!userSnap.exists) {
      const displayName =
        (typeof decoded.name === 'string' && decoded.name.trim()) ||
        fallbackName?.trim() ||
        email.split('@')[0] ||
        'Member';
      const newProfile = {
        uid: decoded.uid,
        name: displayName.slice(0, 120),
        email,
        role: expectedClaimRole,
        tier: isAdmin ? 'VIP' : 'Standard',
        status: 'Active',
        balance: 0,
        totalSpent: 0,
        ordersCount: 0,
        customRates: {},
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      await userRef.set(newProfile);
      return {
        isAdmin,
        role: expectedClaimRole,
        permissions,
        claimsUpdated,
        iamAvailable: true,
        suspendedAdmin,
        profile: {
          ...newProfile,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      };
    }

    const existingData = userSnap.data() || {};
    if (existingData.role !== expectedClaimRole) {
      await userRef.update({
        role: expectedClaimRole,
        updatedAt: FieldValue.serverTimestamp(),
      });
      existingData.role = expectedClaimRole;
    }

    return {
      isAdmin,
      role: expectedClaimRole,
      permissions,
      claimsUpdated,
      iamAvailable: true,
      suspendedAdmin,
      profile: existingData,
    };
  } catch (err) {
    if (isIamPermissionError(err)) {
      const fallbackRole: AdminRole = ownerMatch ? 'owner' : 'user';
      return {
        isAdmin: fallbackRole === 'owner',
        role: fallbackRole,
        permissions: fallbackRole === 'owner' ? createFullOwnerPermissions() : emptyPerms,
        claimsUpdated: false,
        iamAvailable: false,
        profile: {
          uid: decoded.uid,
          name: (typeof decoded.name === 'string' && decoded.name) || email.split('@')[0] || 'User',
          email,
          role: fallbackRole,
          tier: fallbackRole === 'owner' ? 'VIP' : 'Standard',
          status: 'Active',
          balance: 0,
          totalSpent: 0,
          ordersCount: 0,
        },
      };
    }
    throw err;
  }
}

export { FieldValue };
