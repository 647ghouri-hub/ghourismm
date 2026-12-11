import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { AdminPermissionKey, AdminPermissions, AdminRole } from '../../src/types/smm.ts';
import {
  createDefaultAdminPermissions,
  createFullOwnerPermissions,
  hasAdminPermission,
  isSessionExpired,
  sanitizePermissionsForAdmin,
} from '../../src/utils/rbac.ts';
import {
  adminAuth,
  adminDb,
  ensureUserAndAdminBootstrap,
  firebaseConfig,
  isIamPermissionError,
  isOwnerEmailMatch,
} from '../firebaseAdmin.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
  authToken?: string;
  isAdmin?: boolean;
  adminRole?: AdminRole;
  adminPermissions?: AdminPermissions;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

interface FirestoreRestDoc {
  fields?: Record<string, {
    stringValue?: string;
    booleanValue?: boolean;
    mapValue?: { fields?: Record<string, { booleanValue?: boolean }> };
  }>;
}

export async function fetchFirestoreDocViaCallerToken(
  collectionPath: string,
  docId: string,
  bearerToken: string
): Promise<{ ok: true; exists: boolean; doc?: FirestoreRestDoc } | { ok: false; status: number }> {
  const dbId = firebaseConfig.firestoreDatabaseId?.trim() || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/${collectionPath}/${encodeURIComponent(docId)}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 404) {
    return { ok: true, exists: false };
  }
  if (!res.ok) {
    return { ok: false, status: res.status };
  }
  const doc = (await res.json()) as FirestoreRestDoc;
  return { ok: true, exists: true, doc };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  try {
    // Do NOT pass checkRevoked=true — revocation check requires Firebase Auth Viewer IAM
    // which is unavailable on Starter Tier runtimes.
    const decoded = await adminAuth.verifyIdToken(token);
    req.authUser = decoded;
    req.authToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token. Please sign in again.' });
  }
}

export async function requireActiveUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAuth(req, res, async () => {
    const decoded = req.authUser!;
    try {
      const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
      if (userSnap.exists && userSnap.data()?.status === 'Suspended') {
        res.status(403).json({ error: 'Account is suspended. Contact support.' });
        return;
      }
      next();
    } catch (err) {
      if (isIamPermissionError(err) && req.authToken) {
        try {
          const restUser = await fetchFirestoreDocViaCallerToken('users', decoded.uid, req.authToken);
          if (restUser.ok && restUser.exists && restUser.doc?.fields?.status?.stringValue === 'Suspended') {
            res.status(403).json({ error: 'Account is suspended. Contact support.' });
            return;
          }
          next();
          return;
        } catch {
          // Fall through to 503 if REST verification itself fails
        }
      }
      if (isIamPermissionError(err)) {
        res.status(503).json({
          error: 'SERVER_IAM_REQUIRED',
          message:
            'Server-side Firestore access failed with PERMISSION_DENIED. Upgrade the Firebase project or grant IAM roles to the runtime service account.',
        });
        return;
      }
      res.status(500).json({ error: 'Failed to verify user account standing.' });
    }
  });
}

export async function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAuth(req, res, async () => {
    const decoded = req.authUser!;
    if (decoded.email_verified !== true) {
      res.status(403).json({ error: 'Verified email is required for administrator access.' });
      return;
    }

    const normEmail = (decoded.email || '').trim().toLowerCase();

    try {
      const [settingsSnap, emailAdminSnap, uidAdminSnap] = await Promise.all([
        adminDb.collection('settings').doc('site').get(),
        normEmail ? adminDb.collection('admins').doc(normEmail).get() : Promise.resolve(null),
        adminDb.collection('admins').doc(decoded.uid).get(),
      ]);
      const adminSnap = emailAdminSnap && emailAdminSnap.exists ? emailAdminSnap : uidAdminSnap;

      const sessionDuration =
        settingsSnap.exists && settingsSnap.data()?.adminSessionDuration === '7d' ? '7d' : '12h';
      const nowSeconds = Math.floor(Date.now() / 1000);
      const authTime = decoded.auth_time || decoded.iat || 0;
      if (isSessionExpired(authTime, nowSeconds, sessionDuration)) {
        res.status(401).json({
          error: 'ADMIN_SESSION_EXPIRED',
          message: `Admin session expired after ${sessionDuration === '7d' ? '7 days' : '12 hours'}. Please sign in again.`,
        });
        return;
      }

      if (isOwnerEmailMatch(decoded)) {
        if (!adminSnap.exists) {
          await ensureUserAndAdminBootstrap(decoded).catch(() => {});
        }
        req.isAdmin = true;
        req.adminRole = 'owner';
        req.adminPermissions = createFullOwnerPermissions();
        next();
        return;
      }

      if (!adminSnap.exists) {
        const boot = await ensureUserAndAdminBootstrap(decoded);
        if (!boot.isAdmin) {
          res.status(403).json({ error: 'Administrator privileges required.' });
          return;
        }
        req.isAdmin = true;
        req.adminRole = boot.role;
        req.adminPermissions = boot.permissions;
        next();
        return;
      }

      const adminData = adminSnap.data()!;
      if (adminData.status === 'Suspended') {
        res.status(403).json({ error: 'Your administrator access has been suspended by the Owner.' });
        return;
      }

      req.isAdmin = true;
      req.adminRole = 'admin';
      req.adminPermissions =
        adminData.permissions && typeof adminData.permissions === 'object'
          ? sanitizePermissionsForAdmin(adminData.permissions)
          : createDefaultAdminPermissions();
      next();
    } catch (err) {
      // Starter Tier / missing server IAM fallback: verify owner match or check caller's own
      // admins/{email} document via Firestore REST using the caller's own Firebase ID token.
      if (isIamPermissionError(err) && req.authToken) {
        try {
          let sessionDuration: '12h' | '7d' = '12h';
          const siteRest = await fetchFirestoreDocViaCallerToken('settings', 'site', req.authToken).catch(() => null);
          if (siteRest && siteRest.ok && siteRest.exists && siteRest.doc?.fields?.adminSessionDuration?.stringValue === '7d') {
            sessionDuration = '7d';
          }
          const nowSeconds = Math.floor(Date.now() / 1000);
          const authTime = decoded.auth_time || decoded.iat || 0;
          if (isSessionExpired(authTime, nowSeconds, sessionDuration)) {
            res.status(401).json({
              error: 'ADMIN_SESSION_EXPIRED',
              message: `Admin session expired after ${sessionDuration === '7d' ? '7 days' : '12 hours'}. Please sign in again.`,
            });
            return;
          }

          if (isOwnerEmailMatch(decoded)) {
            req.isAdmin = true;
            req.adminRole = 'owner';
            req.adminPermissions = createFullOwnerPermissions();
            next();
            return;
          }

          let adminRest = normEmail
            ? await fetchFirestoreDocViaCallerToken('admins', normEmail, req.authToken)
            : ({ ok: true, exists: false } as const);
          if (!adminRest.ok || !adminRest.exists || !adminRest.doc?.fields) {
            const uidRest = await fetchFirestoreDocViaCallerToken('admins', decoded.uid, req.authToken).catch(
              () => ({ ok: false as const, status: 500 })
            );
            if (uidRest.ok && uidRest.exists && uidRest.doc?.fields) {
              adminRest = uidRest;
            }
          }
          if (!adminRest.ok || !adminRest.exists || !adminRest.doc?.fields) {
            res.status(403).json({
              error: 'Administrator privileges required.',
              message: !adminRest.ok
                ? `Could not verify administrator record (Firestore status ${adminRest.status}).`
                : 'No active administrator record found for this account.',
            });
            return;
          }

          const fields = adminRest.doc.fields;
          if (fields.status?.stringValue === 'Suspended') {
            res.status(403).json({ error: 'Your administrator access has been suspended by the Owner.' });
            return;
          }

          const rawPermFields = fields.permissions?.mapValue?.fields;
          let resolvedPerms: AdminPermissions;
          if (rawPermFields) {
            const parsedPerms: Record<string, boolean> = {};
            for (const [k, v] of Object.entries(rawPermFields)) {
              parsedPerms[k] = Boolean(v?.booleanValue);
            }
            resolvedPerms = sanitizePermissionsForAdmin(parsedPerms);
          } else {
            resolvedPerms = createDefaultAdminPermissions();
          }

          req.isAdmin = true;
          req.adminRole = 'admin';
          req.adminPermissions = resolvedPerms;
          next();
          return;
        } catch {
          // Fall through to 503 if REST verification cannot be reached
        }
      }

      if (isIamPermissionError(err)) {
        res.status(503).json({
          error: 'SERVER_IAM_REQUIRED',
          message:
            'Server-side Firestore access failed with PERMISSION_DENIED. Grant IAM roles to the runtime service account.',
        });
        return;
      }
      res.status(500).json({ error: 'Failed to verify administrator standing.' });
    }
  });
}

export async function requireOwner(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAdmin(req, res, async () => {
    if (req.adminRole !== 'owner') {
      res.status(403).json({ error: 'Only the Owner can perform this action.' });
      return;
    }
    next();
  });
}

export function requirePermission(permission: AdminPermissionKey) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    await requireAdmin(req, res, async () => {
      if (!hasAdminPermission(req.adminRole, req.adminPermissions, permission)) {
        res.status(403).json({
          error: 'INSUFFICIENT_PERMISSION',
          message: `Missing required permission: ${permission}.`,
        });
        return;
      }
      next();
    });
  };
}
