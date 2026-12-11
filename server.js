// server.ts
import "dotenv/config";
import fs3 from "node:fs";
import path3 from "node:path";
import { fileURLToPath as fileURLToPath3 } from "node:url";
import express from "express";

// server/routes/apiRoutes.ts
import { Router } from "express";
import rateLimit from "express-rate-limit";

// server/firebaseAdmin.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp, getApps, getApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

// src/utils/rbac.ts
var DEFAULT_OWNER_EMAIL = "647ghouri@gmail.com";
var GRANTABLE_PERMISSION_KEYS = [
  "manageServices",
  "manageProviders",
  "manageUsers",
  "manageOrders",
  "managePayments",
  "manageTickets",
  "manageSettings"
];
var ALL_PERMISSION_KEYS = [
  ...GRANTABLE_PERMISSION_KEYS,
  "manageAdmins"
];
function createFullOwnerPermissions() {
  return {
    manageServices: true,
    manageProviders: true,
    manageUsers: true,
    manageOrders: true,
    managePayments: true,
    manageTickets: true,
    manageSettings: true,
    manageAdmins: true
  };
}
function createDefaultAdminPermissions() {
  return {
    manageServices: true,
    manageProviders: false,
    manageUsers: false,
    manageOrders: true,
    managePayments: false,
    manageTickets: true,
    manageSettings: false,
    manageAdmins: false
  };
}
function sanitizePermissionsForAdmin(input) {
  const safe = {
    manageServices: false,
    manageProviders: false,
    manageUsers: false,
    manageOrders: false,
    managePayments: false,
    manageTickets: false,
    manageSettings: false,
    manageAdmins: false
  };
  if (input && typeof input === "object") {
    for (const key of GRANTABLE_PERMISSION_KEYS) {
      safe[key] = input[key] === true;
    }
  }
  safe.manageAdmins = false;
  return safe;
}
function hasAdminPermission(role, permissions, required) {
  if (role === "owner") return true;
  if (role !== "admin") return false;
  if (required === "manageAdmins") return false;
  return Boolean(permissions && permissions[required] === true);
}
function normalizeEmail(email) {
  return (email || "").trim().toLowerCase();
}
function isOwnerEmail(email, configuredOwnerEmail = DEFAULT_OWNER_EMAIL) {
  const norm = normalizeEmail(email);
  const ownerNorm = normalizeEmail(configuredOwnerEmail);
  return Boolean(norm && ownerNorm && norm === ownerNorm);
}
function resolveSessionMaxAgeSeconds(duration) {
  return duration === "7d" ? 7 * 24 * 60 * 60 : 12 * 60 * 60;
}
function isSessionExpired(authTimeSeconds, nowSeconds, duration) {
  const maxAge = resolveSessionMaxAgeSeconds(duration);
  if (!Number.isFinite(authTimeSeconds) || authTimeSeconds <= 0) return true;
  return nowSeconds - authTimeSeconds > maxAge;
}
function canModifyAdminTarget(params) {
  if (params.actorRole !== "owner") {
    return { allowed: false, reason: "Only the Owner can manage team administrators." };
  }
  if (params.targetRole === "owner" || params.targetUid === params.actorUid || isOwnerEmail(params.targetEmail, params.ownerEmail)) {
    return { allowed: false, reason: "The Owner account is permanent and cannot be modified or removed." };
  }
  return { allowed: true };
}

// server/firebaseAdmin.ts
var __dirname = path.dirname(fileURLToPath(import.meta.url));
function resolveProjectConfigPath() {
  const candidates = [
    path.resolve(__dirname, "firebase-applet-config.json"),
    path.resolve(__dirname, "..", "firebase-applet-config.json"),
    path.resolve(process.cwd(), "firebase-applet-config.json")
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}
var configPath = resolveProjectConfigPath();
var firebaseConfig = JSON.parse(
  fs.readFileSync(configPath, "utf8")
);
function parseServiceAccountEnv(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  const candidates = [trimmed];
  if (!trimmed.startsWith("{")) {
    try {
      candidates.push(Buffer.from(trimmed, "base64").toString("utf8"));
    } catch {
    }
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      const projectId = typeof parsed.project_id === "string" ? parsed.project_id : typeof parsed.projectId === "string" ? parsed.projectId : "";
      const clientEmail = typeof parsed.client_email === "string" ? parsed.client_email : typeof parsed.clientEmail === "string" ? parsed.clientEmail : "";
      const privateKeyRaw = typeof parsed.private_key === "string" ? parsed.private_key : typeof parsed.privateKey === "string" ? parsed.privateKey : "";
      if (projectId && clientEmail && privateKeyRaw) {
        return {
          projectId,
          clientEmail,
          privateKey: privateKeyRaw.replace(/\\n/g, "\n")
        };
      }
    } catch {
    }
  }
  return null;
}
var serviceAccount = parseServiceAccountEnv(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
var app = getApps().length ? getApp() : initializeApp(
  serviceAccount ? {
    credential: cert(serviceAccount),
    projectId: serviceAccount.projectId || firebaseConfig.projectId
  } : {
    projectId: firebaseConfig.projectId
  }
);
var adminAuth = getAuth(app);
var databaseId = firebaseConfig.firestoreDatabaseId?.trim();
var adminDb = databaseId && databaseId !== "(default)" ? getFirestore(app, databaseId) : getFirestore(app);
var ADMIN_SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;
function getConfiguredOwnerEmail() {
  const envVal = process.env.OWNER_EMAIL || process.env.ADMIN_EMAIL || DEFAULT_OWNER_EMAIL;
  return normalizeEmail(envVal) || DEFAULT_OWNER_EMAIL;
}
function emailToInviteId(email) {
  const norm = normalizeEmail(email).replace(/[^a-z0-9_-]/g, "_");
  return `inv_${norm}`.slice(0, 128);
}
function getSafeClientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket?.remoteAddress || "unknown").slice(0, 64);
}
function isIamPermissionError(err) {
  if (!err || typeof err !== "object") return false;
  const record = err;
  const msg = typeof record.message === "string" ? record.message : "";
  const lower = msg.toLowerCase();
  return record.code === 7 || record.code === 16 || record.code === "PERMISSION_DENIED" || record.code === "UNAUTHENTICATED" || msg.includes("7 PERMISSION_DENIED") || msg.includes("16 UNAUTHENTICATED") || msg.includes("PERMISSION_DENIED") || lower.includes("could not refresh access token") || lower.includes("could not load the default credentials") || lower.includes("unable to detect a project id") || lower.includes("failed to determine project id") || lower.includes("metadata.google.internal") || lower.includes("credential implementation provided");
}
function isOwnerEmailMatch(decoded) {
  const configured = getConfiguredOwnerEmail();
  if (!configured) return false;
  const email = normalizeEmail(decoded.email);
  return Boolean(decoded.email_verified === true && email && email === configured);
}
async function ensureUserAndAdminBootstrap(decoded, fallbackName) {
  const email = (decoded.email || "").trim();
  const normEmail = normalizeEmail(email);
  const ownerMatch = isOwnerEmailMatch(decoded);
  const emptyPerms = sanitizePermissionsForAdmin(null);
  let role = ownerMatch ? "owner" : "user";
  let permissions = ownerMatch ? createFullOwnerPermissions() : emptyPerms;
  let claimsUpdated = false;
  let suspendedAdmin = false;
  try {
    const adminDocId = normEmail || decoded.uid;
    const adminRef = adminDb.collection("admins").doc(adminDocId);
    const legacyAdminRef = adminDocId !== decoded.uid ? adminDb.collection("admins").doc(decoded.uid) : null;
    const userRef = adminDb.collection("users").doc(decoded.uid);
    const inviteRef = normEmail ? adminDb.collection("adminInvites").doc(emailToInviteId(normEmail)) : null;
    const [adminSnapPrimary, adminSnapLegacy, userSnap, inviteSnap] = await Promise.all([
      adminRef.get(),
      legacyAdminRef ? legacyAdminRef.get() : Promise.resolve(null),
      userRef.get(),
      inviteRef ? inviteRef.get() : Promise.resolve(null)
    ]);
    const adminSnap = adminSnapPrimary.exists ? adminSnapPrimary : adminSnapLegacy;
    if (ownerMatch) {
      role = "owner";
      permissions = createFullOwnerPermissions();
      await adminRef.set(
        {
          uid: adminDocId,
          email: normEmail,
          role: "owner",
          status: "Active",
          permissions,
          grantedBy: "OWNER_EMAIL_BOOTSTRAP",
          lastLoginAt: FieldValue.serverTimestamp(),
          ...adminSnapPrimary.exists ? {} : { createdAt: FieldValue.serverTimestamp() }
        },
        { merge: true }
      );
    } else if (decoded.email_verified === true) {
      if (adminSnap && adminSnap.exists) {
        const aData = adminSnap.data();
        if (aData.status === "Suspended") {
          suspendedAdmin = true;
          role = "user";
          permissions = emptyPerms;
        } else {
          role = aData.role === "owner" ? "user" : "admin";
          permissions = sanitizePermissionsForAdmin(aData.permissions);
          await adminSnap.ref.update({
            lastLoginAt: FieldValue.serverTimestamp(),
            email: normEmail || String(aData.email || "")
          });
        }
      } else if (inviteRef && inviteSnap && inviteSnap.exists) {
        const inv = inviteSnap.data();
        if (inv.status === "Pending") {
          role = "admin";
          permissions = sanitizePermissionsForAdmin(inv.permissions);
          await Promise.all([
            adminRef.set({
              uid: adminDocId,
              email: normEmail,
              role: "admin",
              status: "Active",
              permissions,
              grantedBy: String(inv.invitedBy || getConfiguredOwnerEmail()),
              createdAt: FieldValue.serverTimestamp(),
              lastLoginAt: FieldValue.serverTimestamp()
            }),
            inviteRef.update({
              status: "Accepted",
              acceptedUid: decoded.uid,
              acceptedAt: FieldValue.serverTimestamp()
            })
          ]);
        }
      }
    }
    const isAdmin = role === "owner" || role === "admin";
    const expectedClaimRole = isAdmin ? role : "user";
    if (decoded.admin !== isAdmin || decoded.role !== expectedClaimRole) {
      try {
        await adminAuth.setCustomUserClaims(decoded.uid, {
          admin: isAdmin,
          role: expectedClaimRole
        });
        claimsUpdated = true;
      } catch (claimErr) {
        if (!isIamPermissionError(claimErr)) {
          console.error("[auth] Failed to sync custom claims:", claimErr);
        }
      }
    }
    if (!userSnap.exists) {
      const displayName = typeof decoded.name === "string" && decoded.name.trim() || fallbackName?.trim() || email.split("@")[0] || "Member";
      const newProfile = {
        uid: decoded.uid,
        name: displayName.slice(0, 120),
        email,
        role: expectedClaimRole,
        tier: isAdmin ? "VIP" : "Standard",
        status: "Active",
        balance: 0,
        totalSpent: 0,
        ordersCount: 0,
        customRates: {},
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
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
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        }
      };
    }
    const existingData = userSnap.data() || {};
    if (existingData.role !== expectedClaimRole) {
      await userRef.update({
        role: expectedClaimRole,
        updatedAt: FieldValue.serverTimestamp()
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
      profile: existingData
    };
  } catch (err) {
    if (isIamPermissionError(err)) {
      const fallbackRole = ownerMatch ? "owner" : "user";
      return {
        isAdmin: fallbackRole === "owner",
        role: fallbackRole,
        permissions: fallbackRole === "owner" ? createFullOwnerPermissions() : emptyPerms,
        claimsUpdated: false,
        iamAvailable: false,
        profile: {
          uid: decoded.uid,
          name: typeof decoded.name === "string" && decoded.name || email.split("@")[0] || "User",
          email,
          role: fallbackRole,
          tier: fallbackRole === "owner" ? "VIP" : "Standard",
          status: "Active",
          balance: 0,
          totalSpent: 0,
          ordersCount: 0
        }
      };
    }
    throw err;
  }
}

// server/crypto.ts
import crypto from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
var warnedFallback = false;
var cachedProjectId = null;
function getFallbackProjectId() {
  if (cachedProjectId !== null) return cachedProjectId;
  try {
    const __dirname3 = path2.dirname(fileURLToPath2(import.meta.url));
    const candidates = [
      path2.resolve(__dirname3, "firebase-applet-config.json"),
      path2.resolve(__dirname3, "..", "firebase-applet-config.json"),
      path2.resolve(process.cwd(), "firebase-applet-config.json")
    ];
    const configPath2 = candidates.find((p) => fs2.existsSync(p));
    if (configPath2) {
      const parsed = JSON.parse(fs2.readFileSync(configPath2, "utf8"));
      cachedProjectId = parsed.projectId?.trim() || process.env.GOOGLE_CLOUD_PROJECT || "local";
    } else {
      cachedProjectId = process.env.GOOGLE_CLOUD_PROJECT || "local";
    }
  } catch {
    cachedProjectId = process.env.GOOGLE_CLOUD_PROJECT || "local";
  }
  return cachedProjectId;
}
function getEncryptionKey() {
  const envSecret = process.env.PROVIDER_ENCRYPTION_KEY?.trim();
  if (!envSecret && !warnedFallback) {
    warnedFallback = true;
    console.warn(
      "[security] PROVIDER_ENCRYPTION_KEY is not set; using deterministic project fallback key derivation. Set a 32+ char PROVIDER_ENCRYPTION_KEY in production."
    );
  }
  const seed = envSecret || `ghourismm-key-${getFallbackProjectId()}`;
  return crypto.createHash("sha256").update(seed).digest();
}
function encryptSecret(plaintext) {
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}
function decryptSecret(payload) {
  const parts = String(payload || "").split(":");
  if (parts.length !== 3) {
    throw new Error("Stored API key is missing or corrupted. Please edit the provider and re-save its API key.");
  }
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const iv = Buffer.from(ivHex, "hex");
    const tag = Buffer.from(tagHex, "hex");
    const data = Buffer.from(dataHex, "hex");
    const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Stored API key could not be decrypted. Please edit the provider and re-save its API key.");
  }
}
function sha256Hex(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}
function maskSecretKey(rawKey) {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) {
    return trimmed.length <= 2 ? "****" : `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-4)}`;
}
function generateUserApiKey() {
  return `sp_live_${crypto.randomBytes(18).toString("hex")}`;
}

// server/middleware/auth.ts
function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token || null;
}
async function fetchFirestoreDocViaCallerToken(collectionPath, docId, bearerToken) {
  const dbId = firebaseConfig.firestoreDatabaseId?.trim() || "(default)";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/${collectionPath}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      Accept: "application/json"
    }
  });
  if (res.status === 404) {
    return { ok: true, exists: false };
  }
  if (!res.ok) {
    return { ok: false, status: res.status };
  }
  const doc = await res.json();
  return { ok: true, exists: true, doc };
}
async function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Missing Authorization Bearer token." });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authUser = decoded;
    req.authToken = token;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired Firebase ID token. Please sign in again." });
  }
}
async function requireActiveUser(req, res, next) {
  await requireAuth(req, res, async () => {
    const decoded = req.authUser;
    try {
      const userSnap = await adminDb.collection("users").doc(decoded.uid).get();
      if (userSnap.exists && userSnap.data()?.status === "Suspended") {
        res.status(403).json({ error: "Account is suspended. Contact support." });
        return;
      }
      next();
    } catch (err) {
      if (isIamPermissionError(err) && req.authToken) {
        try {
          const restUser = await fetchFirestoreDocViaCallerToken("users", decoded.uid, req.authToken);
          if (restUser.ok && restUser.exists && restUser.doc?.fields?.status?.stringValue === "Suspended") {
            res.status(403).json({ error: "Account is suspended. Contact support." });
            return;
          }
          next();
          return;
        } catch {
        }
      }
      if (isIamPermissionError(err)) {
        res.status(503).json({
          error: "SERVER_IAM_REQUIRED",
          message: "Server-side Firestore access failed with PERMISSION_DENIED. Upgrade the Firebase project or grant IAM roles to the runtime service account."
        });
        return;
      }
      res.status(500).json({ error: "Failed to verify user account standing." });
    }
  });
}
async function requireAdmin(req, res, next) {
  await requireAuth(req, res, async () => {
    const decoded = req.authUser;
    if (decoded.email_verified !== true) {
      res.status(403).json({ error: "Verified email is required for administrator access." });
      return;
    }
    const normEmail = (decoded.email || "").trim().toLowerCase();
    try {
      const [settingsSnap, emailAdminSnap, uidAdminSnap] = await Promise.all([
        adminDb.collection("settings").doc("site").get(),
        normEmail ? adminDb.collection("admins").doc(normEmail).get() : Promise.resolve(null),
        adminDb.collection("admins").doc(decoded.uid).get()
      ]);
      const adminSnap = emailAdminSnap && emailAdminSnap.exists ? emailAdminSnap : uidAdminSnap;
      const sessionDuration = settingsSnap.exists && settingsSnap.data()?.adminSessionDuration === "7d" ? "7d" : "12h";
      const nowSeconds = Math.floor(Date.now() / 1e3);
      const authTime = decoded.auth_time || decoded.iat || 0;
      if (isSessionExpired(authTime, nowSeconds, sessionDuration)) {
        res.status(401).json({
          error: "ADMIN_SESSION_EXPIRED",
          message: `Admin session expired after ${sessionDuration === "7d" ? "7 days" : "12 hours"}. Please sign in again.`
        });
        return;
      }
      if (isOwnerEmailMatch(decoded)) {
        if (!adminSnap.exists) {
          await ensureUserAndAdminBootstrap(decoded).catch(() => {
          });
        }
        req.isAdmin = true;
        req.adminRole = "owner";
        req.adminPermissions = createFullOwnerPermissions();
        next();
        return;
      }
      if (!adminSnap.exists) {
        const boot = await ensureUserAndAdminBootstrap(decoded);
        if (!boot.isAdmin) {
          res.status(403).json({ error: "Administrator privileges required." });
          return;
        }
        req.isAdmin = true;
        req.adminRole = boot.role;
        req.adminPermissions = boot.permissions;
        next();
        return;
      }
      const adminData = adminSnap.data();
      if (adminData.status === "Suspended") {
        res.status(403).json({ error: "Your administrator access has been suspended by the Owner." });
        return;
      }
      req.isAdmin = true;
      req.adminRole = "admin";
      req.adminPermissions = adminData.permissions && typeof adminData.permissions === "object" ? sanitizePermissionsForAdmin(adminData.permissions) : createDefaultAdminPermissions();
      next();
    } catch (err) {
      if (isIamPermissionError(err) && req.authToken) {
        try {
          let sessionDuration = "12h";
          const siteRest = await fetchFirestoreDocViaCallerToken("settings", "site", req.authToken).catch(() => null);
          if (siteRest && siteRest.ok && siteRest.exists && siteRest.doc?.fields?.adminSessionDuration?.stringValue === "7d") {
            sessionDuration = "7d";
          }
          const nowSeconds = Math.floor(Date.now() / 1e3);
          const authTime = decoded.auth_time || decoded.iat || 0;
          if (isSessionExpired(authTime, nowSeconds, sessionDuration)) {
            res.status(401).json({
              error: "ADMIN_SESSION_EXPIRED",
              message: `Admin session expired after ${sessionDuration === "7d" ? "7 days" : "12 hours"}. Please sign in again.`
            });
            return;
          }
          if (isOwnerEmailMatch(decoded)) {
            req.isAdmin = true;
            req.adminRole = "owner";
            req.adminPermissions = createFullOwnerPermissions();
            next();
            return;
          }
          let adminRest = normEmail ? await fetchFirestoreDocViaCallerToken("admins", normEmail, req.authToken) : { ok: true, exists: false };
          if (!adminRest.ok || !adminRest.exists || !adminRest.doc?.fields) {
            const uidRest = await fetchFirestoreDocViaCallerToken("admins", decoded.uid, req.authToken).catch(
              () => ({ ok: false, status: 500 })
            );
            if (uidRest.ok && uidRest.exists && uidRest.doc?.fields) {
              adminRest = uidRest;
            }
          }
          if (!adminRest.ok || !adminRest.exists || !adminRest.doc?.fields) {
            res.status(403).json({
              error: "Administrator privileges required.",
              message: !adminRest.ok ? `Could not verify administrator record (Firestore status ${adminRest.status}).` : "No active administrator record found for this account."
            });
            return;
          }
          const fields = adminRest.doc.fields;
          if (fields.status?.stringValue === "Suspended") {
            res.status(403).json({ error: "Your administrator access has been suspended by the Owner." });
            return;
          }
          const rawPermFields = fields.permissions?.mapValue?.fields;
          let resolvedPerms;
          if (rawPermFields) {
            const parsedPerms = {};
            for (const [k, v] of Object.entries(rawPermFields)) {
              parsedPerms[k] = Boolean(v?.booleanValue);
            }
            resolvedPerms = sanitizePermissionsForAdmin(parsedPerms);
          } else {
            resolvedPerms = createDefaultAdminPermissions();
          }
          req.isAdmin = true;
          req.adminRole = "admin";
          req.adminPermissions = resolvedPerms;
          next();
          return;
        } catch {
        }
      }
      if (isIamPermissionError(err)) {
        res.status(503).json({
          error: "SERVER_IAM_REQUIRED",
          message: "Server-side Firestore access failed with PERMISSION_DENIED. Grant IAM roles to the runtime service account."
        });
        return;
      }
      res.status(500).json({ error: "Failed to verify administrator standing." });
    }
  });
}
async function requireOwner(req, res, next) {
  await requireAdmin(req, res, async () => {
    if (req.adminRole !== "owner") {
      res.status(403).json({ error: "Only the Owner can perform this action." });
      return;
    }
    next();
  });
}
function requirePermission(permission) {
  return async (req, res, next) => {
    await requireAdmin(req, res, async () => {
      if (!hasAdminPermission(req.adminRole, req.adminPermissions, permission)) {
        res.status(403).json({
          error: "INSUFFICIENT_PERMISSION",
          message: `Missing required permission: ${permission}.`
        });
        return;
      }
      next();
    });
  };
}

// server/logic/ordersAndLedger.ts
import crypto2 from "node:crypto";

// server/adapters/providerAdapter.ts
import dns from "node:dns/promises";
import net from "node:net";

// src/utils/smm.ts
function roundCurrency(value, decimals = 4) {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}
function resolveEffectiveRate(baseRatePer1000, serviceId, customRates) {
  if (customRates) {
    const override = customRates[String(serviceId)];
    if (typeof override === "number" && Number.isFinite(override) && override >= 0) {
      return override;
    }
  }
  return Number.isFinite(baseRatePer1000) && baseRatePer1000 >= 0 ? baseRatePer1000 : 0;
}
function calculateOrderCharge(ratePer1000, quantity, serviceType = "Default", runs = 1) {
  if (!Number.isFinite(ratePer1000) || !Number.isFinite(quantity) || quantity <= 0 || ratePer1000 < 0) {
    return 0;
  }
  if (serviceType === "Package") {
    return roundCurrency(ratePer1000, 4);
  }
  const safeRuns = serviceType === "Drip-feed" ? Math.max(1, Math.floor(runs || 1)) : 1;
  const raw = ratePer1000 * quantity * safeRuns / 1e3;
  return roundCurrency(raw, 4);
}
function parseCustomComments(comments) {
  if (!comments) return [];
  return comments.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
}
function validateOrderInput(service, link, quantity, userBalance, options) {
  if (!service) {
    return { valid: false, error: "Please select a service first.", charge: 0, effectiveQuantity: 0, effectiveRate: 0 };
  }
  if (!service.enabled) {
    return { valid: false, error: "This service is temporarily unavailable.", charge: 0, effectiveQuantity: 0, effectiveRate: 0 };
  }
  const trimmedLink = link.trim();
  if (!trimmedLink) {
    return { valid: false, error: "Please enter a valid target URL or handle.", charge: 0, effectiveQuantity: 0, effectiveRate: 0 };
  }
  if (!/^https?:\/\/.+/i.test(trimmedLink) && !trimmedLink.startsWith("@")) {
    return {
      valid: false,
      error: "Target link must start with https://, http://, or @handle.",
      charge: 0,
      effectiveQuantity: 0,
      effectiveRate: 0
    };
  }
  const serviceType = service.serviceType || "Default";
  let effectiveQuantity = quantity;
  let runs = 1;
  if (serviceType === "Package") {
    effectiveQuantity = 1;
  } else if (serviceType === "Custom Comments") {
    const lines = parseCustomComments(options?.comments);
    if (lines.length === 0) {
      return {
        valid: false,
        error: "Custom Comments requires at least one comment (one per line).",
        charge: 0,
        effectiveQuantity: 0,
        effectiveRate: 0
      };
    }
    effectiveQuantity = lines.length;
  } else if (serviceType === "Drip-feed") {
    const reqRuns = Number(options?.runs ?? 1);
    const reqInterval = Number(options?.interval ?? 0);
    if (!Number.isInteger(reqRuns) || reqRuns < 2 || reqRuns > 200) {
      return {
        valid: false,
        error: "Drip-feed requires between 2 and 200 runs.",
        charge: 0,
        effectiveQuantity: 0,
        effectiveRate: 0
      };
    }
    if (!Number.isInteger(reqInterval) || reqInterval < 5 || reqInterval > 10080) {
      return {
        valid: false,
        error: "Drip-feed interval must be between 5 and 10,080 minutes.",
        charge: 0,
        effectiveQuantity: 0,
        effectiveRate: 0
      };
    }
    runs = reqRuns;
  }
  if (!Number.isInteger(effectiveQuantity) || effectiveQuantity <= 0) {
    return { valid: false, error: "Quantity must be a positive whole number.", charge: 0, effectiveQuantity: 0, effectiveRate: 0 };
  }
  if (serviceType !== "Package") {
    if (effectiveQuantity < service.min) {
      return {
        valid: false,
        error: `Minimum quantity for this service is ${service.min.toLocaleString()}.`,
        charge: 0,
        effectiveQuantity,
        effectiveRate: 0
      };
    }
    if (effectiveQuantity > service.max) {
      return {
        valid: false,
        error: `Maximum quantity for this service is ${service.max.toLocaleString()}.`,
        charge: 0,
        effectiveQuantity,
        effectiveRate: 0
      };
    }
  }
  const effectiveRate = resolveEffectiveRate(service.ratePer1000, service.id, options?.customRates);
  const charge = calculateOrderCharge(effectiveRate, effectiveQuantity, serviceType, runs);
  if (charge > userBalance) {
    return {
      valid: false,
      error: `Insufficient wallet balance ($${userBalance.toFixed(2)} available, $${charge.toFixed(2)} required).`,
      charge,
      effectiveQuantity,
      effectiveRate
    };
  }
  return {
    valid: true,
    charge,
    effectiveQuantity: serviceType === "Drip-feed" ? effectiveQuantity * runs : effectiveQuantity,
    effectiveRate
  };
}
function computeRefundAmount(charge, quantity, remains, status, alreadyRefunded = 0) {
  if (!Number.isFinite(charge) || charge <= 0) return 0;
  let targetRefund = 0;
  if (status === "Canceled" || status === "Failed") {
    targetRefund = charge;
  } else if (status === "Partial") {
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(remains) || remains <= 0) {
      return 0;
    }
    const clampedRemains = Math.min(remains, quantity);
    targetRefund = roundCurrency(charge * clampedRemains / quantity, 4);
  }
  const delta = roundCurrency(targetRefund - Math.max(0, alreadyRefunded), 4);
  return delta > 0 ? delta : 0;
}
function detectPriceChange(oldProviderRate, newProviderRate) {
  if (!Number.isFinite(oldProviderRate) || !Number.isFinite(newProviderRate)) return false;
  return Math.abs(oldProviderRate - newProviderRate) >= 1e-4;
}
function computeResellerPrice(providerRate, marginPercent) {
  if (!Number.isFinite(providerRate) || providerRate < 0) return 0;
  const safeMargin = Number.isFinite(marginPercent) ? Math.max(0, marginPercent) : 0;
  const computed = providerRate * (1 + safeMargin / 100);
  return Math.round(computed * 100) / 100;
}

// src/utils/autoPurchase.ts
var PERMANENT_ERROR_PATTERNS = [
  {
    pattern: /invalid[\s_-]*link|bad[\s_-]*link|link.*(invalid|not valid|incorrect|private|unreachable)/i,
    message: "Provider rejected target link (invalid or unreachable link). Order refunded automatically."
  },
  {
    pattern: /\b(min|max)\b.*(error|limit|quantity|amount|exceed|below|above)|quantity.*(less|greater|min|max|invalid)/i,
    message: "Provider rejected order quantity (outside upstream min/max bounds). Order refunded automatically."
  },
  {
    pattern: /service.*(disabled|unavailable|inactive|not found|removed|closed)|incorrect service/i,
    message: "Upstream provider service is disabled or unavailable. Order refunded automatically."
  },
  {
    pattern: /duplicate order|active order already exists|already.*pending.*link/i,
    message: "Provider reported a duplicate active order for this link. Order refunded automatically."
  }
];
var TIMEOUT_PATTERNS = /timed?\s*out|timeout|aborted|abortError|etimedout|econnreset|socket hang up|esockettimedout|gateway time-?out|504/i;
function classifyProviderError(rawError, isTimeoutHint = false) {
  const msg = String(rawError || "Unknown provider error").trim();
  if (isTimeoutHint || TIMEOUT_PATTERNS.test(msg)) {
    return {
      kind: "ambiguous_timeout",
      shouldRetry: false,
      shouldAutoRefund: false,
      needsReview: true,
      userMessage: "Upstream provider timed out before confirming order receipt. Marked Needs Review to prevent double spending."
    };
  }
  for (const entry of PERMANENT_ERROR_PATTERNS) {
    if (entry.pattern.test(msg)) {
      return {
        kind: "permanent",
        shouldRetry: false,
        shouldAutoRefund: true,
        needsReview: false,
        userMessage: entry.message
      };
    }
  }
  return {
    kind: "retryable",
    shouldRetry: true,
    shouldAutoRefund: false,
    needsReview: false,
    userMessage: msg
  };
}
function mapUpstreamOrderStatus(rawStatus) {
  const s = String(rawStatus ?? "").trim().toLowerCase();
  if (s === "completed" || s === "complete") return "Completed";
  if (s === "in progress" || s === "inprogress" || s === "in_progress") return "In Progress";
  if (s === "processing") return "Processing";
  if (s === "partial") return "Partial";
  if (s === "canceled" || s === "cancelled" || s === "refunded") return "Canceled";
  if (s === "fail" || s === "failed" || s === "error") return "Failed";
  return "Pending";
}
function calculateOrderFinancials(params) {
  const effectiveSellRate = resolveEffectiveRate(
    params.sellRatePer1000,
    params.serviceDisplayId,
    params.customRates
  );
  const runs = params.serviceType === "Drip-feed" ? Math.max(1, Math.floor(params.runs || 1)) : 1;
  const sellPrice = calculateOrderCharge(effectiveSellRate, params.quantity, params.serviceType, runs);
  const providerCost = calculateOrderCharge(params.providerRatePer1000, params.quantity, params.serviceType, runs);
  const profit = roundCurrency(sellPrice - providerCost, 4);
  const lossRisk = effectiveSellRate < params.providerRatePer1000;
  return { sellPrice, providerCost, profit, lossRisk };
}
function isServiceLossRisk(sellRatePer1000, providerRatePer1000) {
  if (!Number.isFinite(sellRatePer1000) || !Number.isFinite(providerRatePer1000)) return false;
  return sellRatePer1000 + 1e-4 < providerRatePer1000;
}
function isBalanceCacheValid(cachedAtMs, ttlSeconds, nowMs = Date.now()) {
  if (!cachedAtMs || !Number.isFinite(cachedAtMs)) return false;
  const clampedTtl = Math.min(60, Math.max(30, Number(ttlSeconds) || 45));
  return nowMs - cachedAtMs < clampedTtl * 1e3;
}
function redactApiKeyFromText(text, secretKeys = []) {
  let out = String(text || "");
  for (const secret of secretKeys) {
    if (secret && secret.trim().length >= 4) {
      out = out.split(secret.trim()).join("[REDACTED_KEY]");
    }
  }
  out = out.replace(/(key=)[^&\s]+/gi, "$1[REDACTED_KEY]");
  out = out.replace(/("key"\s*:\s*")[^"]+(")/gi, "$1[REDACTED_KEY]$2");
  return out.slice(0, 800);
}

// src/utils/providerParser.ts
var BLOCKED_HOSTNAMES = /* @__PURE__ */ new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "ip6-localhost",
  "ip6-loopback"
]);
function isPrivateOrBlockedIp(ipRaw) {
  const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!ip) return true;
  const zoneClean = ip.split("%")[0];
  if (zoneClean.startsWith("::ffff:")) {
    const tail = zoneClean.slice(7);
    if (tail.includes(".")) {
      return isPrivateOrBlockedIp(tail);
    }
    const hexParts = tail.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${hi >> 8 & 255}.${hi & 255}.${lo >> 8 & 255}.${lo & 255}`;
        return isPrivateOrBlockedIp(ipv4);
      }
    }
  }
  const v4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(zoneClean);
  if (v4Match) {
    const octets = v4Match.slice(1).map((n) => Number(n));
    if (octets.some((o) => o < 0 || o > 255)) return true;
    const [a, b] = octets;
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0 && octets[2] === 0) return true;
    if (a >= 224) return true;
    return false;
  }
  if (zoneClean.includes(":")) {
    if (zoneClean === "::" || zoneClean === "::1") return true;
    if (/^fe[89ab][0-9a-f]:/i.test(zoneClean)) return true;
    if (/^f[cd][0-9a-f]{2}:/i.test(zoneClean)) return true;
    return false;
  }
  return false;
}
function isBlockedHostname(hostname) {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) {
    return true;
  }
  if (isPrivateOrBlockedIp(host)) return true;
  return false;
}
function normalizeProviderUrl(rawUrl, options) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return { ok: false, error: "Provider API URL is required." };
  }
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(trimmed) || /^(javascript|data|vbscript|file):/i.test(trimmed);
  const withScheme = hasExplicitScheme ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: "Invalid API endpoint URL. Example: https://provider.com/api/v2" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Provider URL must use https:// or http://." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Provider URL must not include embedded username/password credentials." };
  }
  if (!options?.allowLocalhostForTests && isBlockedHostname(parsed.hostname)) {
    return { ok: false, error: "Private, loopback, and internal network URLs are not permitted." };
  }
  if (!options?.preserveQuery && (parsed.searchParams.has("key") || parsed.searchParams.has("action"))) {
    parsed.search = "";
  }
  return { ok: true, url: parsed.toString() };
}
function parseNumericField(raw) {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== "string") return NaN;
  const noCommas = raw.trim().replace(/,/g, "");
  if (!noCommas) return NaN;
  const direct = Number(noCommas);
  if (Number.isFinite(direct)) return direct;
  const match = /^(?:(?:[$€£₹₨₺₽₩¥]|[A-Za-z]{2,6}\.?)\s*){0,2}([-+]?\d+(?:\.\d+)?)(?:\s*(?:[$€£₹₨₺₽₩¥]|[A-Za-z]{2,6})){0,2}$/.exec(
    noCommas
  );
  if (!match) return NaN;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : NaN;
}
function parseBooleanFlag(raw) {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw === 1;
  if (typeof raw === "string") {
    const s = raw.trim().toLowerCase();
    return s === "1" || s === "true" || s === "yes" || s === "on";
  }
  return false;
}
function mapProviderServiceType(rawType, dripFeedFlag) {
  const s = String(rawType ?? "").toLowerCase();
  if (s.includes("package")) return "Package";
  if (s.includes("comment")) return "Custom Comments";
  if (s.includes("drip") || parseBooleanFlag(dripFeedFlag)) {
    return "Drip-feed";
  }
  return "Default";
}
function stripBomAndTrim(text) {
  return String(text || "").replace(/^\uFEFF/, "").trim();
}
function parseProviderJson(rawText, httpStatus, contentType = "") {
  const cleaned = stripBomAndTrim(rawText);
  if (!cleaned) {
    return {
      ok: false,
      error: `Provider returned an empty response (HTTP ${httpStatus}).`,
      isHtml: false,
      isCloudflare: false
    };
  }
  try {
    return { ok: true, data: JSON.parse(cleaned) };
  } catch {
    const lower = cleaned.toLowerCase();
    const isHtml = contentType.toLowerCase().includes("text/html") || lower.startsWith("<!doctype") || lower.startsWith("<html") || lower.includes("<head>") || lower.includes("<body");
    const isCloudflare = lower.includes("cloudflare") || lower.includes("just a moment") || lower.includes("cf-browser-verification") || lower.includes("attention required") || lower.includes("enable javascript and cookies");
    if (isCloudflare) {
      return {
        ok: false,
        error: `Upstream provider blocked the request with Cloudflare/WAF protection (HTTP ${httpStatus}).`,
        isHtml: true,
        isCloudflare: true
      };
    }
    if (isHtml) {
      return {
        ok: false,
        error: `Endpoint returned an HTML webpage instead of JSON (HTTP ${httpStatus}). Verify the API URL ends with the panel API path (usually /api/v2).`,
        isHtml: true,
        isCloudflare: false
      };
    }
    const snippet = cleaned.replace(/\s+/g, " ").slice(0, 140);
    return {
      ok: false,
      error: `Provider returned non-JSON response (HTTP ${httpStatus}): ${snippet}`,
      isHtml: false,
      isCloudflare: false
    };
  }
}
var IGNORED_ERROR_VALUES = /* @__PURE__ */ new Set(["", "0", "false", "none", "null", "ok", "no error"]);
function extractProviderError(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const obj = parsed;
  if (obj.error !== void 0 && obj.error !== null && obj.error !== false && obj.error !== 0) {
    if (typeof obj.error === "object" && !Array.isArray(obj.error)) {
      const errObj = obj.error;
      const nestedMsg = errObj.message ?? errObj.msg ?? errObj.error ?? errObj.detail;
      if (nestedMsg !== void 0 && nestedMsg !== null && String(nestedMsg).trim() !== "") {
        return String(nestedMsg).trim();
      }
      const serialized = JSON.stringify(errObj);
      if (serialized && serialized !== "{}") return serialized;
    } else {
      const text = String(obj.error).trim();
      if (!IGNORED_ERROR_VALUES.has(text.toLowerCase())) {
        return text;
      }
    }
  }
  if (obj.status === "error" || obj.status === "fail" || obj.status === "failed" || obj.status === false || obj.success === false) {
    const msg = obj.message ?? obj.msg ?? obj.error_message ?? obj.reason ?? obj.detail;
    if (msg !== void 0 && msg !== null && String(msg).trim() !== "") {
      return String(msg).trim();
    }
    return "Upstream provider returned a failure response.";
  }
  return null;
}
function getCandidateContainers(obj) {
  const list = [obj];
  for (const key of ["data", "result", "response", "user", "account"]) {
    const candidate = obj[key];
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      list.push(candidate);
    }
  }
  return list;
}
function parseProviderBalanceResponse(data, latencyMs) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Provider balance response must be a JSON object.");
  }
  const obj = data;
  const containers = getCandidateContainers(obj);
  let rawBal = void 0;
  let balance = NaN;
  const balanceKeys = ["balance", "funds", "credit", "credits", "wallet", "amount", "money", "user_balance"];
  for (const container of containers) {
    for (const k of balanceKeys) {
      if (container[k] !== void 0 && container[k] !== null && container[k] !== "") {
        const parsedNum = parseNumericField(container[k]);
        if (Number.isFinite(parsedNum)) {
          rawBal = container[k];
          balance = parsedNum;
          break;
        }
      }
    }
    if (Number.isFinite(balance)) break;
  }
  if (!Number.isFinite(balance)) {
    throw new Error("Provider balance response is missing a numeric balance field.");
  }
  let rawCurrency = void 0;
  for (const container of containers) {
    if (container.currency !== void 0 && container.currency !== null && String(container.currency).trim() !== "") {
      rawCurrency = container.currency;
      break;
    }
  }
  if (!rawCurrency && typeof rawBal === "string") {
    const codeMatch = /\b(USD|PKR|INR|EUR|GBP|AED|SAR|USDT|TRY|RUB|CAD|AUD|BDT)\b/i.exec(rawBal);
    if (codeMatch) {
      rawCurrency = codeMatch[1];
    }
  }
  const currency = String(rawCurrency || "USD").trim().toUpperCase().slice(0, 12) || "USD";
  return {
    balance: Math.round(balance * 1e4) / 1e4,
    currency,
    latencyMs
  };
}
function parseProviderServicesResponse(data) {
  let rows = null;
  if (Array.isArray(data)) {
    rows = data;
  } else if (data && typeof data === "object") {
    const obj = data;
    if (Array.isArray(obj.services)) {
      rows = obj.services;
    } else if (Array.isArray(obj.data)) {
      rows = obj.data;
    } else if (Array.isArray(obj.result)) {
      rows = obj.result;
    } else if (Array.isArray(obj.response)) {
      rows = obj.response;
    } else if (Array.isArray(obj.list)) {
      rows = obj.list;
    } else if (obj.data && typeof obj.data === "object" && !Array.isArray(obj.data) && Array.isArray(obj.data.services)) {
      rows = obj.data.services;
    } else {
      const vals = Object.values(obj);
      if (vals.length > 0 && vals.every((v) => v && typeof v === "object")) {
        rows = vals;
      }
    }
  }
  if (!rows) {
    throw new Error("Provider services response must be a JSON array or services list.");
  }
  const out = [];
  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry;
    const rawSvcId = row.service ?? row.id ?? row.service_id ?? row.serviceId;
    const rawName = row.name ?? row.service_name ?? row.title;
    if (rawSvcId === void 0 || rawSvcId === null || String(rawSvcId).trim() === "" || !rawName) {
      continue;
    }
    const minRaw = parseNumericField(row.min ?? row.min_order);
    const maxRaw = parseNumericField(row.max ?? row.max_order);
    const min = Number.isFinite(minRaw) ? Math.max(1, Math.floor(minRaw)) : 1;
    const max = Number.isFinite(maxRaw) ? Math.max(min, Math.floor(maxRaw)) : Math.max(min, 1e4);
    const rateRaw = parseNumericField(
      row.rate ?? row.price ?? row.cost ?? row.rate_per_1000 ?? row.price_per_1000
    );
    const providerRatePer1000 = Number.isFinite(rateRaw) && rateRaw >= 0 ? Math.round(rateRaw * 1e4) / 1e4 : 0;
    const category = String(row.category || "General").trim().slice(0, 80) || "General";
    const name = String(rawName).trim().slice(0, 240);
    if (!name) continue;
    const dripFeed = parseBooleanFlag(row.dripfeed ?? row.drip_feed ?? row.dripFeed);
    out.push({
      providerServiceId: String(rawSvcId).trim().slice(0, 64),
      name,
      category,
      serviceType: mapProviderServiceType(row.type, dripFeed),
      description: String(row.desc ?? row.description ?? "").trim().slice(0, 1e3),
      providerRatePer1000,
      min,
      max,
      refill: parseBooleanFlag(row.refill),
      dripFeed,
      cancel: parseBooleanFlag(row.cancel)
    });
  }
  return out;
}
function parseProviderOrderCreateResponse(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Provider did not return a valid JSON order object.");
  }
  const obj = data;
  const containers = getCandidateContainers(obj);
  for (const container of containers) {
    const orderId = container.order ?? container.order_id ?? container.id;
    if (orderId !== void 0 && orderId !== null && String(orderId).trim() !== "") {
      return String(orderId).trim();
    }
  }
  throw new Error("Provider did not return an order ID.");
}
function parseProviderOrderStatusRow(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Provider order status response was not a valid JSON object.");
  }
  const obj = data;
  const startRaw = parseNumericField(obj.start_count ?? obj.startCount);
  const remainsRaw = parseNumericField(obj.remains);
  const chargeRaw = parseNumericField(obj.charge);
  return {
    status: mapUpstreamOrderStatus(obj.status),
    startCount: Number.isFinite(startRaw) ? Math.max(0, Math.floor(startRaw)) : 0,
    remains: Number.isFinite(remainsRaw) ? Math.max(0, Math.floor(remainsRaw)) : 0,
    charge: Number.isFinite(chargeRaw) ? chargeRaw : void 0,
    currency: obj.currency ? String(obj.currency).trim().toUpperCase().slice(0, 12) : void 0
  };
}
function parseProviderBatchStatusResponse(data, requestedIds) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Provider batch status response was not an object map.");
  }
  const map = data;
  const out = {};
  for (const id of requestedIds) {
    const row = map[id];
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    if ("error" in row && row.error) continue;
    out[id] = parseProviderOrderStatusRow(row);
  }
  return out;
}

// server/adapters/providerAdapter.ts
var UpstreamTimeoutError = class extends Error {
  constructor(message = "Upstream provider API timed out.") {
    super(message);
    this.isTimeout = true;
    this.name = "UpstreamTimeoutError";
  }
};
var UpstreamHtmlResponseError = class extends Error {
  constructor(message, isCloudflare = false, httpStatus = 200) {
    super(message);
    this.isHtml = true;
    this.name = "UpstreamHtmlResponseError";
    this.isCloudflare = isCloudflare;
    this.httpStatus = httpStatus;
  }
};
var READ_ONLY_ACTIONS = /* @__PURE__ */ new Set(["balance", "services", "status"]);
var REDIRECT_STATUSES = /* @__PURE__ */ new Set([301, 302, 303, 307, 308]);
var MAX_REDIRECTS = 3;
async function assertUrlSafeForOutboundFetch(rawUrl, allowLocalhostForTests = false, preserveQuery = false) {
  const norm = normalizeProviderUrl(rawUrl, { allowLocalhostForTests, preserveQuery });
  if (!norm.ok || !norm.url) {
    throw new Error(norm.error || "Invalid provider API URL.");
  }
  const parsed = new URL(norm.url);
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (allowLocalhostForTests) {
    return norm.url;
  }
  if (isBlockedHostname(host)) {
    throw new Error("Private, loopback, and internal network URLs are not permitted.");
  }
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error("Private or reserved IP endpoints are not permitted.");
    }
    return norm.url;
  }
  try {
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.length === 0) {
      throw new Error(`Could not resolve provider domain "${host}". Check the URL spelling.`);
    }
    for (const addr of resolved) {
      if (isPrivateOrBlockedIp(addr.address)) {
        throw new Error(`Provider domain "${host}" resolved to a blocked private/internal IP address.`);
      }
    }
  } catch (err) {
    if (err instanceof Error && (err.message.includes("blocked") || err.message.includes("Could not resolve"))) {
      throw err;
    }
    throw new Error(`DNS lookup failed for "${host}". Verify the provider domain is reachable.`);
  }
  return norm.url;
}
var RETRYABLE_TRANSPORT_STATUSES = /* @__PURE__ */ new Set([400, 403, 404, 405, 406, 415, 422]);
var KEY_AUTH_REJECT_PATTERN = /(?:invalid|incorrect|wrong|unauthorized|disabled|blocked)\s+(?:api\s*)?key/i;
function shouldRetryAlternativeTransport(httpStatus, message, isCloudflare = false) {
  if (isCloudflare) return false;
  if (KEY_AUTH_REJECT_PATTERN.test(message)) return false;
  if (RETRYABLE_TRANSPORT_STATUSES.has(httpStatus)) return true;
  return /incorrect request|invalid request|bad request|invalid action|action is required|missing action|action not found|missing key|key is required|api key is required|unsupported content|not acceptable|method not allowed|use post|use get/i.test(
    message
  );
}
var SmmV2Adapter = class {
  constructor(apiUrl, apiKey, options) {
    this.format = "smm_v2";
    this.apiUrl = apiUrl.trim();
    this.apiKey = apiKey.trim();
    this.allowLocalhostForTests = Boolean(options?.allowLocalhostForTests);
  }
  async fetchWithSafeRedirects(initialUrl, init) {
    let currentUrl = await assertUrlSafeForOutboundFetch(
      initialUrl,
      this.allowLocalhostForTests,
      init.method === "GET"
    );
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const response = await fetch(currentUrl, {
        method: init.method,
        headers: init.headers,
        body: init.method === "POST" ? init.body : void 0,
        redirect: "manual",
        signal: init.signal
      });
      if (!REDIRECT_STATUSES.has(response.status)) {
        return response;
      }
      const location = response.headers.get("location");
      if (!location) {
        return response;
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error("Provider endpoint redirected too many times (more than 3 hops).");
      }
      const resolvedRedirect = new URL(location, currentUrl).toString();
      currentUrl = await assertUrlSafeForOutboundFetch(
        resolvedRedirect,
        this.allowLocalhostForTests,
        init.method === "GET"
      );
    }
    throw new Error("Provider redirect loop aborted.");
  }
  async sendSingleRequest(params, mode, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = Date.now();
    const baseHeaders = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "en-US,en;q=0.9",
      "Cache-Control": "no-cache"
    };
    try {
      let targetUrl = await assertUrlSafeForOutboundFetch(this.apiUrl, this.allowLocalhostForTests);
      let method = "POST";
      let body;
      if (mode === "form") {
        const form = new URLSearchParams();
        form.set("key", this.apiKey);
        for (const [k, v] of Object.entries(params)) {
          if (v !== void 0 && v !== null) {
            form.set(k, String(v));
          }
        }
        baseHeaders["Content-Type"] = "application/x-www-form-urlencoded";
        body = form.toString();
      } else if (mode === "multipart") {
        const fd = new FormData();
        fd.append("key", this.apiKey);
        for (const [k, v] of Object.entries(params)) {
          if (v !== void 0 && v !== null) {
            fd.append(k, String(v));
          }
        }
        body = fd;
      } else if (mode === "json") {
        const jsonObj = { key: this.apiKey };
        for (const [k, v] of Object.entries(params)) {
          if (v !== void 0 && v !== null) {
            jsonObj[k] = v;
          }
        }
        baseHeaders["Content-Type"] = "application/json";
        body = JSON.stringify(jsonObj);
      } else {
        method = "GET";
        const u = new URL(targetUrl);
        u.searchParams.set("key", this.apiKey);
        for (const [k, v] of Object.entries(params)) {
          if (v !== void 0 && v !== null) {
            u.searchParams.set(k, String(v));
          }
        }
        targetUrl = u.toString();
      }
      const response = await this.fetchWithSafeRedirects(targetUrl, {
        method,
        headers: baseHeaders,
        body,
        signal: controller.signal
      });
      const latencyMs = Date.now() - started;
      const text = await response.text();
      const contentType = response.headers.get("content-type") || "";
      const jsonCheck = parseProviderJson(text, response.status, contentType);
      if (!jsonCheck.ok) {
        if (response.status === 504 || response.status === 408 || response.status === 524) {
          throw new UpstreamTimeoutError(`Provider gateway timed out (HTTP ${response.status}).`);
        }
        if (jsonCheck.isHtml) {
          throw new UpstreamHtmlResponseError(jsonCheck.error, jsonCheck.isCloudflare, response.status);
        }
        const err = new Error(jsonCheck.error);
        err.httpStatus = response.status;
        throw err;
      }
      const parsed = jsonCheck.data;
      const apiErr = extractProviderError(parsed);
      if (!response.ok) {
        if (response.status === 504 || response.status === 408 || response.status === 524) {
          throw new UpstreamTimeoutError(`Provider gateway timed out (HTTP ${response.status}).`);
        }
        const err = new Error(apiErr || `Provider returned HTTP ${response.status}.`);
        err.httpStatus = response.status;
        throw err;
      }
      if (apiErr) {
        const err = new Error(apiErr);
        err.httpStatus = response.status;
        throw err;
      }
      return {
        data: parsed,
        rawText: text.slice(0, 1e3),
        latencyMs,
        httpStatus: response.status
      };
    } catch (err) {
      if (err instanceof UpstreamTimeoutError || err instanceof UpstreamHtmlResponseError) {
        throw err;
      }
      if (err instanceof Error && err.name === "AbortError") {
        throw new UpstreamTimeoutError(`Upstream provider API timed out after ${Math.round(timeoutMs / 1e3)}s.`);
      }
      if (err instanceof Error && /ETIMEDOUT|ESOCKETTIMEDOUT|ECONNRESET|socket hang up/i.test(err.message)) {
        throw new UpstreamTimeoutError(`Upstream connection interrupted: ${err.message}`);
      }
      if (err instanceof Error && /fetch failed|ENOTFOUND|ECONNREFUSED|CERT_|SSL/i.test(err.message)) {
        throw new Error(`Could not connect to provider API (${err.message}). Verify the endpoint URL and SSL.`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  async postAction(params) {
    const actionName = String(params.action || "");
    const timeoutMs = actionName === "services" ? 45e3 : 2e4;
    const isReadOnly = READ_ONLY_ACTIONS.has(actionName);
    const modes = isReadOnly ? ["form", "multipart", "json", "get"] : ["form", "multipart", "json"];
    let lastErr;
    for (let idx = 0; idx < modes.length; idx += 1) {
      const mode = modes[idx];
      try {
        const res = await this.sendSingleRequest(params, mode, timeoutMs);
        return { data: res.data, rawText: res.rawText, latencyMs: res.latencyMs };
      } catch (err) {
        lastErr = err;
        const isLast = idx === modes.length - 1;
        if (isLast) break;
        const isCf = err instanceof UpstreamHtmlResponseError && err.isCloudflare;
        const status = err instanceof UpstreamHtmlResponseError ? err.httpStatus : err?.httpStatus ?? 0;
        const msg = err instanceof Error ? err.message : "";
        if (err instanceof UpstreamHtmlResponseError && status < 400) {
          throw err;
        }
        if (!shouldRetryAlternativeTransport(status, msg, isCf)) {
          throw err;
        }
      }
    }
    throw lastErr;
  }
  async getBalance() {
    const { data, latencyMs } = await this.postAction({
      action: "balance"
    });
    return parseProviderBalanceResponse(data, latencyMs);
  }
  async getServices() {
    const { data } = await this.postAction({
      action: "services"
    });
    return parseProviderServicesResponse(data);
  }
  async createOrder(params) {
    const payload = {
      action: "add",
      service: params.providerServiceId,
      link: params.link,
      quantity: params.quantity
    };
    if (params.serviceType === "Custom Comments" && params.comments) {
      payload.comments = params.comments;
    }
    if (params.serviceType === "Drip-feed" && params.runs && params.interval) {
      payload.runs = params.runs;
      payload.interval = params.interval;
    }
    const { data, rawText, latencyMs } = await this.postAction(payload);
    const order = parseProviderOrderCreateResponse(data);
    return { order, rawResponse: rawText, latencyMs };
  }
  async getOrderStatus(providerOrderId) {
    const { data } = await this.postAction({
      action: "status",
      order: providerOrderId
    });
    return parseProviderOrderStatusRow(data);
  }
  async getOrdersStatusBatch(providerOrderIds) {
    const ids = Array.from(new Set(providerOrderIds.filter(Boolean))).slice(0, 100);
    if (ids.length === 0) return {};
    if (ids.length === 1) {
      const single = await this.getOrderStatus(ids[0]);
      return { [ids[0]]: single };
    }
    const { data } = await this.postAction({
      action: "status",
      orders: ids.join(",")
    });
    return parseProviderBatchStatusResponse(data, ids);
  }
  async refillOrder(providerOrderId) {
    const { data } = await this.postAction({
      action: "refill",
      order: providerOrderId
    });
    const raw = data && typeof data === "object" ? data.refill : void 0;
    if (typeof raw === "boolean") return { refill: raw };
    if (raw === void 0 || raw === null) return { refill: true };
    if (raw === 1 || raw === "1" || raw === "true") return { refill: true };
    if (raw === 0 || raw === "0" || raw === "false") return { refill: false };
    return { refill: String(raw) };
  }
  async cancelOrder(providerOrderId) {
    const { data } = await this.postAction({
      action: "cancel",
      order: providerOrderId
    });
    const raw = data && typeof data === "object" ? data.cancel : void 0;
    return { cancel: raw === void 0 ? true : parseBooleanFlag(raw) };
  }
};
function buildProbeCandidateUrls(normalizedUrl) {
  const parsed = new URL(normalizedUrl);
  const candidates = [];
  const seen = /* @__PURE__ */ new Set([normalizedUrl]);
  const add = (url) => {
    if (!seen.has(url)) {
      seen.add(url);
      candidates.push(url);
    }
  };
  if (parsed.pathname.length > 1) {
    if (parsed.pathname.endsWith("/")) {
      add(`${parsed.origin}${parsed.pathname.slice(0, -1)}`);
    } else {
      add(`${parsed.origin}${parsed.pathname}/`);
    }
  }
  for (const candidatePath of ["/api/v2", "/api/v1", "/api", "/v2/api", "/api/v2/"]) {
    add(`${parsed.origin}${candidatePath}`);
  }
  return candidates.slice(0, 6);
}
function isWorthProbingEndpoint(err) {
  if (err instanceof UpstreamHtmlResponseError) {
    return !err.isCloudflare;
  }
  const status = err?.httpStatus ?? 0;
  const msg = err instanceof Error ? err.message : "";
  if (KEY_AUTH_REJECT_PATTERN.test(msg)) return false;
  if (status === 404 || status === 405 || status === 406) return true;
  return /non-JSON response|empty response|not found|404/i.test(msg);
}
async function testBalanceWithEndpointProbe(apiUrl, apiKey, options) {
  const norm = normalizeProviderUrl(apiUrl, options);
  if (!norm.ok || !norm.url) {
    throw new Error(norm.error || "Invalid provider API URL.");
  }
  const primaryAdapter = new SmmV2Adapter(norm.url, apiKey, options);
  try {
    const bal = await primaryAdapter.getBalance();
    return { ...bal, resolvedApiUrl: norm.url };
  } catch (err) {
    if (err instanceof UpstreamHtmlResponseError && err.isCloudflare) {
      throw new Error(
        "Blocked by the provider's Cloudflare/WAF protection. Ask the provider to whitelist your server IP or disable Bot Fight Mode on their /api/v2 endpoint."
      );
    }
    if (isWorthProbingEndpoint(err)) {
      const candidates = buildProbeCandidateUrls(norm.url);
      let discoveredKeyRejection = null;
      let discoveredCloudflare = false;
      for (const candidateUrl of candidates) {
        try {
          const candidateAdapter = new SmmV2Adapter(candidateUrl, apiKey, options);
          const bal = await candidateAdapter.getBalance();
          return {
            ...bal,
            resolvedApiUrl: candidateUrl,
            suggestedApiUrl: candidateUrl
          };
        } catch (probeErr) {
          if (probeErr instanceof UpstreamHtmlResponseError && probeErr.isCloudflare) {
            discoveredCloudflare = true;
            continue;
          }
          const probeMsg = probeErr instanceof Error ? probeErr.message : "";
          if (KEY_AUTH_REJECT_PATTERN.test(probeMsg)) {
            discoveredKeyRejection = { url: candidateUrl, reason: probeMsg };
            break;
          }
        }
      }
      if (discoveredKeyRejection) {
        throw new Error(
          `Found API endpoint (${discoveredKeyRejection.url}), but the provider rejected your API key: ${discoveredKeyRejection.reason}`
        );
      }
      if (discoveredCloudflare) {
        throw new Error(
          "Blocked by the provider's Cloudflare/WAF protection on their API endpoint. Ask the provider to whitelist your server IP or disable Bot Fight Mode on /api/v2."
        );
      }
    }
    throw err;
  }
}
function createProviderAdapter(format, apiUrl, apiKey, options) {
  if (format === "smm_v2") {
    return new SmmV2Adapter(apiUrl, apiKey, options);
  }
  throw new Error(`Unsupported provider adapter format: ${String(format)}`);
}

// server/logic/providerGateway.ts
var balanceCache = /* @__PURE__ */ new Map();
var providerRateChains = /* @__PURE__ */ new Map();
var providerWindowTimestamps = /* @__PURE__ */ new Map();
var MAX_CALLS_PER_10S = 20;
var MIN_SPACING_MS = 200;
async function scheduleProviderSlot(providerId) {
  const prev = providerRateChains.get(providerId) || Promise.resolve();
  const next = prev.then(async () => {
    const now = Date.now();
    const recent = (providerWindowTimestamps.get(providerId) || []).filter((t) => now - t < 1e4);
    if (recent.length >= MAX_CALLS_PER_10S) {
      const waitMs = Math.max(200, 10050 - (now - recent[0]));
      await new Promise((r) => setTimeout(r, waitMs));
    } else if (recent.length > 0) {
      const last = recent[recent.length - 1];
      const elapsed = now - last;
      if (elapsed < MIN_SPACING_MS) {
        await new Promise((r) => setTimeout(r, MIN_SPACING_MS - elapsed));
      }
    }
    const stamped = (providerWindowTimestamps.get(providerId) || []).filter((t) => Date.now() - t < 1e4);
    stamped.push(Date.now());
    providerWindowTimestamps.set(providerId, stamped);
  });
  providerRateChains.set(
    providerId,
    next.catch(() => {
    })
  );
  await next;
}
async function logProviderApiCall(params) {
  try {
    const docRef = adminDb.collection("providerApiLogs").doc();
    const payload = {
      id: docRef.id,
      providerId: params.providerId.slice(0, 128),
      providerName: params.providerName.slice(0, 120),
      action: params.action.slice(0, 64),
      status: params.status,
      latencyMs: Math.max(0, Math.round(params.latencyMs)),
      createdAt: FieldValue.serverTimestamp()
    };
    if (params.orderNumber !== void 0) {
      payload.orderNumber = params.orderNumber;
    }
    if (params.error) {
      payload.error = redactApiKeyFromText(params.error, params.secretKeys);
    }
    await docRef.set(payload);
  } catch {
  }
}
async function executeProviderCall(params) {
  const rawKey = decryptSecret(params.apiKeyEncrypted);
  const adapter = createProviderAdapter("smm_v2", params.apiUrl, rawKey);
  await scheduleProviderSlot(params.providerId);
  const started = Date.now();
  try {
    const result = await params.run(adapter, rawKey);
    await logProviderApiCall({
      providerId: params.providerId,
      providerName: params.providerName,
      action: params.action,
      status: "success",
      latencyMs: Date.now() - started,
      orderNumber: params.orderNumber,
      secretKeys: [rawKey]
    });
    return result;
  } catch (err) {
    const isTimeout = err instanceof UpstreamTimeoutError;
    const rawMsg = err instanceof Error ? err.message : "Upstream provider call failed";
    await logProviderApiCall({
      providerId: params.providerId,
      providerName: params.providerName,
      action: params.action,
      status: isTimeout ? "timeout" : "error",
      latencyMs: Date.now() - started,
      orderNumber: params.orderNumber,
      error: rawMsg,
      secretKeys: [rawKey]
    });
    throw err;
  }
}
async function getProviderBalanceCached(providerId, options) {
  const provRef = adminDb.collection("providers").doc(providerId);
  const provSnap = await provRef.get();
  if (!provSnap.exists) {
    throw new Error("Upstream provider was not found.");
  }
  const prov = provSnap.data();
  if (prov.enabled === false) {
    throw new Error(`Provider "${prov.name}" is currently disabled.`);
  }
  if (!prov.apiKeyEncrypted) {
    throw new Error(`Provider "${prov.name}" has no encrypted API key configured.`);
  }
  const threshold = Number(prov.lowBalanceThreshold ?? 10);
  const ttlSeconds = options?.cacheSeconds ?? 45;
  const cached = balanceCache.get(providerId);
  if (!options?.forceRefresh && cached && isBalanceCacheValid(cached.fetchedAtMs, ttlSeconds)) {
    return {
      balance: cached.balance,
      currency: cached.currency,
      latencyMs: cached.latencyMs,
      lowBalanceThreshold: threshold,
      lowBalanceAlert: cached.balance < threshold,
      fromCache: true
    };
  }
  const bal = await executeProviderCall({
    providerId,
    providerName: String(prov.name),
    apiUrl: String(prov.apiUrl),
    apiKeyEncrypted: String(prov.apiKeyEncrypted),
    action: "balance",
    run: (adapter) => adapter.getBalance()
  });
  const lowBalanceAlert = bal.balance < threshold;
  balanceCache.set(providerId, {
    balance: bal.balance,
    currency: bal.currency,
    latencyMs: bal.latencyMs,
    fetchedAtMs: Date.now()
  });
  await provRef.update({
    balance: bal.balance,
    currency: bal.currency,
    latencyMs: bal.latencyMs,
    lowBalanceAlert,
    status: bal.latencyMs > 1500 ? "Degraded" : "Connected",
    lastSyncedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });
  return {
    balance: bal.balance,
    currency: bal.currency,
    latencyMs: bal.latencyMs,
    lowBalanceThreshold: threshold,
    lowBalanceAlert,
    fromCache: false
  };
}
function invalidateProviderBalanceCache(providerId) {
  if (providerId) {
    balanceCache.delete(providerId);
  } else {
    balanceCache.clear();
  }
}

// src/utils/currency.ts
var SUPPORTED_CURRENCIES = [
  { code: "USD", name: "US Dollar", symbol: "$", defaultRateFromUsd: 1 },
  { code: "PKR", name: "Pakistani Rupee", symbol: "Rs ", defaultRateFromUsd: 278.5 },
  { code: "EUR", name: "Euro", symbol: "\u20AC", defaultRateFromUsd: 0.92 },
  { code: "GBP", name: "British Pound", symbol: "\xA3", defaultRateFromUsd: 0.79 },
  { code: "AED", name: "UAE Dirham", symbol: "AED ", defaultRateFromUsd: 3.67 },
  { code: "INR", name: "Indian Rupee", symbol: "\u20B9", defaultRateFromUsd: 84.2 },
  { code: "SAR", name: "Saudi Riyal", symbol: "SAR ", defaultRateFromUsd: 3.75 }
];
var DEFAULT_CURRENCY_RATES = SUPPORTED_CURRENCIES.reduce(
  (acc, item) => {
    acc[item.code] = item.defaultRateFromUsd;
    return acc;
  },
  {}
);

// src/data/mockData.ts
var INITIAL_SERVICES = [
  {
    id: 1001,
    category: "Instagram",
    serviceType: "Default",
    name: "Instagram High-Retention Followers [30D Refill]",
    description: "Realistic profile followers with steady natural delivery speed (up to 10K/day) and 30-day automatic refill guarantee.",
    ratePer1000: 2.4,
    providerRatePer1000: 1.5,
    marginPercent: 60,
    min: 100,
    max: 1e5,
    avgTime: "14 mins",
    refill: true,
    dripFeed: true,
    cancel: true,
    enabled: true,
    providerName: "PeakSMM Core"
  },
  {
    id: 1002,
    category: "Instagram",
    serviceType: "Default",
    name: "Instagram Reels Views + Reach Boost [Instant]",
    description: "High-speed Reels video plays paired with explore reach impressions. Starts within 2 minutes of submission.",
    ratePer1000: 0.35,
    providerRatePer1000: 0.18,
    marginPercent: 94,
    min: 500,
    max: 1e6,
    avgTime: "4 mins",
    refill: false,
    dripFeed: true,
    cancel: false,
    enabled: true,
    providerName: "PeakSMM Core"
  },
  {
    id: 1003,
    category: "Instagram",
    serviceType: "Drip-feed",
    name: "Instagram Organic Power Likes [USA / EU Mix]",
    description: "Clean photo and carousel likes from aged accounts. Supports drip-feed intervals for scheduled campaigns.",
    ratePer1000: 1.15,
    providerRatePer1000: 0.72,
    marginPercent: 60,
    min: 50,
    max: 5e4,
    avgTime: "9 mins",
    refill: true,
    dripFeed: true,
    cancel: true,
    enabled: true,
    providerName: "VertexSocial API"
  },
  {
    id: 1004,
    category: "Instagram",
    serviceType: "Custom Comments",
    name: "Instagram Verified Custom Comments [Line-by-Line]",
    description: "Submit one comment per line for authentic conversation threads on product launches and Reels.",
    ratePer1000: 12,
    providerRatePer1000: 7.5,
    marginPercent: 60,
    min: 5,
    max: 5e3,
    avgTime: "18 mins",
    refill: false,
    dripFeed: false,
    cancel: true,
    enabled: true,
    providerName: "VertexSocial API"
  },
  {
    id: 2001,
    category: "TikTok",
    serviceType: "Default",
    name: "TikTok Viral Video Views [Ultra-Fast]",
    description: "Instant TikTok video plays delivered at 250K/hour capacity. Ideal for agency launch campaigns.",
    ratePer1000: 0.18,
    providerRatePer1000: 0.09,
    marginPercent: 100,
    min: 1e3,
    max: 5e6,
    avgTime: "3 mins",
    refill: false,
    dripFeed: true,
    cancel: false,
    enabled: true,
    providerName: "PulseRelay Network"
  },
  {
    id: 2002,
    category: "TikTok",
    serviceType: "Default",
    name: "TikTok Real Profile Followers [Non-Drop]",
    description: "Steady TikTok follower growth with avatar-complete profiles and 30-day refill protection.",
    ratePer1000: 3.8,
    providerRatePer1000: 2.4,
    marginPercent: 58,
    min: 100,
    max: 1e5,
    avgTime: "28 mins",
    refill: true,
    dripFeed: true,
    cancel: true,
    enabled: true,
    providerName: "PulseRelay Network"
  },
  {
    id: 2003,
    category: "TikTok",
    serviceType: "Package",
    name: "TikTok Creator Launch Bundle [Fixed Package]",
    description: "Fixed all-in-one viral momentum bundle (10K views, 500 likes, 100 shares) billed at a flat package rate.",
    ratePer1000: 4.5,
    providerRatePer1000: 2.8,
    marginPercent: 61,
    min: 1,
    max: 1,
    avgTime: "15 mins",
    refill: false,
    dripFeed: false,
    cancel: false,
    enabled: true,
    providerName: "VertexSocial API"
  },
  {
    id: 3001,
    category: "YouTube",
    serviceType: "Default",
    name: "YouTube High-Retention Watch Views [60D Refill]",
    description: "External & suggested traffic source views with 3\u20135 minute average watch duration and 60-day refill.",
    ratePer1000: 2.95,
    providerRatePer1000: 1.85,
    marginPercent: 59,
    min: 500,
    max: 5e5,
    avgTime: "42 mins",
    refill: true,
    dripFeed: true,
    cancel: true,
    enabled: true,
    providerName: "PeakSMM Core"
  },
  {
    id: 3002,
    category: "YouTube",
    serviceType: "Default",
    name: "YouTube Channel Subscribers [Gradual Safe]",
    description: "Slow-paced natural subscriber delivery (150\u2013300/day) built for channel milestone growth.",
    ratePer1000: 14.5,
    providerRatePer1000: 9.8,
    marginPercent: 48,
    min: 50,
    max: 1e4,
    avgTime: "3 hrs 10 mins",
    refill: true,
    dripFeed: false,
    cancel: true,
    enabled: true,
    providerName: "PeakSMM Core"
  },
  {
    id: 3003,
    category: "YouTube",
    serviceType: "Default",
    name: "YouTube Shorts Likes & Engagement",
    description: "Rapid likes for YouTube Shorts videos with low drop rate and instant queue start.",
    ratePer1000: 1.6,
    providerRatePer1000: 1,
    marginPercent: 60,
    min: 100,
    max: 5e4,
    avgTime: "15 mins",
    refill: true,
    dripFeed: false,
    cancel: false,
    enabled: true,
    providerName: "VertexSocial API"
  },
  {
    id: 4001,
    category: "Facebook",
    serviceType: "Default",
    name: "Facebook Page Followers + Likes [Global]",
    description: "Combined page likes and followers for brand pages and creator hubs with 30-day warranty.",
    ratePer1000: 3.1,
    providerRatePer1000: 1.95,
    marginPercent: 59,
    min: 100,
    max: 1e5,
    avgTime: "34 mins",
    refill: true,
    dripFeed: true,
    cancel: true,
    enabled: true,
    providerName: "VertexSocial API"
  },
  {
    id: 4002,
    category: "Facebook",
    serviceType: "Default",
    name: "Facebook Post & Reel Reactions Mix",
    description: "Balanced mix of Like, Love, and Care reactions for sponsored or organic feed posts.",
    ratePer1000: 1.75,
    providerRatePer1000: 1.1,
    marginPercent: 59,
    min: 50,
    max: 25e3,
    avgTime: "16 mins",
    refill: false,
    dripFeed: true,
    cancel: false,
    enabled: true,
    providerName: "PulseRelay Network"
  },
  {
    id: 5001,
    category: "Telegram",
    serviceType: "Default",
    name: "Telegram Channel Members [Non-Drop 60D]",
    description: "High-retention public channel members with stable retention and 60-day refill guarantee.",
    ratePer1000: 2.15,
    providerRatePer1000: 1.35,
    marginPercent: 59,
    min: 100,
    max: 2e5,
    avgTime: "12 mins",
    refill: true,
    dripFeed: false,
    cancel: true,
    enabled: true,
    providerName: "PulseRelay Network"
  },
  {
    id: 5002,
    category: "Telegram",
    serviceType: "Default",
    name: "Telegram Last 5 Posts Auto-Views",
    description: "Automatic post view impressions across your latest 5 channel publications.",
    ratePer1000: 0.42,
    providerRatePer1000: 0.22,
    marginPercent: 91,
    min: 500,
    max: 5e5,
    avgTime: "5 mins",
    refill: false,
    dripFeed: true,
    cancel: false,
    enabled: true,
    providerName: "PeakSMM Core"
  },
  {
    id: 6001,
    category: "X",
    serviceType: "Default",
    name: "X (Twitter) Impressions & Post Reach",
    description: "Fast post impressions and analytics reach boost for announcements and product threads.",
    ratePer1000: 0.55,
    providerRatePer1000: 0.3,
    marginPercent: 83,
    min: 500,
    max: 1e6,
    avgTime: "6 mins",
    refill: false,
    dripFeed: true,
    cancel: false,
    enabled: true,
    providerName: "VertexSocial API"
  },
  {
    id: 6002,
    category: "X",
    serviceType: "Default",
    name: "X (Twitter) Profile Followers [Aged Accounts]",
    description: "Clean aged accounts with bios and avatars for steady X profile credibility.",
    ratePer1000: 6.2,
    providerRatePer1000: 4.1,
    marginPercent: 51,
    min: 100,
    max: 5e4,
    avgTime: "48 mins",
    refill: true,
    dripFeed: false,
    cancel: true,
    enabled: true,
    providerName: "PeakSMM Core"
  }
];
var TESTIMONIALS = [
  {
    name: "Hannah Lindstrom",
    role: "Head of Social Growth",
    company: "Northlight Digital Agency",
    quote: "Before switching to GhouriSmm, our account managers spent 9 hours a week reconciling stalled orders across three vendors. Moving to a single API feed cut fulfillment turnaround from 6 hours to 14 minutes across 140 client accounts.",
    metric: "140+ client retainers managed"
  },
  {
    name: "Devon Alverez",
    role: "Founder",
    company: "Kinetix Creator Labs",
    quote: "The live margin pricing and transparent refill guarantees let us standardize our reseller storefront in one afternoon. Our order failure rate dropped below 0.8% in the first 60 days.",
    metric: "99.2% successful order completion"
  },
  {
    name: "Priya Nair",
    role: "Campaign Operations Lead",
    company: "Verve Commerce Studio",
    quote: "Every campaign dashboard metric is crystal clear\u2014exact per-1,000 pricing, min/max guardrails, and instant partial refunds when a post goes private. It operates like real B2B infrastructure.",
    metric: "$48K+ monthly ad & social volume"
  }
];
var FAQS = [
  {
    question: "How fast do orders begin processing after submission?",
    answer: "Most instant-start services begin delivering within 2 to 15 minutes of submission. Each service lists its average completion time, minimum/maximum order bounds, and refill warranty directly in the service selector before you pay."
  },
  {
    question: "What happens if an order is partially delivered or canceled?",
    answer: "If a target link becomes private or a campaign finishes partially, the unfulfilled quantity is automatically refunded back to your wallet balance immediately\u2014never locked in limbo."
  },
  {
    question: "Can agencies and resellers connect their own storefront via API?",
    answer: "Yes. Every account receives a standard JSON v2 API key supporting service list sync, automated order placement, status polling, and refill triggers\u2014compatible with all major reseller panels."
  },
  {
    question: "How do manual payments and proof approvals work right now?",
    answer: "You can top up instantly via JazzCash / Raast, EasyPaisa / SadaPay, or Binance Pay / USDT by submitting your transfer reference and receipt screenshot on the Add Funds page for fast approval."
  },
  {
    question: "Do refill-enabled services require manual tickets?",
    answer: "Orders placed on 30-day or 60-day refill-eligible services include a direct Refill button inside your Orders table once completed, so you can trigger replenishment in one click."
  }
];
var DEFAULT_CATEGORIES = [
  { id: "cat_instagram", name: "Instagram", slug: "instagram", icon: "Camera", sortOrder: 1, defaultMarginPercent: 60, enabled: true },
  { id: "cat_tiktok", name: "TikTok", slug: "tiktok", icon: "Music2", sortOrder: 2, defaultMarginPercent: 60, enabled: true },
  { id: "cat_youtube", name: "YouTube", slug: "youtube", icon: "Play", sortOrder: 3, defaultMarginPercent: 60, enabled: true },
  { id: "cat_facebook", name: "Facebook", slug: "facebook", icon: "Share2", sortOrder: 4, defaultMarginPercent: 60, enabled: true },
  { id: "cat_telegram", name: "Telegram", slug: "telegram", icon: "Send", sortOrder: 5, defaultMarginPercent: 60, enabled: true },
  { id: "cat_x", name: "X", slug: "x", icon: "AtSign", sortOrder: 6, defaultMarginPercent: 60, enabled: true }
];
var DEFAULT_SITE_SETTINGS = {
  siteName: "GhouriSmm",
  logoUrl: "",
  faviconUrl: "",
  seoTitle: "GhouriSmm \u2014 Next-Gen SMM & Reseller Growth Panel",
  seoDescription: "Enterprise-grade social media marketing panel with wholesale pricing, instant API fulfillment, real-time analytics, and automated refill protection.",
  currency: "USD",
  currencySymbol: "$",
  currencyRates: { ...DEFAULT_CURRENCY_RATES },
  defaultTheme: "light-clean",
  displayFont: "Plus Jakarta Sans",
  bodyFont: "DM Sans",
  customColors: {
    enabled: false,
    primary: "#2563eb",
    secondary: "#0369a1",
    background: "#f8fafc",
    surface: "#ffffff",
    text: "#0f172a"
  },
  announcement: "API v2 webhooks & automated 60-day refill guarantees are active across all primary nodes.",
  globalMarginPercent: 60,
  minDeposit: 5,
  supportEmail: "desk@ghourismm.com",
  whatsappNumber: "+92 341 7444212",
  maintenanceMode: false,
  maintenanceMessage: "We are completing scheduled fulfillment node upgrades. Existing orders continue processing automatically.",
  adminSessionDuration: "12h",
  autoDisableOnLowBalance: false,
  autoDisableLossRisk: false,
  autoAdjustPriceOnRateIncrease: false,
  providerBalanceCacheSeconds: 45,
  paymentMethods: {
    manualJazzCash: true,
    manualEasyPaisa: true,
    manualBinance: true
  },
  manualPaymentInstructions: {
    jazzCashLabel: "JazzCash / Raast",
    jazzCashAccountTitle: "National Shop",
    jazzCashTillId: "982167803",
    jazzCashQrUrl: "/assets/jazzcash-qr.png",
    jazzCashDetails: "Scan the JazzCash / Raast QR code OR enter Till ID 982167803 in your JazzCash / banking app, then upload your payment screenshot and TID below.",
    easyPaisaLabel: "EasyPaisa / SadaPay",
    easyPaisaAccountTitle: "Muhammad Iqrash",
    easyPaisaAccountNumber: "03002023214",
    easyPaisaQrUrl: "",
    easyPaisaDetails: "Send funds via EasyPaisa or SadaPay to 03002023214 (Account Title: Muhammad Iqrash) or scan the QR code, then attach your transaction ID and screenshot below.",
    binanceLabel: "Binance Pay / USDT",
    binancePayId: "984215036",
    binanceWalletAddress: "TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE",
    binanceQrUrl: "",
    binanceDetails: "Send USDT via Binance Pay (Pay ID) or TRC20 network to the wallet address, then attach your Order ID / TXID and receipt below.",
    generalNote: "Manual deposits are verified promptly by our billing desk and credited directly to your wallet."
  }
};
var DEFAULT_CMS_CONFIG = {
  announcementEnabled: true,
  announcementText: "API v2 webhooks & automated 60-day refill guarantees are active across all primary nodes.",
  heroEyebrow: "Wholesale SMM Infrastructure \xB7 API v2 Ready",
  heroHeadline: "Scale Social Campaigns with",
  heroHighlight: "Automated Precision.",
  heroSubtext: "Direct-tier wholesale fulfillment across Instagram, TikTok, YouTube, Telegram, Facebook, and X. Real-time order tracking, automatic partial refunds, and a clean reseller API built for agencies.",
  heroPrimaryCta: "Launch Dashboard",
  heroSecondaryCta: "Explore Services",
  heroTrustBadges: [
    "99.4% API Uptime",
    "Auto-Refill & Partial Refunds",
    "Wholesale Agency Pricing"
  ],
  stats: [
    { id: "stat_1", label: "Orders Delivered", value: 1482090, suffix: "+" },
    { id: "stat_2", label: "Active Agencies & Users", value: 18450, suffix: "+" },
    { id: "stat_3", label: "Verified Services", value: 420, suffix: "+" },
    { id: "stat_4", label: "Avg. Response Time", value: 6, suffix: "m", prefix: "< " }
  ],
  featuresEyebrow: "Built for Throughput",
  featuresHeadline: "Infrastructure agencies actually trust with client budgets",
  features: [
    {
      id: "feat_1",
      title: "Instant Queue Dispatch",
      description: "Orders route directly to verified upstream provider nodes within seconds with automatic failover and status webhooks.",
      icon: "Zap"
    },
    {
      id: "feat_2",
      title: "Smart Refill & Refund Guard",
      description: "Automatic proportional refunds for partial deliveries and one-click refill triggers directly inside your orders table.",
      icon: "ShieldCheck"
    },
    {
      id: "feat_3",
      title: "Full Reseller API v2",
      description: "Drop-in JSON API compatible with all standard SMM panels, complete with mass order batching and per-user tier rates.",
      icon: "Code2"
    },
    {
      id: "feat_4",
      title: "Live Spend & Drop Analytics",
      description: "Track cost per 1,000, campaign start counts, remaining delivery counts, and wallet ledger history in real time.",
      icon: "BarChart3"
    },
    {
      id: "feat_5",
      title: "Scheduled Drip-Feed Control",
      description: "Split large campaigns into natural timed runs with custom minute intervals to match organic campaign pacing.",
      icon: "Clock"
    },
    {
      id: "feat_6",
      title: "Multi-Currency & Instant Top-Ups",
      description: "View rates in your preferred currency and top up via JazzCash, EasyPaisa / SadaPay, or Binance Pay with rapid verification.",
      icon: "Globe2"
    }
  ],
  howItWorksEyebrow: "3-Step Workflow",
  howItWorksHeadline: "From signup to active delivery in under 3 minutes",
  howItWorksSubtext: "Zero cluttered menus. Built so campaign managers launch orders without friction.",
  steps: [
    {
      id: "step_1",
      step: "01",
      title: "Create Account & Top Up",
      description: "Register in 20 seconds and add balance using JazzCash, EasyPaisa / SadaPay, or Binance Pay with rapid verification."
    },
    {
      id: "step_2",
      step: "02",
      title: "Choose Service & Link",
      description: "Filter by platform, compare wholesale rates per 1,000, inspect min/max limits, and preview total cost live."
    },
    {
      id: "step_3",
      step: "03",
      title: "Monitor Real-Time Delivery",
      description: "Follow start count, remaining count, and completion progress\u2014with automatic refunds if anything goes partial."
    }
  ],
  testimonialsHeadline: "Trusted by Agencies & High-Volume Resellers",
  testimonials: TESTIMONIALS.map((t, idx) => ({ id: `test_${idx + 1}`, ...t })),
  faqsHeadline: "Frequently Asked Questions",
  faqs: FAQS.map((f, idx) => ({ id: `faq_${idx + 1}`, ...f })),
  footerTagline: "Automated social campaign fulfillment infrastructure for modern agencies and resellers.",
  footerLinks: [
    { id: "flink_1", label: "Services", href: "/services" },
    { id: "flink_2", label: "Terms of Service", href: "/terms" },
    { id: "flink_3", label: "Privacy Policy", href: "/privacy" },
    { id: "flink_4", label: "Refund Policy", href: "/refund-policy" },
    { id: "flink_5", label: "Sign In", href: "/login" }
  ],
  socialLinks: [
    { id: "soc_1", platform: "Telegram", url: "https://t.me/ghourismm" },
    { id: "soc_2", platform: "X", url: "https://x.com/ghourismm" }
  ]
};
var DEFAULT_LEGAL_PAGES = {
  termsTitle: "Terms of Service",
  termsContent: "# Terms of Service\n\nBy registering an account or placing an order on GhouriSmm, you agree to the operational policies outlined below.\n\n## 1. Acceptable Use\n- Submit only public URLs and handles that you own or have explicit agency permission to promote.\n- Do not place simultaneous orders from multiple panels for the same target link while an order is active.\n\n## 2. Pricing & Delivery\n- Rates are billed per 1,000 units unless clearly marked as a Fixed Package.\n- Delivery speeds are estimates based on current upstream network load.",
  privacyTitle: "Privacy Policy",
  privacyContent: "# Privacy Policy\n\nGhouriSmm collects only the minimum operational information required to authenticate your account, secure wallet transactions, and dispatch orders.\n\n## Data We Store\n- Account email, display name, and hashed reseller API credentials.\n- Target campaign URLs, order counters, and immutable wallet ledger entries.\n\n## Data Protection\n- We never sell customer lists, target campaign URLs, or deposit history to third parties.",
  refundTitle: "Refund & Refill Policy",
  refundContent: "# Refund & Refill Policy\n\nYour wallet balance is protected by automated server-side settlement.\n\n## Partial & Canceled Orders\n- If an order cannot be started or stops early (**Partial** or **Canceled**), the unfulfilled balance is **automatically credited** back to your GhouriSmm wallet.\n\n## Refill Guarantees\n- Services marked with 30D or 60D Refill include one-click replenishment directly from your Orders table while within the warranty window."
};
var DEFAULT_EMAIL_TEMPLATES = {
  welcome: {
    id: "welcome",
    name: "Welcome Email",
    subject: "Welcome to {{siteName}}, {{name}}!",
    body: "# Welcome to {{siteName}}\n\nHi **{{name}}**, your wholesale SMM dashboard is ready.\n\n- Explore verified services at wholesale rates\n- Generate a reseller API v2 key inside **API Docs**\n- Top up your wallet on **Add Funds**"
  },
  orderReceipt: {
    id: "orderReceipt",
    name: "Order Confirmation",
    subject: "Order #{{orderId}} Confirmed \u2014 {{siteName}}",
    body: "# Order #{{orderId}} Received\n\nYour order for **{{serviceName}}** ({{quantity}} units) is queued for delivery.\n\n- Charge: **{{charge}}**\n- Target: {{link}}"
  },
  depositApproved: {
    id: "depositApproved",
    name: "Deposit Approved",
    subject: "Wallet Credited {{amount}} \u2014 {{siteName}}",
    body: "# Deposit Approved\n\nHi **{{name}}**, your manual payment proof ({{referenceId}}) has been approved.\n\n- Amount Credited: **{{amount}}**\n- New Wallet Balance: **{{balanceAfter}}**"
  },
  adminInvite: {
    id: "adminInvite",
    name: "Admin Team Invitation",
    subject: "You have been invited as an Administrator on {{siteName}}",
    body: "# Admin Invitation\n\nYou have been invited by **{{invitedBy}}** to join the **{{siteName}}** administration team.\n\nSign in with Google using **{{email}}** at `/login` to activate your permissions automatically."
  }
};

// server/logic/ordersAndLedger.ts
var retryTimers = /* @__PURE__ */ new Set();
async function appendAuditLog(params) {
  try {
    const docRef = adminDb.collection("auditLogs").doc();
    await docRef.set({
      id: docRef.id,
      actorUid: params.actorUid || "system",
      actorRole: params.actorRole || "system",
      actorEmail: params.actorEmail.slice(0, 200),
      action: params.action.slice(0, 160),
      target: params.target.slice(0, 200),
      oldValue: params.oldValue ? redactApiKeyFromText(params.oldValue, []).slice(0, 400) : "",
      newValue: params.newValue ? redactApiKeyFromText(params.newValue, []).slice(0, 400) : "",
      ip: params.ip ? params.ip.slice(0, 64) : "",
      detail: redactApiKeyFromText(params.detail, []),
      severity: params.severity || "info",
      createdAt: FieldValue.serverTimestamp()
    });
  } catch {
  }
}
async function adjustUserBalanceInTx(params) {
  const userRef = adminDb.collection("users").doc(params.userId);
  const txnRef = adminDb.collection("transactions").doc();
  const result = await adminDb.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new Error("User account does not exist.");
    }
    const userData = userSnap.data();
    const balanceBefore = roundCurrency(Number(userData.balance) || 0, 4);
    const balanceAfter = roundCurrency(balanceBefore + params.delta, 4);
    if (balanceAfter < 0) {
      throw new Error(
        `Insufficient wallet balance ($${balanceBefore.toFixed(2)} available, cannot deduct $${Math.abs(params.delta).toFixed(2)}).`
      );
    }
    tx.update(userRef, {
      balance: balanceAfter,
      updatedAt: FieldValue.serverTimestamp()
    });
    tx.set(txnRef, {
      id: txnRef.id,
      userId: params.userId,
      userEmail: String(userData.email || ""),
      type: params.type,
      description: params.description.slice(0, 300),
      reason: params.reason.slice(0, 300),
      actorEmail: params.actorEmail.slice(0, 200),
      amount: roundCurrency(params.delta, 4),
      balanceBefore,
      balanceAfter,
      method: params.method.slice(0, 80),
      referenceId: (params.referenceId || "").slice(0, 128),
      createdAt: FieldValue.serverTimestamp()
    });
    return { balanceBefore, balanceAfter, transactionId: txnRef.id };
  });
  return result;
}
async function maybeAutoDisableProviderServices(providerId, providerName) {
  try {
    const snap = await adminDb.collection("services").where("providerId", "==", providerId).where("enabled", "==", true).get();
    if (snap.empty) return;
    const batch = adminDb.batch();
    for (const d of snap.docs) {
      batch.update(d.ref, {
        enabled: false,
        autoDisabledReason: "low_balance",
        updatedAt: FieldValue.serverTimestamp()
      });
    }
    await batch.commit();
    await appendAuditLog({
      actorEmail: "system@ghourismm.com",
      action: "Auto-Disabled Provider Services",
      target: providerName,
      detail: `Temporarily paused ${snap.size} service(s) due to insufficient provider balance.`,
      severity: "warning"
    });
  } catch {
  }
}
async function tryAcquireDispatchLock(orderDocId) {
  const orderRef = adminDb.collection("orders").doc(orderDocId);
  return await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) return null;
    const o = snap.data();
    if (o.providerDispatched === true || o.dispatchLock === true || ["Processing", "In Progress", "Completed", "Canceled", "Needs Review"].includes(String(o.status))) {
      return null;
    }
    const nextAttempts = (Number(o.dispatchAttempts) || 0) + 1;
    tx.update(orderRef, {
      dispatchLock: true,
      dispatchAttempts: nextAttempts,
      updatedAt: FieldValue.serverTimestamp()
    });
    return { ...o, dispatchAttempts: nextAttempts };
  });
}
async function sendToProviderTarget(params) {
  const orderRef = adminDb.collection("orders").doc(params.orderDocId);
  const provSnap = await adminDb.collection("providers").doc(params.providerId).get();
  if (!provSnap.exists || provSnap.data()?.enabled === false || !provSnap.data()?.apiKeyEncrypted) {
    return { outcome: "retryable_fail", reason: "Mapped provider is disabled or unavailable." };
  }
  const provData = provSnap.data();
  const provName = String(provData.name || "Provider");
  try {
    const bal = await getProviderBalanceCached(params.providerId, {
      cacheSeconds: params.cacheSeconds
    });
    if (bal.lowBalanceAlert) {
      await appendAuditLog({
        actorEmail: "system@ghourismm.com",
        action: "Low Provider Balance Alert",
        target: provName,
        detail: `Live balance ($${bal.balance.toFixed(2)}) is below threshold ($${bal.lowBalanceThreshold.toFixed(2)}).`,
        severity: "warning"
      });
    }
    if (bal.balance < params.providerCost) {
      const reason = `Provider "${provName}" balance ($${bal.balance.toFixed(2)}) is below order cost ($${params.providerCost.toFixed(4)}). Queued awaiting stock.`;
      await orderRef.update({
        status: "Pending - Awaiting Stock",
        dispatchLock: false,
        errorMessage: reason.slice(0, 500),
        updatedAt: FieldValue.serverTimestamp()
      });
      if (params.autoDisableOnLowBalance) {
        await maybeAutoDisableProviderServices(params.providerId, provName);
      }
      return { outcome: "awaiting_stock", reason };
    }
  } catch (balErr) {
    const rawMsg = balErr instanceof Error ? balErr.message : "Balance check failed";
    const classified = classifyProviderError(rawMsg, balErr instanceof UpstreamTimeoutError);
    if (classified.kind === "ambiguous_timeout") {
      return { outcome: "retryable_fail", reason: `Balance check timed out: ${rawMsg}` };
    }
    return { outcome: "retryable_fail", reason: `Balance check failed: ${rawMsg}` };
  }
  try {
    const upstream = await executeProviderCall({
      providerId: params.providerId,
      providerName: provName,
      apiUrl: String(provData.apiUrl),
      apiKeyEncrypted: String(provData.apiKeyEncrypted),
      action: "add",
      orderNumber: params.orderNumber,
      run: (adapter) => adapter.createOrder({
        providerServiceId: params.providerServiceId,
        link: params.link,
        quantity: params.quantity,
        serviceType: params.serviceType,
        comments: params.comments,
        runs: params.runs,
        interval: params.interval
      })
    });
    const profit = roundCurrency(params.sellPrice - params.providerCost, 4);
    await orderRef.update({
      activeProviderId: params.providerId,
      activeProviderName: provName,
      activeProviderServiceId: params.providerServiceId,
      providerName: provName,
      providerCost: params.providerCost,
      profit,
      usedBackupProvider: params.usedBackup,
      providerOrderId: upstream.order,
      providerResponseRaw: upstream.rawResponse.slice(0, 800),
      providerDispatched: true,
      dispatchLock: false,
      errorMessage: "",
      needsReviewReason: "",
      status: "Processing",
      updatedAt: FieldValue.serverTimestamp()
    });
    return { outcome: "dispatched", providerOrderId: upstream.order, providerName: provName };
  } catch (err) {
    const isTimeout = err instanceof UpstreamTimeoutError;
    const rawMsg = err instanceof Error ? err.message : "Upstream dispatch error";
    const classified = classifyProviderError(rawMsg, isTimeout);
    if (classified.needsReview) {
      await orderRef.update({
        status: "Needs Review",
        dispatchLock: false,
        needsReviewReason: classified.userMessage.slice(0, 500),
        errorMessage: rawMsg.slice(0, 500),
        updatedAt: FieldValue.serverTimestamp()
      });
      await appendAuditLog({
        actorEmail: "system@ghourismm.com",
        action: "Order Flagged Needs Review",
        target: `Order #${params.orderNumber}`,
        detail: `${provName} timed out on action=add. Placed in Needs Review queue to avoid double spend.`,
        severity: "critical"
      });
      return { outcome: "needs_review", reason: classified.userMessage };
    }
    if (classified.kind === "permanent") {
      return { outcome: "permanent_fail", reason: classified.userMessage };
    }
    return { outcome: "retryable_fail", reason: rawMsg };
  }
}
async function dispatchOrderWithEngine(orderDocId, options) {
  const allowBg = options?.allowBackgroundRetries !== false;
  const maxAttempts = options?.maxAttempts ?? 3;
  const orderRef = adminDb.collection("orders").doc(orderDocId);
  const lockedOrder = await tryAcquireDispatchLock(orderDocId);
  if (!lockedOrder) {
    const currentSnap = await orderRef.get();
    const cur = currentSnap.data();
    return {
      status: cur?.status || "Pending",
      providerOrderId: String(cur?.providerOrderId || ""),
      errorMessage: cur?.errorMessage ? String(cur.errorMessage) : void 0
    };
  }
  const orderNumber = Number(lockedOrder.orderNumber);
  const serviceType = lockedOrder.serviceType || "Default";
  const dispatchQty = serviceType === "Drip-feed" && Number(lockedOrder.runs) > 0 ? Math.max(1, Math.floor(Number(lockedOrder.quantity) / Number(lockedOrder.runs))) : Number(lockedOrder.quantity);
  const settingsSnap = await adminDb.collection("settings").doc("site").get();
  const sData = settingsSnap.data() || {};
  const cacheSeconds = Number(sData.providerBalanceCacheSeconds ?? 45);
  const autoDisableOnLowBalance = Boolean(sData.autoDisableOnLowBalance);
  const activeProviderId = String(lockedOrder.activeProviderId || lockedOrder.providerId || "");
  const activeProviderServiceId = String(
    lockedOrder.activeProviderServiceId || lockedOrder.providerServiceId || ""
  );
  const sellPrice = Number(lockedOrder.sellPrice ?? lockedOrder.charge ?? 0);
  const providerCost = Number(lockedOrder.providerCost ?? 0);
  const attempt = Number(lockedOrder.dispatchAttempts || 1);
  if (!activeProviderId || !activeProviderServiceId) {
    await refundOrderInTx({
      orderDocId,
      targetStatus: "Failed",
      reason: "Auto-refund: service is not mapped to an upstream provider.",
      actorEmail: "system@ghourismm.com",
      errorMessage: "Service has no upstream provider mapping."
    });
    return { status: "Failed", providerOrderId: "FAILED", errorMessage: "Missing provider mapping." };
  }
  const primaryRes = await sendToProviderTarget({
    orderDocId,
    orderNumber,
    providerId: activeProviderId,
    providerServiceId: activeProviderServiceId,
    providerCost,
    sellPrice,
    link: String(lockedOrder.link),
    quantity: dispatchQty,
    serviceType,
    comments: lockedOrder.comments ? String(lockedOrder.comments) : void 0,
    runs: lockedOrder.runs ? Number(lockedOrder.runs) : void 0,
    interval: lockedOrder.interval ? Number(lockedOrder.interval) : void 0,
    usedBackup: Boolean(lockedOrder.usedBackupProvider),
    cacheSeconds,
    autoDisableOnLowBalance
  });
  if (primaryRes.outcome === "dispatched") {
    return { status: "Processing", providerOrderId: primaryRes.providerOrderId };
  }
  if (primaryRes.outcome === "awaiting_stock") {
    return { status: "Pending - Awaiting Stock", providerOrderId: "AWAITING_STOCK", errorMessage: primaryRes.reason };
  }
  if (primaryRes.outcome === "needs_review") {
    return { status: "Needs Review", providerOrderId: "NEEDS_REVIEW", errorMessage: primaryRes.reason };
  }
  if (primaryRes.outcome === "permanent_fail") {
    await refundOrderInTx({
      orderDocId,
      targetStatus: "Failed",
      reason: `Auto-refund: ${primaryRes.reason}`,
      actorEmail: "system@ghourismm.com",
      errorMessage: primaryRes.reason
    });
    await appendAuditLog({
      actorEmail: "system@ghourismm.com",
      action: "Order Permanently Failed & Refunded",
      target: `Order #${orderNumber}`,
      detail: primaryRes.reason,
      severity: "warning"
    });
    return { status: "Failed", providerOrderId: "FAILED", errorMessage: primaryRes.reason };
  }
  await orderRef.update({
    dispatchLock: false,
    errorMessage: `Attempt ${attempt}/${maxAttempts} failed: ${primaryRes.reason}`.slice(0, 500),
    updatedAt: FieldValue.serverTimestamp()
  });
  if (attempt < maxAttempts) {
    if (allowBg) {
      const delayMs = attempt === 1 ? 2500 : 6e3;
      const t = setTimeout(() => {
        retryTimers.delete(t);
        dispatchOrderWithEngine(orderDocId, { allowBackgroundRetries: true, maxAttempts }).catch(() => {
        });
      }, delayMs);
      retryTimers.add(t);
      return {
        status: "Pending",
        providerOrderId: "RETRY_QUEUED",
        errorMessage: `Temporary upstream issue; queued for automatic retry (${attempt}/${maxAttempts}).`
      };
    } else {
      await new Promise((r) => setTimeout(r, 1500));
      return await dispatchOrderWithEngine(orderDocId, { allowBackgroundRetries: false, maxAttempts });
    }
  }
  const backupProvId = String(lockedOrder.backupProviderId || "");
  const backupSvcId = String(lockedOrder.backupProviderServiceId || "");
  if (backupProvId && backupSvcId && !lockedOrder.usedBackupProvider) {
    const backupRate = Number(lockedOrder.backupProviderRatePer1000 ?? lockedOrder.providerRatePer1000 ?? 0);
    const totalQty = Number(lockedOrder.quantity) || 1;
    const backupCost = serviceType === "Package" ? roundCurrency(backupRate, 4) : roundCurrency(backupRate * totalQty / 1e3, 4);
    await orderRef.update({ dispatchLock: true, updatedAt: FieldValue.serverTimestamp() });
    const backupRes = await sendToProviderTarget({
      orderDocId,
      orderNumber,
      providerId: backupProvId,
      providerServiceId: backupSvcId,
      providerCost: backupCost,
      sellPrice,
      link: String(lockedOrder.link),
      quantity: dispatchQty,
      serviceType,
      comments: lockedOrder.comments ? String(lockedOrder.comments) : void 0,
      runs: lockedOrder.runs ? Number(lockedOrder.runs) : void 0,
      interval: lockedOrder.interval ? Number(lockedOrder.interval) : void 0,
      usedBackup: true,
      cacheSeconds,
      autoDisableOnLowBalance
    });
    if (backupRes.outcome === "dispatched") {
      await appendAuditLog({
        actorEmail: "system@ghourismm.com",
        action: "Order Failover Succeeded",
        target: `Order #${orderNumber}`,
        detail: `Primary provider failed after ${attempt} attempts; automatically fulfilled via backup provider "${backupRes.providerName}".`,
        severity: "warning"
      });
      return { status: "Processing", providerOrderId: backupRes.providerOrderId };
    }
    if (backupRes.outcome === "awaiting_stock") {
      return { status: "Pending - Awaiting Stock", providerOrderId: "AWAITING_STOCK", errorMessage: backupRes.reason };
    }
    if (backupRes.outcome === "needs_review") {
      return { status: "Needs Review", providerOrderId: "NEEDS_REVIEW", errorMessage: backupRes.reason };
    }
  }
  const finalError = `All provider dispatch attempts failed: ${primaryRes.reason}`;
  await refundOrderInTx({
    orderDocId,
    targetStatus: "Failed",
    reason: `Auto-refund: ${finalError}`,
    actorEmail: "system@ghourismm.com",
    errorMessage: finalError
  });
  await appendAuditLog({
    actorEmail: "system@ghourismm.com",
    action: "Order Failed & Auto-Refunded",
    target: `Order #${orderNumber}`,
    detail: finalError,
    severity: "critical"
  });
  return { status: "Failed", providerOrderId: "FAILED", errorMessage: finalError };
}
async function placeOrderServer(params) {
  const idemKey = params.idempotencyKey?.trim() || crypto2.randomUUID();
  if (params.idempotencyKey?.trim()) {
    const existingSnap = await adminDb.collection("orders").where("userId", "==", params.userId).where("idempotencyKey", "==", idemKey).limit(1).get();
    if (!existingSnap.empty) {
      const existing = existingSnap.docs[0].data();
      return {
        orderNumber: Number(existing.orderNumber),
        orderDocId: existingSnap.docs[0].id,
        status: existing.status,
        charge: Number(existing.sellPrice ?? existing.charge ?? 0),
        providerOrderId: String(existing.providerOrderId || ""),
        errorMessage: existing.errorMessage ? String(existing.errorMessage) : void 0
      };
    }
  }
  let serviceSnap = typeof params.serviceIdOrDisplayId === "string" && !/^\d+$/.test(params.serviceIdOrDisplayId) ? await adminDb.collection("services").doc(params.serviceIdOrDisplayId).get() : null;
  if (!serviceSnap || !serviceSnap.exists) {
    const displayIdNum = Number(params.serviceIdOrDisplayId);
    if (!Number.isFinite(displayIdNum)) {
      throw new Error("Selected service was not found.");
    }
    const q = await adminDb.collection("services").where("displayId", "==", displayIdNum).limit(1).get();
    if (q.empty) {
      throw new Error(`Service #${displayIdNum} was not found.`);
    }
    serviceSnap = q.docs[0];
  }
  const svcData = serviceSnap.data();
  const settingsSnap = await adminDb.collection("settings").doc("site").get();
  if (settingsSnap.exists && settingsSnap.data()?.maintenanceMode === true) {
    throw new Error("Orders are paused while the panel is in maintenance mode.");
  }
  const serviceType = svcData.serviceType || "Default";
  const serviceInput = {
    id: Number(svcData.displayId),
    min: Number(svcData.min),
    max: Number(svcData.max),
    ratePer1000: Number(svcData.ratePer1000),
    enabled: Boolean(svcData.enabled),
    serviceType,
    dripFeed: Boolean(svcData.dripFeed)
  };
  const userRef = adminDb.collection("users").doc(params.userId);
  const orderRef = adminDb.collection("orders").doc();
  const txnRef = adminDb.collection("transactions").doc();
  const counterRef = adminDb.collection("settings").doc("orderCounter");
  const txResult = await adminDb.runTransaction(async (tx) => {
    const [userSnap, counterSnap] = await Promise.all([tx.get(userRef), tx.get(counterRef)]);
    if (!userSnap.exists) {
      throw new Error("User account profile not found.");
    }
    const userData = userSnap.data();
    if (userData.status === "Suspended") {
      throw new Error("Your account is suspended and cannot place orders.");
    }
    const userBalance = roundCurrency(Number(userData.balance) || 0, 4);
    const customRates = userData.customRates || {};
    const check = validateOrderInput(serviceInput, params.link, params.quantity, userBalance, {
      comments: params.comments,
      runs: params.runs,
      interval: params.interval,
      customRates
    });
    if (!check.valid) {
      throw new Error(check.error || "Order validation failed.");
    }
    const nextNumber = (Number(counterSnap.data()?.lastOrderNumber) || 49e3) + 1;
    const balanceBefore = userBalance;
    const balanceAfter = roundCurrency(balanceBefore - check.charge, 4);
    const providerRate = Number(svcData.providerRatePer1000) || 0;
    const financials = calculateOrderFinancials({
      sellRatePer1000: serviceInput.ratePer1000,
      providerRatePer1000: providerRate,
      quantity: serviceType === "Drip-feed" && params.runs ? Math.max(1, Math.floor(check.effectiveQuantity / params.runs)) : check.effectiveQuantity,
      serviceType,
      runs: params.runs,
      serviceDisplayId: serviceInput.id,
      customRates
    });
    tx.set(counterRef, { lastOrderNumber: nextNumber, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.update(userRef, {
      balance: balanceAfter,
      totalSpent: roundCurrency((Number(userData.totalSpent) || 0) + check.charge, 4),
      ordersCount: (Number(userData.ordersCount) || 0) + 1,
      updatedAt: FieldValue.serverTimestamp()
    });
    const isManualService = Boolean(svcData.isManual === true || svcData.providerId === "manual");
    const provId = isManualService ? "manual" : String(svcData.providerId || "");
    const provName = isManualService ? "Manual Fulfillment" : String(svcData.providerName || "");
    const provSvcId = isManualService ? "MANUAL" : String(svcData.providerServiceId || "");
    tx.set(orderRef, {
      id: orderRef.id,
      orderNumber: nextNumber,
      userId: params.userId,
      userEmail: String(userData.email || ""),
      serviceId: serviceSnap.id,
      serviceDisplayId: Number(svcData.displayId),
      serviceName: String(svcData.name),
      serviceType,
      category: String(svcData.category),
      providerId: provId,
      providerName: provName,
      providerServiceId: provSvcId,
      activeProviderId: provId,
      activeProviderName: provName,
      activeProviderServiceId: provSvcId,
      backupProviderId: isManualService ? "" : String(svcData.backupProviderId || ""),
      backupProviderName: isManualService ? "" : String(svcData.backupProviderName || ""),
      backupProviderServiceId: isManualService ? "" : String(svcData.backupProviderServiceId || ""),
      backupProviderRatePer1000: isManualService ? 0 : Number(svcData.backupProviderRatePer1000 || 0),
      providerOrderId: isManualService ? "MANUAL" : "DISPATCHING",
      sellPrice: financials.sellPrice,
      providerCost: isManualService ? 0 : financials.providerCost,
      profit: isManualService ? financials.sellPrice : financials.profit,
      link: params.link.trim(),
      quantity: check.effectiveQuantity,
      comments: params.comments || "",
      runs: params.runs || 0,
      interval: params.interval || 0,
      charge: check.charge,
      refunded: false,
      refundedAmount: 0,
      startCount: 0,
      remains: check.effectiveQuantity,
      refillSupported: Boolean(svcData.refill),
      cancelSupported: Boolean(svcData.cancel),
      refillStatus: "None",
      idempotencyKey: idemKey,
      providerDispatched: false,
      dispatchLock: false,
      dispatchAttempts: 0,
      usedBackupProvider: false,
      errorMessage: "",
      needsReviewReason: "",
      status: "Pending",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    tx.set(txnRef, {
      id: txnRef.id,
      userId: params.userId,
      userEmail: String(userData.email || ""),
      type: "Order",
      description: `Order #${nextNumber} \xB7 ${svcData.name} (${check.effectiveQuantity.toLocaleString()})`,
      reason: "Order placement charge",
      actorEmail: String(userData.email || ""),
      amount: -check.charge,
      balanceBefore,
      balanceAfter,
      method: "Wallet",
      referenceId: String(nextNumber),
      createdAt: FieldValue.serverTimestamp()
    });
    return {
      orderNumber: nextNumber,
      charge: check.charge,
      isManualService,
      effectiveRate: resolveEffectiveRate(serviceInput.ratePer1000, serviceInput.id, customRates)
    };
  });
  if (txResult.isManualService) {
    return {
      orderNumber: txResult.orderNumber,
      orderDocId: orderRef.id,
      status: "Pending",
      charge: txResult.charge,
      providerOrderId: "MANUAL"
    };
  }
  const dispatchRes = await dispatchOrderWithEngine(orderRef.id, {
    allowBackgroundRetries: true,
    maxAttempts: 3
  });
  return {
    orderNumber: txResult.orderNumber,
    orderDocId: orderRef.id,
    status: dispatchRes.status,
    charge: txResult.charge,
    providerOrderId: dispatchRes.providerOrderId,
    errorMessage: dispatchRes.errorMessage
  };
}
async function refundOrderInTx(params) {
  const orderRef = adminDb.collection("orders").doc(params.orderDocId);
  const refundTxnRef = adminDb.collection("transactions").doc();
  return await adminDb.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new Error("Order not found.");
    }
    const o = orderSnap.data();
    if (o.refunded === true && params.targetStatus !== "Partial") {
      return { refunded: 0 };
    }
    const userRef = adminDb.collection("users").doc(String(o.userId));
    const userSnap = await tx.get(userRef);
    const charge = Number(o.sellPrice ?? o.charge ?? 0);
    const quantity = Number(o.quantity) || 0;
    const alreadyRefunded = Number(o.refundedAmount) || 0;
    const finalRemains = params.remains !== void 0 ? params.remains : params.targetStatus === "Canceled" || params.targetStatus === "Failed" ? quantity : Number(o.remains) || 0;
    const refundDelta = computeRefundAmount(
      charge,
      quantity,
      finalRemains,
      params.targetStatus,
      alreadyRefunded
    );
    const netRevenue = Math.max(0, roundCurrency(charge - (alreadyRefunded + refundDelta), 4));
    const actualCost = params.targetStatus === "Canceled" || params.targetStatus === "Failed" ? 0 : params.providerActualCharge !== void 0 ? roundCurrency(params.providerActualCharge, 4) : quantity > 0 && params.targetStatus === "Partial" ? roundCurrency((Number(o.providerCost) || 0) * Math.max(0, (quantity - finalRemains) / quantity), 4) : Number(o.providerCost) || 0;
    const orderUpdates = {
      status: params.targetStatus,
      remains: finalRemains,
      dispatchLock: false,
      profit: roundCurrency(netRevenue - actualCost, 4),
      updatedAt: FieldValue.serverTimestamp()
    };
    if (params.providerActualCharge !== void 0) {
      orderUpdates.providerActualCharge = roundCurrency(params.providerActualCharge, 4);
    }
    if (params.startCount !== void 0) {
      orderUpdates.startCount = params.startCount;
    }
    if (params.errorMessage !== void 0) {
      orderUpdates.errorMessage = params.errorMessage.slice(0, 500);
    }
    let newBalanceAfter;
    if (refundDelta > 0 && userSnap.exists) {
      const userData = userSnap.data();
      const balanceBefore = roundCurrency(Number(userData.balance) || 0, 4);
      const balanceAfter = roundCurrency(balanceBefore + refundDelta, 4);
      newBalanceAfter = balanceAfter;
      orderUpdates.refundedAmount = roundCurrency(alreadyRefunded + refundDelta, 4);
      if (params.targetStatus === "Canceled" || params.targetStatus === "Failed" || finalRemains >= quantity) {
        orderUpdates.refunded = true;
      }
      tx.update(userRef, {
        balance: balanceAfter,
        totalSpent: Math.max(0, roundCurrency((Number(userData.totalSpent) || 0) - refundDelta, 4)),
        updatedAt: FieldValue.serverTimestamp()
      });
      tx.set(refundTxnRef, {
        id: refundTxnRef.id,
        userId: String(o.userId),
        userEmail: String(o.userEmail || userData.email || ""),
        type: "Refund",
        description: `Refund for Order #${o.orderNumber} (${params.targetStatus})`,
        reason: params.reason.slice(0, 300),
        actorEmail: params.actorEmail.slice(0, 200),
        amount: refundDelta,
        balanceBefore,
        balanceAfter,
        method: "System Refund",
        referenceId: String(o.orderNumber),
        createdAt: FieldValue.serverTimestamp()
      });
    } else if (params.targetStatus === "Canceled" || params.targetStatus === "Failed") {
      orderUpdates.refunded = true;
    }
    tx.update(orderRef, orderUpdates);
    return { refunded: refundDelta, newBalanceAfter };
  });
}
async function processAwaitingStockOrders(providerId) {
  let reEnabledServices = 0;
  const provSnap = providerId ? await adminDb.collection("providers").where("id", "==", providerId).get() : await adminDb.collection("providers").where("enabled", "==", true).get();
  for (const pDoc of provSnap.docs) {
    try {
      const bal = await getProviderBalanceCached(pDoc.id, { forceRefresh: true });
      if (!bal.lowBalanceAlert && bal.balance > 0) {
        const disabledSvcs = await adminDb.collection("services").where("providerId", "==", pDoc.id).where("autoDisabledReason", "==", "low_balance").get();
        if (!disabledSvcs.empty) {
          const batch = adminDb.batch();
          for (const s of disabledSvcs.docs) {
            batch.update(s.ref, {
              enabled: true,
              autoDisabledReason: "",
              updatedAt: FieldValue.serverTimestamp()
            });
            reEnabledServices += 1;
          }
          await batch.commit();
        }
      }
    } catch {
    }
  }
  let q = adminDb.collection("orders").where("status", "==", "Pending - Awaiting Stock").limit(50);
  if (providerId) {
    q = adminDb.collection("orders").where("status", "==", "Pending - Awaiting Stock").where("activeProviderId", "==", providerId).limit(50);
  }
  const waitingSnap = await q.get();
  let dispatched = 0;
  let stillWaiting = 0;
  for (const docSnap of waitingSnap.docs) {
    const res = await dispatchOrderWithEngine(docSnap.id, {
      allowBackgroundRetries: false,
      maxAttempts: 2
    });
    if (res.status === "Processing") {
      dispatched += 1;
    } else if (res.status === "Pending - Awaiting Stock") {
      stillWaiting += 1;
    }
  }
  return {
    checked: waitingSnap.size,
    dispatched,
    stillWaiting,
    reEnabledServices
  };
}
async function adminSwitchProviderAndRetry(params) {
  const orderRef = adminDb.collection("orders").doc(params.orderDocId);
  const [orderSnap, provSnap] = await Promise.all([
    orderRef.get(),
    adminDb.collection("providers").doc(params.targetProviderId).get()
  ]);
  if (!orderSnap.exists) throw new Error("Order not found.");
  if (!provSnap.exists || provSnap.data()?.enabled === false) {
    throw new Error("Target provider does not exist or is disabled.");
  }
  const o = orderSnap.data();
  const p = provSnap.data();
  const rawDocId = `${params.targetProviderId}_${params.targetProviderServiceId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  const rawSvcSnap = await adminDb.collection("providerServices").doc(rawDocId).get();
  const newRate = rawSvcSnap.exists ? Number(rawSvcSnap.data().providerRatePer1000) : Number(o.providerRatePer1000 || 0);
  const serviceType = o.serviceType || "Default";
  const totalQty = Number(o.quantity) || 1;
  const newCost = serviceType === "Package" ? roundCurrency(newRate, 4) : roundCurrency(newRate * totalQty / 1e3, 4);
  const sellPrice = Number(o.sellPrice ?? o.charge ?? 0);
  if (Number(o.refundedAmount || 0) > 0) {
    await adjustUserBalanceInTx({
      userId: String(o.userId),
      delta: -Number(o.refundedAmount),
      type: "Order",
      description: `Re-dispatch Order #${o.orderNumber} via ${p.name}`,
      reason: "Admin switched provider and re-dispatched",
      actorEmail: params.adminEmail,
      method: "Wallet",
      referenceId: String(o.orderNumber)
    });
  }
  await orderRef.update({
    activeProviderId: params.targetProviderId,
    activeProviderName: String(p.name),
    activeProviderServiceId: params.targetProviderServiceId,
    providerCost: newCost,
    profit: roundCurrency(sellPrice - newCost, 4),
    usedBackupProvider: true,
    providerDispatched: false,
    dispatchLock: false,
    refunded: false,
    refundedAmount: 0,
    errorMessage: "",
    needsReviewReason: "",
    status: "Pending",
    updatedAt: FieldValue.serverTimestamp()
  });
  invalidateProviderBalanceCache(params.targetProviderId);
  const res = await dispatchOrderWithEngine(params.orderDocId, {
    allowBackgroundRetries: false,
    maxAttempts: 2
  });
  await appendAuditLog({
    actorUid: params.adminUid,
    actorEmail: params.adminEmail,
    action: "Switched Provider & Dispatched Order",
    target: `Order #${o.orderNumber}`,
    detail: `Routed to ${p.name} (service #${params.targetProviderServiceId}) -> status: ${res.status}`
  });
  return res;
}
async function syncOrdersWithProviders() {
  const activeSnap = await adminDb.collection("orders").where("status", "in", ["Pending", "Processing", "In Progress"]).limit(120).get();
  if (activeSnap.empty) {
    return { checked: 0, updated: 0, refunded: 0 };
  }
  const grouped = /* @__PURE__ */ new Map();
  for (const docSnap of activeSnap.docs) {
    const o = docSnap.data();
    const provId = String(o.activeProviderId || o.providerId || "");
    const provOrderId = String(o.providerOrderId || "");
    if (!provId || !provOrderId || ["DISPATCHING", "FAILED", "AWAITING_STOCK", "NEEDS_REVIEW", "RETRY_QUEUED"].includes(provOrderId)) {
      continue;
    }
    const list = grouped.get(provId) || [];
    list.push(docSnap);
    grouped.set(provId, list);
  }
  let updated = 0;
  let refunded = 0;
  for (const [provId, docs] of grouped.entries()) {
    const provDoc = await adminDb.collection("providers").doc(provId).get();
    if (!provDoc.exists) continue;
    const pData = provDoc.data();
    if (!pData.apiKeyEncrypted) continue;
    const provName = String(pData.name || "Provider");
    const provOrderIds = docs.map((d) => String(d.data().providerOrderId));
    let statusMap = {};
    try {
      statusMap = await executeProviderCall({
        providerId: provId,
        providerName: provName,
        apiUrl: String(pData.apiUrl),
        apiKeyEncrypted: String(pData.apiKeyEncrypted),
        action: provOrderIds.length > 1 ? "status_batch" : "status",
        run: (adapter) => adapter.getOrdersStatusBatch(provOrderIds)
      });
    } catch {
      for (const docSnap of docs) {
        const oid = String(docSnap.data().providerOrderId);
        try {
          statusMap[oid] = await executeProviderCall({
            providerId: provId,
            providerName: provName,
            apiUrl: String(pData.apiUrl),
            apiKeyEncrypted: String(pData.apiKeyEncrypted),
            action: "status",
            orderNumber: Number(docSnap.data().orderNumber),
            run: (adapter) => adapter.getOrderStatus(oid)
          });
        } catch {
        }
      }
    }
    for (const docSnap of docs) {
      const o = docSnap.data();
      const oid = String(o.providerOrderId);
      const statusRes = statusMap[oid];
      if (!statusRes) continue;
      try {
        if (statusRes.status === "Canceled" || statusRes.status === "Partial" || statusRes.status === "Failed") {
          const res = await refundOrderInTx({
            orderDocId: docSnap.id,
            targetStatus: statusRes.status,
            remains: statusRes.remains,
            startCount: statusRes.startCount,
            providerActualCharge: statusRes.charge,
            reason: `Auto-sync ${statusRes.status} refund`,
            actorEmail: "system@ghourismm.com"
          });
          if (res.refunded > 0) refunded += 1;
          updated += 1;
        } else if (statusRes.status !== o.status || statusRes.startCount !== o.startCount || statusRes.remains !== o.remains || statusRes.charge !== void 0) {
          const sellPrice = Number(o.sellPrice ?? o.charge ?? 0);
          const actualCost = statusRes.charge !== void 0 ? roundCurrency(statusRes.charge, 4) : Number(o.providerCost ?? 0);
          const updateFields = {
            status: statusRes.status,
            startCount: statusRes.startCount,
            remains: statusRes.status === "Completed" ? 0 : statusRes.remains,
            profit: roundCurrency(sellPrice - Number(o.refundedAmount || 0) - actualCost, 4),
            updatedAt: FieldValue.serverTimestamp()
          };
          if (statusRes.charge !== void 0) {
            updateFields.providerActualCharge = actualCost;
          }
          await docSnap.ref.update(updateFields);
          updated += 1;
        }
      } catch {
      }
    }
  }
  return { checked: activeSnap.size, updated, refunded };
}
async function syncAllProviderCatalogsAndPrices(params) {
  const settingsSnap = await adminDb.collection("settings").doc("site").get();
  const sData = settingsSnap.data() || {};
  const autoDisableLossRisk = Boolean(sData.autoDisableLossRisk);
  const autoAdjustPrice = Boolean(sData.autoAdjustPriceOnRateIncrease);
  const provSnap = await adminDb.collection("providers").where("enabled", "==", true).get();
  let checkedProviders = 0;
  let changedCount = 0;
  let lossRiskCount = 0;
  let autoAdjustedCount = 0;
  let unavailableCount = 0;
  for (const pDoc of provSnap.docs) {
    const pData = pDoc.data();
    if (!pData.apiKeyEncrypted) continue;
    const provName = String(pData.name || "Provider");
    try {
      const upstream = await executeProviderCall({
        providerId: pDoc.id,
        providerName: provName,
        apiUrl: String(pData.apiUrl),
        apiKeyEncrypted: String(pData.apiKeyEncrypted),
        action: "services",
        run: (adapter) => adapter.getServices()
      });
      checkedProviders += 1;
      if (upstream.length === 0) continue;
      const upstreamMap = new Map(upstream.map((u) => [u.providerServiceId, u]));
      const svcSnap = await adminDb.collection("services").where("providerId", "==", pDoc.id).get();
      const batch = adminDb.batch();
      for (const sDoc of svcSnap.docs) {
        const s = sDoc.data();
        const up = upstreamMap.get(String(s.providerServiceId));
        if (!up) {
          unavailableCount += 1;
          batch.update(sDoc.ref, {
            providerUnavailable: true,
            enabled: false,
            autoDisabledReason: "provider_removed",
            updatedAt: FieldValue.serverTimestamp()
          });
          continue;
        }
        const oldRate = Number(s.providerRatePer1000);
        const newRate = up.providerRatePer1000;
        const margin = Number(s.marginPercent) || 0;
        let sellRate = Number(s.ratePer1000) || 0;
        const rateChanged = detectPriceChange(oldRate, newRate);
        const updates = {
          providerUnavailable: false
        };
        if (rateChanged) {
          changedCount += 1;
          updates.previousProviderRate = oldRate;
          updates.providerRatePer1000 = newRate;
          updates.priceChanged = true;
          if (autoAdjustPrice) {
            sellRate = computeResellerPrice(newRate, margin);
            updates.ratePer1000 = sellRate;
            updates.priceChanged = false;
            autoAdjustedCount += 1;
          }
        }
        const lossRisk = isServiceLossRisk(sellRate, newRate);
        updates.lossRisk = lossRisk;
        if (lossRisk) {
          lossRiskCount += 1;
          if (autoDisableLossRisk && s.enabled !== false) {
            updates.enabled = false;
            updates.autoDisabledReason = "loss_risk";
          }
        }
        if (Object.keys(updates).length > 1 || rateChanged || lossRisk !== Boolean(s.lossRisk)) {
          updates.updatedAt = FieldValue.serverTimestamp();
          batch.update(sDoc.ref, updates);
        }
      }
      await batch.commit();
    } catch {
    }
  }
  await appendAuditLog({
    actorUid: params?.actorUid || "system",
    actorEmail: params?.actorEmail || "system@ghourismm.com",
    action: "Synced Catalog Prices & Safety",
    target: `${checkedProviders} providers`,
    detail: `Price changes: ${changedCount}, Loss risk: ${lossRiskCount}, Auto-adjusted: ${autoAdjustedCount}, Unavailable hidden: ${unavailableCount}.`,
    severity: lossRiskCount > 0 || unavailableCount > 0 ? "warning" : "info"
  });
  return {
    checkedProviders,
    changedCount,
    lossRiskCount,
    autoAdjustedCount,
    unavailableCount
  };
}
async function approveOrRejectPaymentProof(params) {
  const proofRef = adminDb.collection("paymentProofs").doc(params.proofId);
  const txnRef = adminDb.collection("transactions").doc();
  const res = await adminDb.runTransaction(async (tx) => {
    const proofSnap = await tx.get(proofRef);
    if (!proofSnap.exists) {
      throw new Error("Payment proof not found.");
    }
    const proof = proofSnap.data();
    if (proof.status !== "Pending") {
      throw new Error(`Payment proof ${params.proofId} has already been ${proof.status}.`);
    }
    let amountCredited = 0;
    if (params.decision === "Approved") {
      const userRef = adminDb.collection("users").doc(String(proof.userId));
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) {
        throw new Error("Target user account does not exist.");
      }
      const userData = userSnap.data();
      const amount = roundCurrency(Number(proof.amount) || 0, 4);
      const balanceBefore = roundCurrency(Number(userData.balance) || 0, 4);
      const balanceAfter = roundCurrency(balanceBefore + amount, 4);
      amountCredited = amount;
      tx.update(userRef, {
        balance: balanceAfter,
        updatedAt: FieldValue.serverTimestamp()
      });
      tx.set(txnRef, {
        id: txnRef.id,
        userId: String(proof.userId),
        userEmail: String(proof.userEmail || userData.email || ""),
        type: "Deposit",
        description: `${proof.method} Approved (${proof.referenceId})`,
        reason: `Manual deposit proof ${params.proofId} approved`,
        actorEmail: params.adminEmail,
        amount,
        balanceBefore,
        balanceAfter,
        method: String(proof.method),
        referenceId: String(proof.referenceId),
        createdAt: FieldValue.serverTimestamp()
      });
    }
    tx.update(proofRef, {
      status: params.decision,
      reviewedBy: params.adminEmail,
      updatedAt: FieldValue.serverTimestamp()
    });
    return { amountCredited };
  });
  await appendAuditLog({
    actorUid: params.adminUid,
    actorEmail: params.adminEmail,
    action: `${params.decision} Payment Proof`,
    target: params.proofId,
    detail: params.decision === "Approved" ? `Credited $${res.amountCredited.toFixed(2)} via ledger transaction.` : "Rejected manual deposit proof.",
    severity: params.decision === "Rejected" ? "warning" : "info"
  });
  return res;
}
async function ensureDefaultSettingsAndCatalog() {
  const settingsRef = adminDb.collection("settings").doc("site");
  const cmsRef = adminDb.collection("settings").doc("cms");
  const legalRef = adminDb.collection("settings").doc("legal");
  const emailsRef = adminDb.collection("settings").doc("emails");
  const [settingsSnap, cmsSnap, legalSnap, emailsSnap, catsSnap] = await Promise.all([
    settingsRef.get(),
    cmsRef.get(),
    legalRef.get(),
    emailsRef.get(),
    adminDb.collection("categories").limit(1).get()
  ]);
  if (!settingsSnap.exists) {
    await settingsRef.set({
      ...DEFAULT_SITE_SETTINGS,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: "system"
    });
  } else {
    const existing = settingsSnap.data();
    const patch = {};
    if (existing?.siteName === "SocialPulse") patch.siteName = "GhouriSmm";
    if (existing?.supportEmail === "desk@socialpulse.io") patch.supportEmail = "desk@ghourismm.com";
    if (!existing?.currencySymbol) patch.currencySymbol = "$";
    if (!existing?.currencyRates) patch.currencyRates = DEFAULT_SITE_SETTINGS.currencyRates;
    if (!existing?.whatsappNumber) patch.whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber;
    if (!existing?.adminSessionDuration) patch.adminSessionDuration = "12h";
    if (!existing?.paymentMethods || existing?.paymentMethods?.manualBinance === void 0) {
      patch.paymentMethods = {
        manualJazzCash: existing?.paymentMethods?.manualJazzCash ?? true,
        manualEasyPaisa: existing?.paymentMethods?.manualEasyPaisa ?? true,
        manualBinance: existing?.paymentMethods?.manualBinance ?? existing?.paymentMethods?.manualUsdt ?? true
      };
    }
    if (!existing?.manualPaymentInstructions) {
      patch.manualPaymentInstructions = DEFAULT_SITE_SETTINGS.manualPaymentInstructions;
    } else {
      const m = existing.manualPaymentInstructions;
      const needsUpgrade = m.easyPaisaAccountNumber === "03450000000" || m.easyPaisaAccountTitle === "GhouriSmm Merchant" || !m.binanceLabel;
      if (needsUpgrade) {
        patch.manualPaymentInstructions = {
          ...DEFAULT_SITE_SETTINGS.manualPaymentInstructions,
          ...m,
          easyPaisaLabel: !m.easyPaisaLabel || m.easyPaisaLabel === "EasyPaisa / Raast" ? "EasyPaisa / SadaPay" : m.easyPaisaLabel,
          easyPaisaAccountTitle: !m.easyPaisaAccountTitle || m.easyPaisaAccountTitle === "GhouriSmm Merchant" ? "Muhammad Iqrash" : m.easyPaisaAccountTitle,
          easyPaisaAccountNumber: !m.easyPaisaAccountNumber || m.easyPaisaAccountNumber === "03450000000" ? "03002023214" : m.easyPaisaAccountNumber,
          easyPaisaDetails: !m.easyPaisaAccountNumber || m.easyPaisaAccountNumber === "03450000000" ? DEFAULT_SITE_SETTINGS.manualPaymentInstructions.easyPaisaDetails : m.easyPaisaDetails,
          binanceLabel: m.binanceLabel || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binanceLabel,
          binancePayId: m.binancePayId || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binancePayId,
          binanceWalletAddress: m.binanceWalletAddress || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binanceWalletAddress,
          binanceQrUrl: m.binanceQrUrl ?? "",
          binanceDetails: m.binanceDetails || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binanceDetails
        };
      }
    }
    if (Object.keys(patch).length > 0) {
      patch.updatedAt = FieldValue.serverTimestamp();
      await settingsRef.update(patch);
    }
  }
  if (!cmsSnap.exists) {
    await cmsRef.set({
      ...DEFAULT_CMS_CONFIG,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: "system"
    });
  }
  if (!legalSnap.exists) {
    await legalRef.set({
      ...DEFAULT_LEGAL_PAGES,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: "system"
    });
  }
  if (!emailsSnap.exists) {
    await emailsRef.set({
      ...DEFAULT_EMAIL_TEMPLATES,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: "system"
    });
  }
  if (catsSnap.empty) {
    const batch = adminDb.batch();
    for (const c of DEFAULT_CATEGORIES) {
      batch.set(adminDb.collection("categories").doc(c.id), {
        ...c,
        updatedAt: FieldValue.serverTimestamp()
      });
    }
    await batch.commit();
  }
}

// server/validation.ts
import { z } from "zod";
var providerCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  apiUrl: z.string().trim().min(3).max(500),
  apiKey: z.string().trim().min(4).max(300),
  note: z.string().trim().max(500).optional().default(""),
  enabled: z.boolean().optional().default(true),
  lowBalanceThreshold: z.number().min(0).max(1e5).optional().default(10),
  adapterType: z.enum(["smm_v2"]).optional().default("smm_v2")
});
var providerUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  apiUrl: z.string().trim().min(3).max(500).optional(),
  apiKey: z.string().trim().min(4).max(300).optional(),
  note: z.string().trim().max(500).optional(),
  enabled: z.boolean().optional(),
  lowBalanceThreshold: z.number().min(0).max(1e5).optional()
});
var importServicesSchema = z.object({
  providerId: z.string().trim().min(1).max(128),
  items: z.array(
    z.object({
      providerServiceId: z.string().trim().min(1).max(64),
      name: z.string().trim().min(1).max(240),
      category: z.string().trim().min(1).max(80),
      serviceType: z.enum(["Default", "Package", "Custom Comments", "Drip-feed"]).optional(),
      description: z.string().trim().max(1e3).optional().default(""),
      providerRatePer1000: z.number().min(0).max(1e6).optional(),
      marginPercent: z.number().min(0).max(1e4),
      min: z.number().int().min(1).optional(),
      max: z.number().int().min(1).optional(),
      avgTime: z.string().trim().max(64).optional().default("15 mins"),
      refill: z.boolean().optional(),
      dripFeed: z.boolean().optional(),
      cancel: z.boolean().optional(),
      enabled: z.boolean().optional().default(true)
    })
  ).min(1).max(500)
});
var manualServiceCreateSchema = z.object({
  name: z.string().trim().min(2).max(240),
  category: z.string().trim().min(1).max(80),
  serviceType: z.enum(["Default", "Package", "Custom Comments", "Drip-feed"]).optional().default("Default"),
  description: z.string().trim().max(1e3).optional().default(""),
  ratePer1000: z.number().min(0).max(1e6),
  min: z.number().int().min(1).max(5e7),
  max: z.number().int().min(1).max(5e7),
  avgTime: z.string().trim().max(64).optional().default("1\u20136 hours"),
  refill: z.boolean().optional().default(false),
  dripFeed: z.boolean().optional().default(false),
  cancel: z.boolean().optional().default(true),
  enabled: z.boolean().optional().default(true)
});
var serviceUpdateSchema = z.object({
  name: z.string().trim().min(1).max(240).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  serviceType: z.enum(["Default", "Package", "Custom Comments", "Drip-feed"]).optional(),
  description: z.string().trim().max(1e3).optional(),
  marginPercent: z.number().min(0).max(1e4).optional(),
  ratePer1000: z.number().min(0).max(1e6).optional(),
  min: z.number().int().min(1).optional(),
  max: z.number().int().min(1).optional(),
  avgTime: z.string().trim().max(64).optional(),
  refill: z.boolean().optional(),
  dripFeed: z.boolean().optional(),
  cancel: z.boolean().optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1e6).optional(),
  backupProviderId: z.string().trim().max(128).optional(),
  backupProviderServiceId: z.string().trim().max(64).optional(),
  backupProviderRatePer1000: z.number().min(0).max(1e6).optional()
});
var bulkServicesSchema = z.object({
  serviceIds: z.array(z.string().trim().min(1).max(128)).min(1).max(500),
  action: z.enum(["enable", "disable", "delete", "category", "margin", "applySyncedPrices", "reorder"]),
  category: z.string().trim().min(1).max(80).optional(),
  marginPercent: z.number().min(0).max(1e4).optional()
});
var categoryUpsertSchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  name: z.string().trim().min(1).max(80),
  icon: z.string().trim().min(1).max(40).optional().default("Layers"),
  sortOrder: z.number().int().min(0).max(1e4).optional(),
  defaultMarginPercent: z.number().min(0).max(1e4).optional().default(60),
  enabled: z.boolean().optional().default(true)
});
var categoryReorderSchema = z.object({
  orderedIds: z.array(z.string().trim().min(1).max(128)).min(1).max(100)
});
var orderCreateSchema = z.object({
  serviceId: z.union([z.number().int().positive(), z.string().trim().min(1).max(128)]),
  link: z.string().trim().min(3).max(500),
  quantity: z.number().int().min(1).max(5e7).optional().default(1),
  comments: z.string().max(4e3).optional(),
  runs: z.number().int().min(2).max(200).optional(),
  interval: z.number().int().min(5).max(10080).optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional()
});
var adminOrderStatusSchema = z.object({
  status: z.enum([
    "Pending",
    "Pending - Awaiting Stock",
    "Processing",
    "In Progress",
    "Needs Review",
    "Completed",
    "Partial",
    "Canceled",
    "Failed"
  ]),
  remains: z.number().int().min(0).optional()
});
var adminSwitchProviderSchema = z.object({
  providerId: z.string().trim().min(1).max(128),
  providerServiceId: z.string().trim().min(1).max(64)
});
var userBalanceAdjustSchema = z.object({
  delta: z.number().refine((n) => Number.isFinite(n) && n !== 0 && Math.abs(n) <= 1e6, {
    message: "Amount must be a non-zero number within bounds."
  }),
  reason: z.string().trim().min(2).max(300)
});
var userCustomRatesSchema = z.object({
  customRates: z.record(z.string().min(1).max(32), z.number().min(0).max(1e6))
});
var userStandingSchema = z.object({
  status: z.enum(["Active", "Suspended"])
});
var paymentProofCreateSchema = z.object({
  method: z.string().trim().min(2).max(80),
  amount: z.number().positive().max(1e6),
  referenceId: z.string().trim().min(2).max(140),
  note: z.string().trim().max(500).optional().default(""),
  screenshotLabel: z.string().trim().min(1).max(200),
  screenshotPreviewUrl: z.string().max(2e5).optional()
});
var paymentReviewSchema = z.object({
  decision: z.enum(["Approved", "Rejected"])
});
var hexColorSchema = z.string().trim().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
var settingsUpdateSchema = z.object({
  siteName: z.string().trim().min(1).max(80).optional(),
  logoUrl: z.string().trim().max(500).optional(),
  faviconUrl: z.string().trim().max(500).optional(),
  seoTitle: z.string().trim().max(160).optional(),
  seoDescription: z.string().trim().max(400).optional(),
  currency: z.string().trim().min(3).max(8).optional(),
  currencySymbol: z.string().trim().min(1).max(8).optional(),
  currencyRates: z.record(z.string().trim().min(2).max(8), z.number().positive().max(1e6)).optional(),
  defaultTheme: z.string().trim().min(2).max(64).optional(),
  displayFont: z.string().trim().max(80).optional(),
  bodyFont: z.string().trim().max(80).optional(),
  customColors: z.object({
    enabled: z.boolean(),
    primary: hexColorSchema,
    secondary: hexColorSchema,
    background: hexColorSchema,
    surface: hexColorSchema,
    text: hexColorSchema
  }).optional(),
  announcement: z.string().trim().max(500).optional(),
  globalMarginPercent: z.number().min(0).max(1e4).optional(),
  minDeposit: z.number().min(0).max(1e5).optional(),
  supportEmail: z.string().trim().email().max(200).optional(),
  whatsappNumber: z.string().trim().max(40).optional(),
  maintenanceMode: z.boolean().optional(),
  maintenanceMessage: z.string().trim().max(600).optional(),
  adminSessionDuration: z.enum(["12h", "7d"]).optional(),
  autoDisableOnLowBalance: z.boolean().optional(),
  autoDisableLossRisk: z.boolean().optional(),
  autoAdjustPriceOnRateIncrease: z.boolean().optional(),
  providerBalanceCacheSeconds: z.number().int().min(30).max(60).optional(),
  paymentMethods: z.object({
    manualJazzCash: z.boolean(),
    manualEasyPaisa: z.boolean(),
    manualBinance: z.boolean()
  }).optional(),
  manualPaymentInstructions: z.object({
    jazzCashLabel: z.string().trim().min(1).max(80),
    jazzCashAccountTitle: z.string().trim().max(120),
    jazzCashTillId: z.string().trim().max(40),
    jazzCashQrUrl: z.string().trim().max(500),
    jazzCashDetails: z.string().trim().max(600),
    easyPaisaLabel: z.string().trim().min(1).max(80),
    easyPaisaAccountTitle: z.string().trim().max(120),
    easyPaisaAccountNumber: z.string().trim().max(60),
    easyPaisaQrUrl: z.string().trim().max(500),
    easyPaisaDetails: z.string().trim().max(600),
    binanceLabel: z.string().trim().min(1).max(80),
    binancePayId: z.string().trim().max(80),
    binanceWalletAddress: z.string().trim().max(160),
    binanceQrUrl: z.string().trim().max(500),
    binanceDetails: z.string().trim().max(600),
    generalNote: z.string().trim().max(400)
  }).optional()
});
var adminPermissionsObjectSchema = z.object({
  manageServices: z.boolean().optional().default(false),
  manageProviders: z.boolean().optional().default(false),
  manageUsers: z.boolean().optional().default(false),
  manageOrders: z.boolean().optional().default(false),
  managePayments: z.boolean().optional().default(false),
  manageTickets: z.boolean().optional().default(false),
  manageSettings: z.boolean().optional().default(false),
  manageAdmins: z.boolean().optional().default(false)
});
var adminInviteCreateSchema = z.object({
  email: z.string().trim().email().max(200),
  permissions: adminPermissionsObjectSchema.optional()
});
var adminUpdatePermissionsSchema = z.object({
  permissions: adminPermissionsObjectSchema
});
var adminSuspendSchema = z.object({
  status: z.enum(["Active", "Suspended"])
});
var cmsUpdateSchema = z.object({
  summary: z.string().trim().max(200).optional(),
  cms: z.object({
    announcementEnabled: z.boolean(),
    announcementText: z.string().trim().max(500),
    heroEyebrow: z.string().trim().min(1).max(120),
    heroHeadline: z.string().trim().min(1).max(160),
    heroHighlight: z.string().trim().max(120),
    heroSubtext: z.string().trim().min(1).max(600),
    heroPrimaryCta: z.string().trim().min(1).max(60),
    heroSecondaryCta: z.string().trim().min(1).max(60),
    heroTrustBadges: z.array(z.string().trim().min(1).max(80)).max(6),
    stats: z.array(
      z.object({
        id: z.string().trim().min(1).max(64),
        label: z.string().trim().min(1).max(80),
        value: z.number().min(0).max(1e9),
        suffix: z.string().trim().max(16),
        prefix: z.string().trim().max(16).optional()
      })
    ).min(1).max(6),
    featuresEyebrow: z.string().trim().max(80),
    featuresHeadline: z.string().trim().min(1).max(180),
    features: z.array(
      z.object({
        id: z.string().trim().min(1).max(64),
        title: z.string().trim().min(1).max(120),
        description: z.string().trim().min(1).max(400),
        icon: z.string().trim().min(1).max(40)
      })
    ).max(12),
    howItWorksEyebrow: z.string().trim().max(80),
    howItWorksHeadline: z.string().trim().min(1).max(180),
    howItWorksSubtext: z.string().trim().max(300),
    steps: z.array(
      z.object({
        id: z.string().trim().min(1).max(64),
        step: z.string().trim().min(1).max(16),
        title: z.string().trim().min(1).max(120),
        description: z.string().trim().min(1).max(400)
      })
    ).max(8),
    testimonialsHeadline: z.string().trim().min(1).max(160),
    testimonials: z.array(
      z.object({
        id: z.string().trim().min(1).max(64),
        name: z.string().trim().min(1).max(100),
        role: z.string().trim().max(100),
        company: z.string().trim().max(120),
        quote: z.string().trim().min(1).max(600),
        metric: z.string().trim().max(100)
      })
    ).max(12),
    faqsHeadline: z.string().trim().min(1).max(160),
    faqs: z.array(
      z.object({
        id: z.string().trim().min(1).max(64),
        question: z.string().trim().min(1).max(240),
        answer: z.string().trim().min(1).max(1200)
      })
    ).max(20),
    footerTagline: z.string().trim().max(300),
    footerLinks: z.array(
      z.object({
        id: z.string().trim().min(1).max(64),
        label: z.string().trim().min(1).max(80),
        href: z.string().trim().min(1).max(300)
      })
    ).max(15),
    socialLinks: z.array(
      z.object({
        id: z.string().trim().min(1).max(64),
        platform: z.string().trim().min(1).max(60),
        url: z.string().trim().min(1).max(300)
      })
    ).max(10)
  })
});
var legalPagesUpdateSchema = z.object({
  termsTitle: z.string().trim().min(1).max(120),
  termsContent: z.string().max(3e4),
  privacyTitle: z.string().trim().min(1).max(120),
  privacyContent: z.string().max(3e4),
  refundTitle: z.string().trim().min(1).max(120),
  refundContent: z.string().max(3e4)
});
var emailTplSchema = z.object({
  id: z.enum(["welcome", "orderReceipt", "depositApproved", "adminInvite"]),
  name: z.string().trim().min(1).max(100),
  subject: z.string().trim().min(1).max(200),
  body: z.string().max(15e3)
});
var emailTemplatesUpdateSchema = z.object({
  welcome: emailTplSchema,
  orderReceipt: emailTplSchema,
  depositApproved: emailTplSchema,
  adminInvite: emailTplSchema
});
var adminLoginAttemptSchema = z.object({
  email: z.string().trim().max(200),
  reason: z.string().trim().max(200).optional().default("unauthorized_admin_login")
});
var publicApiV2Schema = z.object({
  key: z.string().trim().min(8).max(128),
  action: z.enum(["services", "add", "status", "balance", "refill", "cancel"]),
  service: z.union([z.number(), z.string()]).optional(),
  link: z.string().trim().max(500).optional(),
  quantity: z.union([z.number(), z.string()]).optional(),
  comments: z.string().max(4e3).optional(),
  runs: z.union([z.number(), z.string()]).optional(),
  interval: z.union([z.number(), z.string()]).optional(),
  order: z.union([z.number(), z.string()]).optional(),
  orders: z.string().max(1e3).optional()
});

// server/routes/apiRoutes.ts
var apiRouter = Router();
var generalApiLimiter = rateLimit({
  windowMs: 60 * 1e3,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many API requests, please retry shortly." }
});
apiRouter.use(generalApiLimiter);
var adminLoginFailures = /* @__PURE__ */ new Map();
var ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1e3;
var ADMIN_LOGIN_MAX_ATTEMPTS = 5;
function handleServerError(res, err, fallback) {
  if (isIamPermissionError(err)) {
    res.status(503).json({
      error: "SERVER_IAM_REQUIRED",
      message: "Server-side Firebase Admin credentials are not configured on this host. Set FIREBASE_SERVICE_ACCOUNT_JSON (or grant roles/datastore.user & roles/firebaseauth.admin on Cloud Run) to enable automated ledger & API v2 endpoints."
    });
    return;
  }
  const msg = err instanceof Error ? err.message : fallback;
  res.status(400).json({ error: msg });
}
apiRouter.post("/auth/session", requireAuth, async (req, res) => {
  try {
    const decoded = req.authUser;
    const fallbackName = typeof req.body?.name === "string" ? req.body.name : void 0;
    const result = await ensureUserAndAdminBootstrap(decoded, fallbackName);
    let sessionDuration = "12h";
    if (result.iamAvailable) {
      await ensureDefaultSettingsAndCatalog().catch(() => {
      });
      const settingsSnap = await adminDb.collection("settings").doc("site").get().catch(() => null);
      if (settingsSnap?.exists && settingsSnap.data()?.adminSessionDuration === "7d") {
        sessionDuration = "7d";
      }
    }
    const authTime = decoded.auth_time || Math.floor(Date.now() / 1e3);
    const maxAgeSec = resolveSessionMaxAgeSeconds(sessionDuration);
    res.json({
      ...result,
      sessionDuration,
      sessionExpiresAt: (authTime + maxAgeSec) * 1e3
    });
  } catch (err) {
    handleServerError(res, err, "Failed to establish session.");
  }
});
apiRouter.post("/auth/admin-login-attempt", async (req, res) => {
  const parsed = adminLoginAttemptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid login attempt payload." });
    return;
  }
  const ip = getSafeClientIp(req);
  const emailNorm = normalizeEmail(parsed.data.email);
  const now = Date.now();
  const key = `${ip}`;
  let tracker = adminLoginFailures.get(key);
  if (tracker && now - tracker.windowStartMs > ADMIN_LOGIN_WINDOW_MS && now > tracker.lockedUntilMs) {
    tracker = void 0;
    adminLoginFailures.delete(key);
  }
  if (tracker && now < tracker.lockedUntilMs) {
    const retryAfterSec = Math.max(1, Math.ceil((tracker.lockedUntilMs - now) / 1e3));
    res.status(429).json({
      error: "RATE_LIMITED",
      lockedUntilMs: tracker.lockedUntilMs,
      retryAfterSec,
      message: `Too many unauthorized admin login attempts. Temporarily locked for ${Math.ceil(retryAfterSec / 60)} minute(s).`
    });
    return;
  }
  const nextCount = (tracker?.count || 0) + 1;
  const lockedUntilMs = nextCount >= ADMIN_LOGIN_MAX_ATTEMPTS ? now + ADMIN_LOGIN_WINDOW_MS : 0;
  adminLoginFailures.set(key, {
    count: nextCount,
    windowStartMs: tracker?.windowStartMs || now,
    lockedUntilMs
  });
  try {
    const alertRef = adminDb.collection("securityAlerts").doc();
    await alertRef.set({
      id: alertRef.id,
      type: lockedUntilMs > 0 ? "rate_limited_admin_login" : "unknown_admin_login",
      emailAttempted: emailNorm || "unknown",
      ip,
      userAgent: String(req.headers["user-agent"] || "").slice(0, 200),
      count: nextCount,
      lockedUntilMs,
      createdAt: FieldValue.serverTimestamp()
    });
    await appendAuditLog({
      actorUid: "anonymous",
      actorRole: "system",
      actorEmail: emailNorm || "unknown@anonymous",
      action: lockedUntilMs > 0 ? "Admin Login Lockout Triggered" : "Unauthorized Admin Login Attempt",
      target: "/admin/login",
      ip,
      detail: `Failed restricted /admin/login attempt #${nextCount} for "${emailNorm || "unknown"}" (${parsed.data.reason}).`,
      severity: "critical"
    });
  } catch {
  }
  if (lockedUntilMs > 0) {
    res.status(429).json({
      error: "RATE_LIMITED",
      lockedUntilMs,
      retryAfterSec: Math.ceil(ADMIN_LOGIN_WINDOW_MS / 1e3),
      message: "Too many unauthorized admin login attempts. Temporary 15-minute lockout activated."
    });
    return;
  }
  res.status(403).json({
    error: "UNAUTHORIZED_ADMIN_LOGIN",
    remainingAttempts: Math.max(0, ADMIN_LOGIN_MAX_ATTEMPTS - nextCount),
    message: "Credentials are not authorized for restricted console access."
  });
});
apiRouter.post("/orders", requireActiveUser, async (req, res) => {
  const parsed = orderCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid order payload.", details: parsed.error.flatten() });
    return;
  }
  try {
    const d = parsed.data;
    const result = await placeOrderServer({
      userId: req.authUser.uid,
      serviceIdOrDisplayId: d.serviceId,
      link: d.link,
      quantity: d.quantity,
      comments: d.comments,
      runs: d.runs,
      interval: d.interval,
      idempotencyKey: d.idempotencyKey
    });
    res.status(result.status === "Failed" ? 502 : 201).json(result);
  } catch (err) {
    handleServerError(res, err, "Unable to place order.");
  }
});
apiRouter.post("/orders/:orderDocId/refill", requireActiveUser, async (req, res) => {
  try {
    const orderRef = adminDb.collection("orders").doc(req.params.orderDocId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const o = snap.data();
    if (o.userId !== req.authUser.uid) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    if (!o.refillSupported || o.status !== "Completed") {
      res.status(400).json({ error: "Order is not eligible for refill." });
      return;
    }
    const targetProvId = String(o.activeProviderId || o.providerId || "");
    if (targetProvId === "manual") {
      await orderRef.update({
        status: "Processing",
        refillStatus: "Requested",
        updatedAt: FieldValue.serverTimestamp()
      });
      res.json({ ok: true, refill: true, refillStatus: "Requested" });
      return;
    }
    const provSnap = await adminDb.collection("providers").doc(targetProvId).get();
    if (!provSnap.exists || !provSnap.data()?.apiKeyEncrypted) {
      res.status(400).json({ error: "Fulfillment node is currently unavailable." });
      return;
    }
    const refillRes = await executeProviderCall({
      providerId: targetProvId,
      providerName: String(provSnap.data().name),
      apiUrl: String(provSnap.data().apiUrl),
      apiKeyEncrypted: String(provSnap.data().apiKeyEncrypted),
      action: "refill",
      orderNumber: Number(o.orderNumber),
      run: (adapter) => adapter.refillOrder(String(o.providerOrderId))
    });
    const nextRefillStatus = refillRes.refill === false ? "Rejected" : "Requested";
    await orderRef.update({
      status: nextRefillStatus === "Rejected" ? o.status : "Processing",
      refillStatus: nextRefillStatus,
      refillId: typeof refillRes.refill === "string" ? refillRes.refill : "",
      updatedAt: FieldValue.serverTimestamp()
    });
    res.json({ ok: true, refill: refillRes.refill, refillStatus: nextRefillStatus });
  } catch (err) {
    handleServerError(res, err, "Refill request failed.");
  }
});
apiRouter.post("/orders/:orderDocId/cancel", requireActiveUser, async (req, res) => {
  try {
    const orderRef = adminDb.collection("orders").doc(req.params.orderDocId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const o = snap.data();
    if (o.userId !== req.authUser.uid) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    if (!o.cancelSupported || !["Pending", "Pending - Awaiting Stock", "Processing", "In Progress"].includes(String(o.status))) {
      res.status(400).json({ error: "This order cannot be canceled." });
      return;
    }
    const targetProvId = String(o.activeProviderId || o.providerId || "");
    if (targetProvId && targetProvId !== "manual" && o.providerDispatched) {
      const provSnap = await adminDb.collection("providers").doc(targetProvId).get();
      if (provSnap.exists && provSnap.data()?.apiKeyEncrypted) {
        await executeProviderCall({
          providerId: targetProvId,
          providerName: String(provSnap.data().name),
          apiUrl: String(provSnap.data().apiUrl),
          apiKeyEncrypted: String(provSnap.data().apiKeyEncrypted),
          action: "cancel",
          orderNumber: Number(o.orderNumber),
          run: (adapter) => adapter.cancelOrder(String(o.providerOrderId))
        }).catch(() => {
        });
      }
    }
    const refundRes = await refundOrderInTx({
      orderDocId: orderRef.id,
      targetStatus: "Canceled",
      reason: "Canceled by customer",
      actorEmail: String(req.authUser.email || "")
    });
    res.json({ ok: true, refunded: refundRes.refunded });
  } catch (err) {
    handleServerError(res, err, "Order cancellation failed.");
  }
});
apiRouter.post("/payments/proof", requireActiveUser, async (req, res) => {
  const parsed = paymentProofCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid payment proof.", details: parsed.error.flatten() });
    return;
  }
  try {
    const d = parsed.data;
    const settingsSnap = await adminDb.collection("settings").doc("site").get();
    const minDep = Number(settingsSnap.data()?.minDeposit ?? 5);
    if (d.amount < minDep) {
      res.status(400).json({ error: `Minimum manual deposit is $${minDep.toFixed(2)}.` });
      return;
    }
    const proofRef = adminDb.collection("paymentProofs").doc();
    await proofRef.set({
      id: proofRef.id,
      userId: req.authUser.uid,
      userEmail: String(req.authUser.email || ""),
      method: d.method,
      amount: roundCurrency(d.amount, 2),
      referenceId: d.referenceId,
      note: d.note || "Manual wallet top-up proof.",
      screenshotLabel: d.screenshotLabel,
      screenshotPreviewUrl: d.screenshotPreviewUrl || "",
      status: "Pending",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    res.status(201).json({ ok: true, proofId: proofRef.id });
  } catch (err) {
    handleServerError(res, err, "Failed to submit payment proof.");
  }
});
apiRouter.post("/user/api-key", requireActiveUser, async (req, res) => {
  try {
    const uid = req.authUser.uid;
    const rawKey = generateUserApiKey();
    const keyHash = sha256Hex(rawKey);
    const keyMasked = maskSecretKey(rawKey);
    const existingKeys = await adminDb.collection("apiKeys").where("uid", "==", uid).get();
    const batch = adminDb.batch();
    for (const docSnap of existingKeys.docs) {
      batch.delete(docSnap.ref);
    }
    batch.set(adminDb.collection("apiKeys").doc(keyHash), {
      hash: keyHash,
      uid,
      keyMasked,
      createdAt: FieldValue.serverTimestamp()
    });
    batch.update(adminDb.collection("users").doc(uid), {
      apiKeyMasked: keyMasked,
      updatedAt: FieldValue.serverTimestamp()
    });
    await batch.commit();
    res.json({ apiKey: rawKey, apiKeyMasked: keyMasked });
  } catch (err) {
    handleServerError(res, err, "Failed to generate API key.");
  }
});
apiRouter.get("/admin/team", requireOwner, async (_req, res) => {
  try {
    const [adminsSnap, invitesSnap] = await Promise.all([
      adminDb.collection("admins").get(),
      adminDb.collection("adminInvites").get()
    ]);
    const members = adminsSnap.docs.map((d) => {
      const x = d.data();
      return {
        uid: d.id,
        email: String(x.email || ""),
        role: x.role === "owner" ? "owner" : "admin",
        status: x.status === "Suspended" ? "Suspended" : "Active",
        permissions: x.role === "owner" ? sanitizePermissionsForAdmin(null) : sanitizePermissionsForAdmin(x.permissions),
        grantedBy: String(x.grantedBy || ""),
        createdAt: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : "",
        lastLoginAt: x.lastLoginAt?.toDate ? x.lastLoginAt.toDate().toISOString() : ""
      };
    });
    const invites = invitesSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        email: String(x.email || ""),
        permissions: sanitizePermissionsForAdmin(x.permissions),
        status: x.status || "Pending",
        invitedBy: String(x.invitedBy || ""),
        createdAt: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : "",
        acceptedAt: x.acceptedAt?.toDate ? x.acceptedAt.toDate().toISOString() : ""
      };
    });
    res.json({ members, invites, ownerEmail: getConfiguredOwnerEmail() });
  } catch (err) {
    handleServerError(res, err, "Failed to load team directory.");
  }
});
apiRouter.post("/admin/team/invite", requireOwner, async (req, res) => {
  const parsed = adminInviteCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid admin email or permissions payload.", details: parsed.error.flatten() });
    return;
  }
  try {
    const targetEmail = normalizeEmail(parsed.data.email);
    const ownerEmail = getConfiguredOwnerEmail();
    if (isOwnerEmail(targetEmail, ownerEmail)) {
      res.status(400).json({ error: "The Owner email is already permanent Super Admin." });
      return;
    }
    const safePerms = sanitizePermissionsForAdmin(parsed.data.permissions);
    const inviteId = emailToInviteId(targetEmail);
    const inviteRef = adminDb.collection("adminInvites").doc(inviteId);
    const actorEmail = String(req.authUser.email || ownerEmail);
    const ip = getSafeClientIp(req);
    let promotedUid = null;
    try {
      const existingAuthUser = await adminAuth.getUserByEmail(targetEmail);
      if (existingAuthUser) {
        promotedUid = existingAuthUser.uid;
        await Promise.all([
          adminAuth.setCustomUserClaims(promotedUid, { admin: true, role: "admin" }),
          adminDb.collection("admins").doc(promotedUid).set({
            uid: promotedUid,
            email: targetEmail,
            role: "admin",
            status: "Active",
            permissions: safePerms,
            grantedBy: actorEmail,
            createdAt: FieldValue.serverTimestamp(),
            lastLoginAt: FieldValue.serverTimestamp()
          }),
          adminDb.collection("users").doc(promotedUid).set(
            {
              uid: promotedUid,
              email: targetEmail,
              role: "admin",
              updatedAt: FieldValue.serverTimestamp()
            },
            { merge: true }
          ),
          inviteRef.set({
            id: inviteId,
            email: targetEmail,
            permissions: safePerms,
            status: "Accepted",
            invitedBy: actorEmail,
            acceptedUid: promotedUid,
            createdAt: FieldValue.serverTimestamp(),
            acceptedAt: FieldValue.serverTimestamp()
          })
        ]);
      }
    } catch {
    }
    if (!promotedUid) {
      await inviteRef.set({
        id: inviteId,
        email: targetEmail,
        permissions: safePerms,
        status: "Pending",
        invitedBy: actorEmail,
        createdAt: FieldValue.serverTimestamp()
      });
    }
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: "owner",
      actorEmail,
      action: promotedUid ? "Promoted Existing User to Admin" : "Invited New Admin",
      target: targetEmail,
      newValue: JSON.stringify(safePerms),
      ip,
      detail: promotedUid ? `Instantly promoted existing account ${targetEmail} (${promotedUid}) to Admin.` : `Saved pending Google Sign-In admin invite for ${targetEmail}.`,
      severity: "warning"
    });
    res.status(201).json({
      ok: true,
      inviteId,
      promotedImmediately: Boolean(promotedUid),
      promotedUid
    });
  } catch (err) {
    handleServerError(res, err, "Failed to invite administrator.");
  }
});
apiRouter.patch("/admin/team/:uid/permissions", requireOwner, async (req, res) => {
  const parsed = adminUpdatePermissionsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid permissions payload." });
    return;
  }
  try {
    const adminRef = adminDb.collection("admins").doc(req.params.uid);
    const snap = await adminRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Administrator not found." });
      return;
    }
    const target = snap.data();
    const check = canModifyAdminTarget({
      actorRole: req.adminRole || "user",
      actorUid: req.authUser.uid,
      targetUid: req.params.uid,
      targetRole: target.role === "owner" ? "owner" : "admin",
      targetEmail: String(target.email || ""),
      ownerEmail: getConfiguredOwnerEmail()
    });
    if (!check.allowed) {
      res.status(403).json({ error: check.reason });
      return;
    }
    const oldPerms = sanitizePermissionsForAdmin(target.permissions);
    const newPerms = sanitizePermissionsForAdmin(parsed.data.permissions);
    await adminRef.update({
      permissions: newPerms,
      updatedAt: FieldValue.serverTimestamp()
    });
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: "owner",
      actorEmail: String(req.authUser.email || ""),
      action: "Updated Admin Permissions",
      target: String(target.email || req.params.uid),
      oldValue: JSON.stringify(oldPerms),
      newValue: JSON.stringify(newPerms),
      ip: getSafeClientIp(req),
      detail: `Modified permission scope for ${target.email}.`,
      severity: "warning"
    });
    res.json({ ok: true, permissions: newPerms });
  } catch (err) {
    handleServerError(res, err, "Failed to update permissions.");
  }
});
apiRouter.patch("/admin/team/:uid/status", requireOwner, async (req, res) => {
  const parsed = adminSuspendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid status payload." });
    return;
  }
  try {
    const adminRef = adminDb.collection("admins").doc(req.params.uid);
    const snap = await adminRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Administrator not found." });
      return;
    }
    const target = snap.data();
    const check = canModifyAdminTarget({
      actorRole: req.adminRole || "user",
      actorUid: req.authUser.uid,
      targetUid: req.params.uid,
      targetRole: target.role === "owner" ? "owner" : "admin",
      targetEmail: String(target.email || ""),
      ownerEmail: getConfiguredOwnerEmail()
    });
    if (!check.allowed) {
      res.status(403).json({ error: check.reason });
      return;
    }
    const nextStatus = parsed.data.status;
    const prevStatus = String(target.status || "Active");
    await adminRef.update({ status: nextStatus, updatedAt: FieldValue.serverTimestamp() });
    if (nextStatus === "Suspended") {
      await Promise.all([
        adminAuth.setCustomUserClaims(req.params.uid, { admin: false, role: "user" }).catch(() => {
        }),
        adminAuth.revokeRefreshTokens(req.params.uid).catch(() => {
        }),
        adminDb.collection("users").doc(req.params.uid).set(
          { role: "user", updatedAt: FieldValue.serverTimestamp() },
          { merge: true }
        )
      ]);
    } else {
      await Promise.all([
        adminAuth.setCustomUserClaims(req.params.uid, { admin: true, role: "admin" }).catch(() => {
        }),
        adminDb.collection("users").doc(req.params.uid).set(
          { role: "admin", updatedAt: FieldValue.serverTimestamp() },
          { merge: true }
        )
      ]);
    }
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: "owner",
      actorEmail: String(req.authUser.email || ""),
      action: nextStatus === "Suspended" ? "Suspended Admin" : "Reactivated Admin",
      target: String(target.email || req.params.uid),
      oldValue: prevStatus,
      newValue: nextStatus,
      ip: getSafeClientIp(req),
      detail: nextStatus === "Suspended" ? `Suspended admin ${target.email} and revoked active refresh tokens.` : `Restored active admin standing for ${target.email}.`,
      severity: nextStatus === "Suspended" ? "critical" : "warning"
    });
    res.json({ ok: true, status: nextStatus });
  } catch (err) {
    handleServerError(res, err, "Failed to change admin status.");
  }
});
apiRouter.delete("/admin/team/:uid", requireOwner, async (req, res) => {
  try {
    const adminRef = adminDb.collection("admins").doc(req.params.uid);
    const snap = await adminRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Administrator not found." });
      return;
    }
    const target = snap.data();
    const check = canModifyAdminTarget({
      actorRole: req.adminRole || "user",
      actorUid: req.authUser.uid,
      targetUid: req.params.uid,
      targetRole: target.role === "owner" ? "owner" : "admin",
      targetEmail: String(target.email || ""),
      ownerEmail: getConfiguredOwnerEmail()
    });
    if (!check.allowed) {
      res.status(403).json({ error: check.reason });
      return;
    }
    const email = normalizeEmail(String(target.email || ""));
    await Promise.all([
      adminAuth.setCustomUserClaims(req.params.uid, { admin: false, role: "user" }).catch(() => {
      }),
      adminAuth.revokeRefreshTokens(req.params.uid).catch(() => {
      }),
      adminRef.delete(),
      adminDb.collection("users").doc(req.params.uid).set(
        { role: "user", updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      ),
      email ? adminDb.collection("adminInvites").doc(emailToInviteId(email)).delete().catch(() => {
      }) : Promise.resolve()
    ]);
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: "owner",
      actorEmail: String(req.authUser.email || ""),
      action: "Removed Admin",
      target: email || req.params.uid,
      oldValue: "admin",
      newValue: "user",
      ip: getSafeClientIp(req),
      detail: `Removed administrator ${email || req.params.uid}, cleared claims, and revoked tokens.`,
      severity: "critical"
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to remove administrator.");
  }
});
apiRouter.delete("/admin/team/invites/:inviteId", requireOwner, async (req, res) => {
  try {
    const ref = adminDb.collection("adminInvites").doc(req.params.inviteId);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Invite not found." });
      return;
    }
    const email = String(snap.data().email || req.params.inviteId);
    await ref.delete();
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: "owner",
      actorEmail: String(req.authUser.email || ""),
      action: "Revoked Admin Invite",
      target: email,
      oldValue: "Pending",
      newValue: "Revoked",
      ip: getSafeClientIp(req),
      detail: `Deleted pending admin invite for ${email}.`,
      severity: "warning"
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to revoke invite.");
  }
});
apiRouter.get("/admin/providers", requirePermission("manageProviders"), async (_req, res) => {
  try {
    const snap = await adminDb.collection("providers").orderBy("createdAt", "desc").get();
    const providers = snap.docs.map((d) => {
      const data = d.data();
      const bal = Number(data.balance || 0);
      const threshold = Number(data.lowBalanceThreshold ?? 10);
      return {
        id: d.id,
        name: String(data.name),
        apiUrl: String(data.apiUrl),
        apiKeyMasked: String(data.apiKeyMasked || "****"),
        adapterType: "smm_v2",
        note: String(data.note || ""),
        enabled: data.enabled !== false,
        balance: bal,
        currency: String(data.currency || "USD"),
        lowBalanceThreshold: threshold,
        lowBalanceAlert: Boolean(data.lowBalanceAlert ?? bal < threshold),
        servicesCount: Number(data.servicesCount || 0),
        status: data.status || "Disconnected",
        latencyMs: Number(data.latencyMs || 0),
        lastSynced: data.lastSyncedAt?.toDate ? data.lastSyncedAt.toDate().toISOString() : "Never"
      };
    });
    res.json({ providers });
  } catch (err) {
    handleServerError(res, err, "Failed to list providers.");
  }
});
apiRouter.post("/admin/providers", requirePermission("manageProviders"), async (req, res) => {
  const parsed = providerCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid provider details.", details: parsed.error.flatten() });
    return;
  }
  try {
    const d = parsed.data;
    const normUrl = normalizeProviderUrl(d.apiUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ error: normUrl.error || "Invalid provider API URL." });
      return;
    }
    const ref = adminDb.collection("providers").doc();
    const apiKeyMasked = maskSecretKey(d.apiKey);
    const apiKeyEncrypted = encryptSecret(d.apiKey);
    await ref.set({
      id: ref.id,
      name: d.name,
      apiUrl: normUrl.url,
      apiKeyEncrypted,
      apiKeyMasked,
      adapterType: d.adapterType,
      note: d.note || "",
      enabled: d.enabled,
      balance: 0,
      currency: "USD",
      lowBalanceThreshold: d.lowBalanceThreshold ?? 10,
      lowBalanceAlert: true,
      servicesCount: 0,
      status: "Disconnected",
      latencyMs: 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Added Provider",
      target: d.name,
      newValue: normUrl.url,
      ip: getSafeClientIp(req),
      detail: `Registered ${d.adapterType} endpoint ${normUrl.url} (low balance threshold $${d.lowBalanceThreshold ?? 10})`
    });
    res.status(201).json({ id: ref.id, apiUrl: normUrl.url, apiKeyMasked });
  } catch (err) {
    handleServerError(res, err, "Failed to create provider.");
  }
});
apiRouter.patch("/admin/providers/:id", requirePermission("manageProviders"), async (req, res) => {
  const parsed = providerUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid provider update.", details: parsed.error.flatten() });
    return;
  }
  try {
    const ref = adminDb.collection("providers").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Provider not found." });
      return;
    }
    const current = snap.data();
    const d = parsed.data;
    const updates = { updatedAt: FieldValue.serverTimestamp() };
    if (d.name !== void 0) updates.name = d.name;
    if (d.apiUrl !== void 0) {
      const normUrl = normalizeProviderUrl(d.apiUrl);
      if (!normUrl.ok || !normUrl.url) {
        res.status(400).json({ error: normUrl.error || "Invalid provider API URL." });
        return;
      }
      updates.apiUrl = normUrl.url;
    }
    if (d.note !== void 0) updates.note = d.note;
    if (d.enabled !== void 0) updates.enabled = d.enabled;
    if (d.lowBalanceThreshold !== void 0) {
      updates.lowBalanceThreshold = d.lowBalanceThreshold;
      updates.lowBalanceAlert = Number(current.balance || 0) < d.lowBalanceThreshold;
    }
    if (d.apiKey !== void 0) {
      updates.apiKeyEncrypted = encryptSecret(d.apiKey);
      updates.apiKeyMasked = maskSecretKey(d.apiKey);
    }
    await ref.update(updates);
    invalidateProviderBalanceCache(req.params.id);
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Updated Provider",
      target: d.name || String(current.name),
      oldValue: `enabled=${Boolean(current.enabled)}, threshold=${Number(current.lowBalanceThreshold ?? 10)}`,
      newValue: `enabled=${Boolean(d.enabled ?? current.enabled)}, threshold=${Number(d.lowBalanceThreshold ?? current.lowBalanceThreshold ?? 10)}`,
      ip: getSafeClientIp(req),
      detail: `Modified provider configuration (${Object.keys(d).join(", ")})`
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to update provider.");
  }
});
apiRouter.delete("/admin/providers/:id", requirePermission("manageProviders"), async (req, res) => {
  try {
    const ref = adminDb.collection("providers").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Provider not found." });
      return;
    }
    const name = String(snap.data().name);
    await ref.delete();
    invalidateProviderBalanceCache(req.params.id);
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Deleted Provider",
      target: name,
      oldValue: name,
      newValue: "DELETED",
      ip: getSafeClientIp(req),
      detail: `Removed provider ${req.params.id}`,
      severity: "warning"
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to delete provider.");
  }
});
apiRouter.post("/admin/providers/:id/test", requirePermission("manageProviders"), async (req, res) => {
  try {
    const ref = adminDb.collection("providers").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Provider not found." });
      return;
    }
    try {
      const bal = await getProviderBalanceCached(req.params.id, { forceRefresh: true });
      let processedWaiting = 0;
      if (!bal.lowBalanceAlert && bal.balance > 0) {
        const procRes = await processAwaitingStockOrders(req.params.id).catch(() => null);
        processedWaiting = procRes?.dispatched || 0;
      }
      res.json({ ok: true, ...bal, processedWaiting });
    } catch (upstreamErr) {
      const msg = upstreamErr instanceof Error ? upstreamErr.message : "Upstream connection failed.";
      await ref.update({
        status: "Disconnected",
        lastError: msg.slice(0, 300),
        updatedAt: FieldValue.serverTimestamp()
      });
      res.status(502).json({
        ok: false,
        error: msg
      });
    }
  } catch (err) {
    handleServerError(res, err, "Failed to test provider connection.");
  }
});
apiRouter.post("/admin/providers/process-pending", requirePermission("manageProviders"), async (req, res) => {
  try {
    const providerId = typeof req.body?.providerId === "string" ? req.body.providerId : void 0;
    const summary = await processAwaitingStockOrders(providerId);
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Processed Awaiting Stock Orders",
      target: providerId || "All Providers",
      ip: getSafeClientIp(req),
      detail: `Checked ${summary.checked} waiting orders \xB7 Dispatched ${summary.dispatched} \xB7 Re-enabled ${summary.reEnabledServices} services.`
    });
    res.json({ ok: true, ...summary });
  } catch (err) {
    handleServerError(res, err, "Failed to process pending orders.");
  }
});
apiRouter.post("/admin/providers/:id/services/fetch", requirePermission("manageProviders"), async (req, res) => {
  try {
    const ref = adminDb.collection("providers").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Provider not found." });
      return;
    }
    const prov = snap.data();
    const upstreamServices = await executeProviderCall({
      providerId: snap.id,
      providerName: String(prov.name),
      apiUrl: String(prov.apiUrl),
      apiKeyEncrypted: String(prov.apiKeyEncrypted || ""),
      action: "services",
      run: (adapter) => adapter.getServices()
    });
    const importedSnap = await adminDb.collection("services").where("providerId", "==", snap.id).get();
    const importedByProvSvcId = /* @__PURE__ */ new Map();
    for (const d of importedSnap.docs) {
      importedByProvSvcId.set(String(d.data().providerServiceId), d);
    }
    const resultList = [];
    let batch = adminDb.batch();
    let batchOps = 0;
    for (const svc of upstreamServices.slice(0, 1e4)) {
      const docId = `${snap.id}_${svc.providerServiceId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
      const existingImported = importedByProvSvcId.get(svc.providerServiceId);
      const prevRate = existingImported ? Number(existingImported.data().providerRatePer1000) : svc.providerRatePer1000;
      const changed = existingImported ? detectPriceChange(prevRate, svc.providerRatePer1000) : false;
      const rawItem = {
        id: docId,
        providerId: snap.id,
        providerName: String(prov.name),
        providerServiceId: svc.providerServiceId,
        name: svc.name,
        category: svc.category,
        serviceType: svc.serviceType,
        description: svc.description,
        providerRatePer1000: svc.providerRatePer1000,
        previousProviderRate: prevRate,
        priceChanged: changed,
        min: svc.min,
        max: svc.max,
        refill: svc.refill,
        dripFeed: svc.dripFeed,
        cancel: svc.cancel
      };
      resultList.push(rawItem);
      if (resultList.length <= 1200) {
        batch.set(adminDb.collection("providerServices").doc(docId), {
          ...rawItem,
          fetchedAt: FieldValue.serverTimestamp()
        });
        batchOps += 1;
        if (batchOps >= 400) {
          await batch.commit();
          batch = adminDb.batch();
          batchOps = 0;
        }
      }
    }
    if (batchOps > 0) {
      await batch.commit();
    }
    await ref.update({
      status: "Connected",
      lastError: "",
      lastSyncedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    res.json({ services: resultList, total: upstreamServices.length });
  } catch (err) {
    handleServerError(res, err, "Failed to fetch upstream service catalog.");
  }
});
apiRouter.post("/provider-gateway/encrypt", requirePermission("manageProviders"), async (req, res) => {
  try {
    const rawUrl = typeof req.body?.apiUrl === "string" ? req.body.apiUrl : "";
    const rawKey = typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : "";
    const normUrl = normalizeProviderUrl(rawUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ error: normUrl.error || "Invalid provider API URL." });
      return;
    }
    if (rawKey) {
      if (rawKey.length < 4 || rawKey.length > 300) {
        res.status(400).json({ error: "API secret key must be between 4 and 300 characters." });
        return;
      }
      res.json({
        ok: true,
        apiUrl: normUrl.url,
        apiKeyEncrypted: encryptSecret(rawKey),
        apiKeyMasked: maskSecretKey(rawKey)
      });
      return;
    }
    res.json({ ok: true, apiUrl: normUrl.url });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to validate provider endpoint." });
  }
});
async function resolveStoredProviderCredentials(providerId, authToken) {
  if (!providerId) return { apiUrl: "", apiKeyEncrypted: "" };
  const snap = await adminDb.collection("providers").doc(providerId).get().catch(() => null);
  if (snap?.exists) {
    return {
      apiUrl: String(snap.data()?.apiUrl || ""),
      apiKeyEncrypted: String(snap.data()?.apiKeyEncrypted || "")
    };
  }
  if (authToken) {
    const rest = await fetchFirestoreDocViaCallerToken("providers", providerId, authToken).catch(() => null);
    if (rest && rest.ok && rest.exists && rest.doc?.fields) {
      return {
        apiUrl: String(rest.doc.fields.apiUrl?.stringValue || ""),
        apiKeyEncrypted: String(rest.doc.fields.apiKeyEncrypted?.stringValue || "")
      };
    }
  }
  return { apiUrl: "", apiKeyEncrypted: "" };
}
apiRouter.post("/provider-gateway/test", requirePermission("manageProviders"), async (req, res) => {
  const providerId = typeof req.body?.providerId === "string" ? req.body.providerId.trim() : "";
  const providerName = typeof req.body?.providerName === "string" ? req.body.providerName.trim() : "Provider";
  let apiUrl = typeof req.body?.apiUrl === "string" ? req.body.apiUrl.trim() : "";
  const rawKeyInput = typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : "";
  let apiKeyEncrypted = typeof req.body?.apiKeyEncrypted === "string" ? req.body.apiKeyEncrypted.trim() : "";
  const threshold = Math.max(0, Number(req.body?.lowBalanceThreshold ?? 10) || 0);
  let rawKey = rawKeyInput;
  try {
    if (!rawKey) {
      if ((!apiKeyEncrypted || !apiUrl) && providerId) {
        const stored = await resolveStoredProviderCredentials(providerId, req.authToken);
        if (!apiKeyEncrypted) apiKeyEncrypted = stored.apiKeyEncrypted;
        if (!apiUrl) apiUrl = stored.apiUrl;
      }
      if (!apiKeyEncrypted) {
        res.status(400).json({ ok: false, error: "Provider API key is required to test connection." });
        return;
      }
      rawKey = decryptSecret(apiKeyEncrypted);
    }
    const normUrl = normalizeProviderUrl(apiUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ ok: false, error: normUrl.error || "Invalid provider API URL." });
      return;
    }
    const result = await testBalanceWithEndpointProbe(normUrl.url, rawKey);
    const lowBalanceAlert = result.balance < threshold;
    const status = result.latencyMs > 1500 ? "Degraded" : "Connected";
    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: "balance",
        status: "success",
        latencyMs: result.latencyMs,
        secretKeys: [rawKey]
      }).catch(() => {
      });
      await adminDb.collection("providers").doc(providerId).update({
        balance: result.balance,
        currency: result.currency,
        latencyMs: result.latencyMs,
        lowBalanceAlert,
        status,
        lastError: "",
        lastSyncedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      }).catch(() => {
      });
    }
    res.json({
      ok: true,
      balance: result.balance,
      currency: result.currency,
      latencyMs: result.latencyMs,
      lowBalanceAlert,
      status,
      resolvedApiUrl: result.resolvedApiUrl,
      suggestedApiUrl: result.suggestedApiUrl
    });
  } catch (err) {
    const safeMsg = redactApiKeyFromText(
      err instanceof Error ? err.message : "Upstream connection test failed.",
      rawKey ? [rawKey] : []
    );
    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: "balance",
        status: "error",
        latencyMs: 0,
        error: safeMsg,
        secretKeys: rawKey ? [rawKey] : []
      }).catch(() => {
      });
      await adminDb.collection("providers").doc(providerId).update({
        status: "Disconnected",
        lastError: safeMsg.slice(0, 300),
        updatedAt: FieldValue.serverTimestamp()
      }).catch(() => {
      });
    }
    res.status(502).json({ ok: false, error: safeMsg });
  }
});
apiRouter.post("/provider-gateway/services", requirePermission("manageProviders"), async (req, res) => {
  const providerId = typeof req.body?.providerId === "string" ? req.body.providerId.trim() : "";
  const providerName = typeof req.body?.providerName === "string" ? req.body.providerName.trim() : "Provider";
  let apiUrl = typeof req.body?.apiUrl === "string" ? req.body.apiUrl.trim() : "";
  let apiKeyEncrypted = typeof req.body?.apiKeyEncrypted === "string" ? req.body.apiKeyEncrypted.trim() : "";
  let rawKey = "";
  const started = Date.now();
  try {
    if ((!apiKeyEncrypted || !apiUrl) && providerId) {
      const stored = await resolveStoredProviderCredentials(providerId, req.authToken);
      if (!apiKeyEncrypted) apiKeyEncrypted = stored.apiKeyEncrypted;
      if (!apiUrl) apiUrl = stored.apiUrl;
    }
    if (!apiUrl || !apiKeyEncrypted) {
      res.status(400).json({ error: "Provider URL and encrypted API key are required." });
      return;
    }
    const normUrl = normalizeProviderUrl(apiUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ error: normUrl.error || "Invalid provider API URL." });
      return;
    }
    rawKey = decryptSecret(apiKeyEncrypted);
    const adapter = new SmmV2Adapter(normUrl.url, rawKey);
    const upstreamServices = await adapter.getServices();
    const resultList = upstreamServices.slice(0, 1e4).map((svc) => ({
      id: `${providerId || "prov"}_${svc.providerServiceId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128),
      providerId,
      providerName,
      providerServiceId: svc.providerServiceId,
      name: svc.name,
      category: svc.category,
      serviceType: svc.serviceType,
      description: svc.description,
      providerRatePer1000: svc.providerRatePer1000,
      previousProviderRate: svc.providerRatePer1000,
      priceChanged: false,
      min: svc.min,
      max: svc.max,
      refill: svc.refill,
      dripFeed: svc.dripFeed,
      cancel: svc.cancel
    }));
    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: "services",
        status: "success",
        latencyMs: Date.now() - started,
        secretKeys: [rawKey]
      }).catch(() => {
      });
    }
    res.json({ ok: true, services: resultList, total: upstreamServices.length });
  } catch (err) {
    const safeMsg = redactApiKeyFromText(
      err instanceof Error ? err.message : "Failed to fetch upstream service catalog.",
      rawKey ? [rawKey] : []
    );
    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: "services",
        status: "error",
        latencyMs: Date.now() - started,
        error: safeMsg,
        secretKeys: rawKey ? [rawKey] : []
      }).catch(() => {
      });
    }
    res.status(502).json({ error: safeMsg });
  }
});
apiRouter.post("/provider-gateway/order", requirePermission("manageOrders"), async (req, res) => {
  const providerId = typeof req.body?.providerId === "string" ? req.body.providerId.trim() : "";
  const providerName = typeof req.body?.providerName === "string" ? req.body.providerName.trim() : "Provider";
  let apiUrl = typeof req.body?.apiUrl === "string" ? req.body.apiUrl.trim() : "";
  let apiKeyEncrypted = typeof req.body?.apiKeyEncrypted === "string" ? req.body.apiKeyEncrypted.trim() : "";
  const providerServiceId = typeof req.body?.providerServiceId === "string" ? req.body.providerServiceId.trim() : "";
  const link = typeof req.body?.link === "string" ? req.body.link.trim() : "";
  const quantity = Math.max(1, Math.floor(Number(req.body?.quantity) || 1));
  const serviceType = req.body?.serviceType || "Default";
  const comments = typeof req.body?.comments === "string" ? req.body.comments : void 0;
  const runs = req.body?.runs !== void 0 ? Number(req.body.runs) : void 0;
  const interval = req.body?.interval !== void 0 ? Number(req.body.interval) : void 0;
  let rawKey = "";
  const started = Date.now();
  try {
    if ((!apiKeyEncrypted || !apiUrl) && providerId) {
      const stored = await resolveStoredProviderCredentials(providerId, req.authToken);
      if (!apiKeyEncrypted) apiKeyEncrypted = stored.apiKeyEncrypted;
      if (!apiUrl) apiUrl = stored.apiUrl;
    }
    if (!apiUrl || !apiKeyEncrypted || !providerServiceId || !link) {
      res.status(400).json({ error: "Provider URL, encrypted key, service ID, and link are required." });
      return;
    }
    const normUrl = normalizeProviderUrl(apiUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ error: normUrl.error || "Invalid provider API URL." });
      return;
    }
    rawKey = decryptSecret(apiKeyEncrypted);
    const adapter = new SmmV2Adapter(normUrl.url, rawKey);
    const result = await adapter.createOrder({
      providerServiceId,
      link,
      quantity,
      serviceType,
      comments,
      runs,
      interval
    });
    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: "add",
        status: "success",
        latencyMs: result.latencyMs,
        secretKeys: [rawKey]
      }).catch(() => {
      });
    }
    res.json({ ok: true, ...result });
  } catch (err) {
    const safeMsg = redactApiKeyFromText(
      err instanceof Error ? err.message : "Failed to dispatch upstream order.",
      rawKey ? [rawKey] : []
    );
    if (providerId) {
      await logProviderApiCall({
        providerId,
        providerName,
        action: "add",
        status: "error",
        latencyMs: Date.now() - started,
        error: safeMsg,
        secretKeys: rawKey ? [rawKey] : []
      }).catch(() => {
      });
    }
    res.status(502).json({ error: safeMsg });
  }
});
apiRouter.post("/provider-gateway/status", requirePermission("manageOrders"), async (req, res) => {
  const providerId = typeof req.body?.providerId === "string" ? req.body.providerId.trim() : "";
  let apiUrl = typeof req.body?.apiUrl === "string" ? req.body.apiUrl.trim() : "";
  let apiKeyEncrypted = typeof req.body?.apiKeyEncrypted === "string" ? req.body.apiKeyEncrypted.trim() : "";
  const providerOrderIds = Array.isArray(req.body?.providerOrderIds) ? req.body.providerOrderIds.map((x) => String(x || "").trim()).filter(Boolean) : [];
  let rawKey = "";
  try {
    if ((!apiKeyEncrypted || !apiUrl) && providerId) {
      const stored = await resolveStoredProviderCredentials(providerId, req.authToken);
      if (!apiKeyEncrypted) apiKeyEncrypted = stored.apiKeyEncrypted;
      if (!apiUrl) apiUrl = stored.apiUrl;
    }
    if (!apiUrl || !apiKeyEncrypted || providerOrderIds.length === 0) {
      res.status(400).json({ error: "Provider URL, encrypted key, and order IDs are required." });
      return;
    }
    const normUrl = normalizeProviderUrl(apiUrl);
    if (!normUrl.ok || !normUrl.url) {
      res.status(400).json({ error: normUrl.error || "Invalid provider API URL." });
      return;
    }
    rawKey = decryptSecret(apiKeyEncrypted);
    const adapter = new SmmV2Adapter(normUrl.url, rawKey);
    const statuses = {};
    for (let i = 0; i < providerOrderIds.length; i += 100) {
      const chunk = providerOrderIds.slice(i, i + 100);
      const part = await adapter.getOrdersStatusBatch(chunk);
      Object.assign(statuses, part);
    }
    res.json({ ok: true, statuses });
  } catch (err) {
    const safeMsg = redactApiKeyFromText(
      err instanceof Error ? err.message : "Failed to query order status.",
      rawKey ? [rawKey] : []
    );
    res.status(502).json({ error: safeMsg });
  }
});
apiRouter.post("/admin/categories", requirePermission("manageServices"), async (req, res) => {
  const parsed = categoryUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid category payload.", details: parsed.error.flatten() });
    return;
  }
  try {
    const d = parsed.data;
    const slug = d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "category";
    const docId = d.id || `cat_${slug}_${Date.now().toString(36)}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
    const ref = adminDb.collection("categories").doc(docId);
    const prevSnap = await ref.get();
    let nextOrder = d.sortOrder;
    if (nextOrder === void 0) {
      if (prevSnap.exists) {
        nextOrder = Number(prevSnap.data().sortOrder || 1);
      } else {
        const allCats = await adminDb.collection("categories").get();
        nextOrder = allCats.size + 1;
      }
    }
    const oldName = prevSnap.exists ? String(prevSnap.data().name) : "";
    await ref.set(
      {
        id: docId,
        name: d.name,
        slug,
        icon: d.icon || "Layers",
        sortOrder: nextOrder,
        defaultMarginPercent: d.defaultMarginPercent ?? 60,
        enabled: d.enabled !== false,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    if (oldName && oldName !== d.name) {
      const svcs = await adminDb.collection("services").where("category", "==", oldName).get();
      if (!svcs.empty) {
        const batch = adminDb.batch();
        for (const sDoc of svcs.docs) {
          batch.update(sDoc.ref, { category: d.name, updatedAt: FieldValue.serverTimestamp() });
        }
        await batch.commit();
      }
    }
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: prevSnap.exists ? "Updated Category" : "Created Category",
      target: d.name,
      oldValue: oldName || "NEW",
      newValue: `${d.name} (margin ${d.defaultMarginPercent}%, enabled=${d.enabled})`,
      ip: getSafeClientIp(req),
      detail: prevSnap.exists ? `Updated category ${d.name}.` : `Created new category ${d.name}.`
    });
    res.status(prevSnap.exists ? 200 : 201).json({ ok: true, id: docId });
  } catch (err) {
    handleServerError(res, err, "Failed to save category.");
  }
});
apiRouter.post("/admin/categories/reorder", requirePermission("manageServices"), async (req, res) => {
  const parsed = categoryReorderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid category order payload." });
    return;
  }
  try {
    const batch = adminDb.batch();
    parsed.data.orderedIds.forEach((id, idx) => {
      batch.update(adminDb.collection("categories").doc(id), {
        sortOrder: idx + 1,
        updatedAt: FieldValue.serverTimestamp()
      });
    });
    await batch.commit();
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Reordered Categories",
      target: `${parsed.data.orderedIds.length} categories`,
      ip: getSafeClientIp(req),
      detail: `Updated storefront display order for ${parsed.data.orderedIds.length} categories.`
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to reorder categories.");
  }
});
apiRouter.delete("/admin/categories/:id", requirePermission("manageServices"), async (req, res) => {
  try {
    const ref = adminDb.collection("categories").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Category not found." });
      return;
    }
    const name = String(snap.data().name);
    await ref.delete();
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Deleted Category",
      target: name,
      oldValue: name,
      newValue: "DELETED",
      ip: getSafeClientIp(req),
      detail: `Deleted category ${name}.`,
      severity: "warning"
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to delete category.");
  }
});
apiRouter.post("/admin/services/manual", requirePermission("manageServices"), async (req, res) => {
  const parsed = manualServiceCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid manual service details.", details: parsed.error.flatten() });
    return;
  }
  try {
    const d = parsed.data;
    if (d.max < d.min) {
      res.status(400).json({ error: "Max quantity must be greater than or equal to Min quantity." });
      return;
    }
    const existingSnap = await adminDb.collection("services").get();
    let maxDisplayId = 7e3;
    let maxSortOrder = 0;
    for (const sDoc of existingSnap.docs) {
      maxDisplayId = Math.max(maxDisplayId, Number(sDoc.data().displayId) || 1e3);
      maxSortOrder = Math.max(maxSortOrder, Number(sDoc.data().sortOrder) || 0);
    }
    const nextDisplayId = maxDisplayId + 1;
    const docId = `manual_${nextDisplayId}_${Date.now().toString(36)}`;
    await adminDb.collection("services").doc(docId).set({
      id: docId,
      displayId: nextDisplayId,
      providerId: "manual",
      providerName: "Manual Fulfillment",
      providerServiceId: "MANUAL",
      isManual: true,
      category: d.category,
      serviceType: d.serviceType,
      name: d.name,
      description: d.description || "Custom in-house fulfilled service.",
      providerRatePer1000: 0,
      previousProviderRate: 0,
      priceChanged: false,
      lossRisk: false,
      marginPercent: 100,
      ratePer1000: d.ratePer1000,
      min: d.min,
      max: d.max,
      avgTime: d.avgTime || "1\u20136 hours",
      refill: d.refill,
      dripFeed: d.dripFeed,
      cancel: d.cancel,
      enabled: d.enabled,
      sortOrder: maxSortOrder + 1,
      updatedAt: FieldValue.serverTimestamp()
    });
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Created Custom Manual Service",
      target: `Service #${nextDisplayId}`,
      newValue: `${d.name} ($${d.ratePer1000}/1k)`,
      ip: getSafeClientIp(req),
      detail: `Created in-house manual service "${d.name}" under ${d.category}.`
    });
    res.status(201).json({ ok: true, id: docId, displayId: nextDisplayId });
  } catch (err) {
    handleServerError(res, err, "Failed to create manual service.");
  }
});
apiRouter.post("/admin/services/import", requirePermission("manageServices"), async (req, res) => {
  const parsed = importServicesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid service import payload.", details: parsed.error.flatten() });
    return;
  }
  try {
    const { providerId, items } = parsed.data;
    const provSnap = await adminDb.collection("providers").doc(providerId).get();
    if (!provSnap.exists) {
      res.status(404).json({ error: "Provider not found." });
      return;
    }
    const provName = String(provSnap.data().name);
    const existingServicesSnap = await adminDb.collection("services").get();
    let maxDisplayId = 1e3;
    let maxSortOrder = 0;
    for (const d of existingServicesSnap.docs) {
      maxDisplayId = Math.max(maxDisplayId, Number(d.data().displayId) || 1e3);
      maxSortOrder = Math.max(maxSortOrder, Number(d.data().sortOrder) || 0);
    }
    const batch = adminDb.batch();
    let importedCount = 0;
    for (const item of items) {
      const rawDocId = `${providerId}_${item.providerServiceId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
      const rawSnap = await adminDb.collection("providerServices").doc(rawDocId).get().catch(() => null);
      const rawData = rawSnap?.exists ? rawSnap.data() : null;
      const providerRate = item.providerRatePer1000 !== void 0 ? Number(item.providerRatePer1000) : rawData ? Number(rawData.providerRatePer1000) : 0;
      const sellRate = computeResellerPrice(providerRate, item.marginPercent);
      const svcDocRef = adminDb.collection("services").doc(rawDocId);
      const alreadyExists = existingServicesSnap.docs.some((d) => d.id === rawDocId);
      if (!alreadyExists) {
        maxDisplayId += 1;
        maxSortOrder += 1;
      }
      const safeMin = Math.max(1, Math.floor(item.min ?? Number(rawData?.min || 1)));
      const safeMax = Math.max(safeMin, Math.floor(item.max ?? Number(rawData?.max || safeMin)));
      batch.set(
        svcDocRef,
        {
          id: rawDocId,
          displayId: alreadyExists ? Number(existingServicesSnap.docs.find((d) => d.id === rawDocId).data().displayId) : maxDisplayId,
          providerId,
          providerName: provName,
          providerServiceId: item.providerServiceId,
          isManual: false,
          category: item.category,
          serviceType: item.serviceType || rawData?.serviceType || "Default",
          name: item.name,
          description: item.description || String(rawData?.description || ""),
          providerRatePer1000: providerRate,
          previousProviderRate: providerRate,
          priceChanged: false,
          marginPercent: item.marginPercent,
          ratePer1000: sellRate,
          min: safeMin,
          max: safeMax,
          avgTime: item.avgTime || "15 mins",
          refill: item.refill !== void 0 ? Boolean(item.refill) : Boolean(rawData?.refill),
          dripFeed: item.dripFeed !== void 0 ? Boolean(item.dripFeed) : Boolean(rawData?.dripFeed),
          cancel: item.cancel !== void 0 ? Boolean(item.cancel) : Boolean(rawData?.cancel),
          enabled: item.enabled,
          sortOrder: alreadyExists ? Number(existingServicesSnap.docs.find((d) => d.id === rawDocId).data().sortOrder || maxSortOrder) : maxSortOrder,
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
      importedCount += 1;
    }
    await batch.commit();
    const updatedProvServices = await adminDb.collection("services").where("providerId", "==", providerId).get();
    await provSnap.ref.update({
      servicesCount: updatedProvServices.size,
      updatedAt: FieldValue.serverTimestamp()
    });
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Imported Provider Services",
      target: provName,
      ip: getSafeClientIp(req),
      detail: `Imported/updated ${importedCount} services into storefront catalog.`
    });
    res.json({ ok: true, importedCount });
  } catch (err) {
    handleServerError(res, err, "Failed to import services.");
  }
});
apiRouter.post("/admin/services/sync-prices", requirePermission("manageServices"), async (req, res) => {
  try {
    const summary = await syncAllProviderCatalogsAndPrices({
      actorUid: req.authUser.uid,
      actorEmail: String(req.authUser.email || "")
    });
    res.json({ ok: true, ...summary });
  } catch (err) {
    handleServerError(res, err, "Failed to sync service prices.");
  }
});
apiRouter.patch("/admin/services/:docId", requirePermission("manageServices"), async (req, res) => {
  const parsed = serviceUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid service update.", details: parsed.error.flatten() });
    return;
  }
  try {
    const ref = adminDb.collection("services").doc(req.params.docId);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Service not found." });
      return;
    }
    const current = snap.data();
    const d = parsed.data;
    const updates = {
      ...d,
      updatedAt: FieldValue.serverTimestamp()
    };
    const isManual = Boolean(current.isManual === true || current.providerId === "manual");
    const provRate = Number(current.providerRatePer1000) || 0;
    let nextSellRate = Number(current.ratePer1000) || 0;
    if (!isManual && d.marginPercent !== void 0 && d.ratePer1000 === void 0) {
      nextSellRate = computeResellerPrice(provRate, d.marginPercent);
      updates.ratePer1000 = nextSellRate;
      updates.priceChanged = false;
    } else if (d.ratePer1000 !== void 0) {
      nextSellRate = d.ratePer1000;
      updates.priceChanged = false;
    }
    updates.lossRisk = isManual ? false : isServiceLossRisk(nextSellRate, provRate);
    if (d.enabled === true) {
      updates.autoDisabledReason = "";
    }
    if (d.backupProviderId !== void 0) {
      if (!d.backupProviderId) {
        updates.backupProviderId = "";
        updates.backupProviderName = "";
        updates.backupProviderServiceId = "";
        updates.backupProviderRatePer1000 = 0;
      } else {
        const bpSnap = await adminDb.collection("providers").doc(d.backupProviderId).get();
        updates.backupProviderName = bpSnap.exists ? String(bpSnap.data().name) : "";
        if (d.backupProviderServiceId && d.backupProviderRatePer1000 === void 0) {
          const rawBackupId = `${d.backupProviderId}_${d.backupProviderServiceId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
          const rawBackupSnap = await adminDb.collection("providerServices").doc(rawBackupId).get();
          if (rawBackupSnap.exists) {
            updates.backupProviderRatePer1000 = Number(rawBackupSnap.data().providerRatePer1000 || 0);
          }
        }
      }
    }
    await ref.update(updates);
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Updated Service",
      target: `Service #${current.displayId}`,
      oldValue: `rate=$${Number(current.ratePer1000 || 0)}, enabled=${Boolean(current.enabled)}`,
      newValue: `rate=$${nextSellRate}, enabled=${Boolean(d.enabled ?? current.enabled)}`,
      ip: getSafeClientIp(req),
      detail: `Updated fields: ${Object.keys(d).join(", ")}`
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to update service.");
  }
});
apiRouter.delete("/admin/services/:docId", requirePermission("manageServices"), async (req, res) => {
  try {
    const ref = adminDb.collection("services").doc(req.params.docId);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Service not found." });
      return;
    }
    const cur = snap.data();
    await ref.delete();
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Deleted Service",
      target: `Service #${cur.displayId} (${cur.name})`,
      oldValue: String(cur.name),
      newValue: "DELETED",
      ip: getSafeClientIp(req),
      detail: `Deleted service ${req.params.docId}.`,
      severity: "warning"
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to delete service.");
  }
});
apiRouter.post("/admin/services/bulk", requirePermission("manageServices"), async (req, res) => {
  const parsed = bulkServicesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid bulk action payload.", details: parsed.error.flatten() });
    return;
  }
  try {
    const { serviceIds, action, category, marginPercent } = parsed.data;
    const batch = adminDb.batch();
    serviceIds.forEach((docId, idx) => {
      const ref = adminDb.collection("services").doc(docId);
      if (action === "delete") {
        batch.delete(ref);
      } else if (action === "enable") {
        batch.update(ref, { enabled: true, updatedAt: FieldValue.serverTimestamp() });
      } else if (action === "disable") {
        batch.update(ref, { enabled: false, updatedAt: FieldValue.serverTimestamp() });
      } else if (action === "category" && category) {
        batch.update(ref, { category, updatedAt: FieldValue.serverTimestamp() });
      } else if (action === "reorder") {
        batch.update(ref, { sortOrder: idx + 1, updatedAt: FieldValue.serverTimestamp() });
      }
    });
    if (action === "margin" && marginPercent !== void 0) {
      for (const docId of serviceIds) {
        const ref = adminDb.collection("services").doc(docId);
        const sSnap = await ref.get();
        if (sSnap.exists) {
          const provRate = Number(sSnap.data().providerRatePer1000) || 0;
          const isManual = Boolean(sSnap.data().isManual);
          batch.update(ref, {
            marginPercent,
            ...isManual ? {} : { ratePer1000: computeResellerPrice(provRate, marginPercent) },
            priceChanged: false,
            updatedAt: FieldValue.serverTimestamp()
          });
        }
      }
    } else if (action === "applySyncedPrices") {
      for (const docId of serviceIds) {
        const ref = adminDb.collection("services").doc(docId);
        const sSnap = await ref.get();
        if (sSnap.exists && !sSnap.data().isManual) {
          const provRate = Number(sSnap.data().providerRatePer1000) || 0;
          const m = Number(sSnap.data().marginPercent) || 0;
          batch.update(ref, {
            ratePer1000: computeResellerPrice(provRate, m),
            priceChanged: false,
            updatedAt: FieldValue.serverTimestamp()
          });
        }
      }
    }
    await batch.commit();
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: `Bulk Service Action (${action})`,
      target: `${serviceIds.length} services`,
      ip: getSafeClientIp(req),
      detail: action === "margin" ? `Applied ${marginPercent}% margin to ${serviceIds.length} services.` : `Executed ${action} on ${serviceIds.length} services.`,
      severity: action === "delete" ? "warning" : "info"
    });
    res.json({ ok: true, count: serviceIds.length });
  } catch (err) {
    handleServerError(res, err, "Bulk service action failed.");
  }
});
apiRouter.post("/admin/services/seed", requirePermission("manageServices"), async (req, res) => {
  try {
    const existing = await adminDb.collection("services").limit(1).get();
    if (!existing.empty) {
      res.json({ ok: true, seeded: 0, message: "Catalog already populated." });
      return;
    }
    const batch = adminDb.batch();
    INITIAL_SERVICES.forEach((s, idx) => {
      const id = `seed_${s.id}`;
      batch.set(adminDb.collection("services").doc(id), {
        id,
        displayId: s.id,
        providerId: "seed_local",
        providerName: s.providerName,
        providerServiceId: String(s.id),
        isManual: false,
        category: s.category,
        serviceType: s.serviceType,
        name: s.name,
        description: s.description,
        providerRatePer1000: s.providerRatePer1000,
        previousProviderRate: s.providerRatePer1000,
        priceChanged: false,
        marginPercent: s.marginPercent,
        ratePer1000: s.ratePer1000,
        min: s.min,
        max: s.max,
        avgTime: s.avgTime,
        refill: s.refill,
        dripFeed: s.dripFeed,
        cancel: s.cancel,
        enabled: s.enabled,
        sortOrder: idx + 1,
        updatedAt: FieldValue.serverTimestamp()
      });
    });
    await batch.commit();
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Seeded Initial Services",
      target: "Catalog",
      ip: getSafeClientIp(req),
      detail: `Populated ${INITIAL_SERVICES.length} starter services.`
    });
    res.json({ ok: true, seeded: INITIAL_SERVICES.length });
  } catch (err) {
    handleServerError(res, err, "Failed to seed services.");
  }
});
apiRouter.post("/admin/orders/sync", requirePermission("manageOrders"), async (req, res) => {
  try {
    const summary = await syncOrdersWithProviders();
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Synced Orders",
      target: `${summary.checked} active orders`,
      ip: getSafeClientIp(req),
      detail: `Updated ${summary.updated} orders, processed ${summary.refunded} auto-refunds.`
    });
    res.json({ ok: true, ...summary });
  } catch (err) {
    handleServerError(res, err, "Failed to sync orders.");
  }
});
apiRouter.patch("/admin/orders/:docId/status", requirePermission("manageOrders"), async (req, res) => {
  const parsed = adminOrderStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid order status payload." });
    return;
  }
  try {
    const orderRef = adminDb.collection("orders").doc(req.params.docId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const o = snap.data();
    const oldStatus = String(o.status);
    const { status, remains } = parsed.data;
    if (status === "Canceled" || status === "Partial" || status === "Failed") {
      await refundOrderInTx({
        orderDocId: orderRef.id,
        targetStatus: status,
        remains,
        reason: `Admin set status to ${status}`,
        actorEmail: String(req.authUser.email || "")
      });
    } else {
      await orderRef.update({
        status,
        remains: status === "Completed" ? 0 : remains ?? o.remains,
        updatedAt: FieldValue.serverTimestamp()
      });
    }
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Updated Order Status",
      target: `Order #${o.orderNumber}`,
      oldValue: oldStatus,
      newValue: status,
      ip: getSafeClientIp(req),
      detail: `Status changed from ${oldStatus} to ${status}.`
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to update order status.");
  }
});
apiRouter.post("/admin/orders/:docId/resend", requirePermission("manageOrders"), async (req, res) => {
  try {
    const orderRef = adminDb.collection("orders").doc(req.params.docId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const o = snap.data();
    if (Number(o.refundedAmount || 0) > 0) {
      await adjustUserBalanceInTx({
        userId: String(o.userId),
        delta: -Number(o.refundedAmount),
        type: "Order",
        description: `Retry Order #${o.orderNumber}`,
        reason: "Admin retried failed/queued order",
        actorEmail: String(req.authUser.email || ""),
        method: "Wallet",
        referenceId: String(o.orderNumber)
      });
    }
    await orderRef.update({
      status: "Pending",
      providerDispatched: false,
      dispatchLock: false,
      refunded: false,
      refundedAmount: 0,
      errorMessage: "",
      needsReviewReason: "",
      updatedAt: FieldValue.serverTimestamp()
    });
    const result = await dispatchOrderWithEngine(req.params.docId, {
      allowBackgroundRetries: false,
      maxAttempts: 2
    });
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Retried Order Dispatch",
      target: `Order #${o.orderNumber}`,
      oldValue: String(o.status),
      newValue: result.status,
      ip: getSafeClientIp(req),
      detail: `Result status: ${result.status} (provider order: ${result.providerOrderId}).`
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    handleServerError(res, err, "Failed to retry order.");
  }
});
apiRouter.post("/admin/orders/:docId/switch-provider", requirePermission("manageOrders"), async (req, res) => {
  const parsed = adminSwitchProviderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid provider switch payload.", details: parsed.error.flatten() });
    return;
  }
  try {
    const result = await adminSwitchProviderAndRetry({
      orderDocId: req.params.docId,
      targetProviderId: parsed.data.providerId,
      targetProviderServiceId: parsed.data.providerServiceId,
      adminEmail: String(req.authUser.email || ""),
      adminUid: req.authUser.uid
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    handleServerError(res, err, "Failed to switch provider.");
  }
});
apiRouter.get("/admin/provider-logs", requirePermission("manageProviders"), async (_req, res) => {
  try {
    const snap = await adminDb.collection("providerApiLogs").orderBy("createdAt", "desc").limit(150).get();
    const logs = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        providerId: String(x.providerId || ""),
        providerName: String(x.providerName || ""),
        action: String(x.action || ""),
        status: x.status || "success",
        latencyMs: Number(x.latencyMs || 0),
        orderNumber: x.orderNumber !== void 0 ? Number(x.orderNumber) : void 0,
        error: x.error ? String(x.error) : "",
        createdAt: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : ""
      };
    });
    res.json({ logs });
  } catch (err) {
    handleServerError(res, err, "Failed to load provider API logs.");
  }
});
apiRouter.post("/admin/orders/:docId/refund", requirePermission("manageOrders"), async (req, res) => {
  try {
    const remains = typeof req.body?.remains === "number" ? req.body.remains : void 0;
    const status = remains && remains > 0 ? "Partial" : "Canceled";
    const orderSnap = await adminDb.collection("orders").doc(req.params.docId).get();
    if (!orderSnap.exists) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const oldStatus = String(orderSnap.data().status);
    const resRefund = await refundOrderInTx({
      orderDocId: req.params.docId,
      targetStatus: status,
      remains,
      reason: String(req.body?.reason || "Manual admin refund"),
      actorEmail: String(req.authUser.email || "")
    });
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Refunded Order",
      target: `Order #${orderSnap.data().orderNumber}`,
      oldValue: oldStatus,
      newValue: `${status} (refund $${resRefund.refunded.toFixed(2)})`,
      ip: getSafeClientIp(req),
      detail: `Refunded $${resRefund.refunded.toFixed(2)} (${status}).`,
      severity: "warning"
    });
    res.json({ ok: true, ...resRefund });
  } catch (err) {
    handleServerError(res, err, "Failed to refund order.");
  }
});
apiRouter.post("/admin/users/:uid/balance", requirePermission("manageUsers"), async (req, res) => {
  const parsed = userBalanceAdjustSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid balance adjustment.", details: parsed.error.flatten() });
    return;
  }
  try {
    const { delta, reason } = parsed.data;
    const txRes = await adjustUserBalanceInTx({
      userId: req.params.uid,
      delta,
      type: "Adjustment",
      description: `Admin wallet adjustment: ${reason}`,
      reason,
      actorEmail: String(req.authUser.email || ""),
      method: "Admin Adjustment"
    });
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Adjusted User Balance",
      target: req.params.uid,
      oldValue: `$${txRes.balanceBefore.toFixed(2)}`,
      newValue: `$${txRes.balanceAfter.toFixed(2)}`,
      ip: getSafeClientIp(req),
      detail: `${delta >= 0 ? "+" : ""}$${delta.toFixed(2)} (${reason})`,
      severity: delta < 0 ? "warning" : "info"
    });
    res.json({ ok: true, ...txRes });
  } catch (err) {
    handleServerError(res, err, "Failed to adjust balance.");
  }
});
apiRouter.patch("/admin/users/:uid/standing", requirePermission("manageUsers"), async (req, res) => {
  const parsed = userStandingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid user status." });
    return;
  }
  try {
    const ref = adminDb.collection("users").doc(req.params.uid);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const target = snap.data();
    if (target.role === "owner" || isOwnerEmail(String(target.email || ""), getConfiguredOwnerEmail())) {
      res.status(403).json({ error: "The Owner account is permanent and cannot be banned or suspended." });
      return;
    }
    const oldStatus = String(target.status || "Active");
    await ref.update({
      status: parsed.data.status,
      updatedAt: FieldValue.serverTimestamp()
    });
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: parsed.data.status === "Suspended" ? "Banned User" : "Unbanned / Reset User Ban",
      target: String(target.email || req.params.uid),
      oldValue: oldStatus,
      newValue: parsed.data.status,
      ip: getSafeClientIp(req),
      detail: `Standing updated from ${oldStatus} to ${parsed.data.status}.`,
      severity: parsed.data.status === "Suspended" ? "critical" : "info"
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to update user standing.");
  }
});
apiRouter.patch("/admin/users/:uid/custom-rates", requirePermission("manageUsers"), async (req, res) => {
  const parsed = userCustomRatesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid custom rates map." });
    return;
  }
  try {
    const ref = adminDb.collection("users").doc(req.params.uid);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const target = snap.data();
    await ref.update({
      customRates: parsed.data.customRates,
      updatedAt: FieldValue.serverTimestamp()
    });
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Updated Custom User Rates",
      target: String(target.email || req.params.uid),
      oldValue: `${Object.keys(target.customRates || {}).length} rates`,
      newValue: `${Object.keys(parsed.data.customRates).length} rates`,
      ip: getSafeClientIp(req),
      detail: `Configured ${Object.keys(parsed.data.customRates).length} custom service rates.`
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to save custom rates.");
  }
});
apiRouter.post("/admin/payments/:proofId/review", requirePermission("managePayments"), async (req, res) => {
  const parsed = paymentReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid review decision." });
    return;
  }
  try {
    const result = await approveOrRejectPaymentProof({
      proofId: req.params.proofId,
      decision: parsed.data.decision,
      adminEmail: String(req.authUser.email || ""),
      adminUid: req.authUser.uid
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    handleServerError(res, err, "Failed to review payment proof.");
  }
});
apiRouter.put("/admin/settings", requirePermission("manageSettings"), async (req, res) => {
  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid settings payload.", details: parsed.error.flatten() });
    return;
  }
  try {
    const data = parsed.data;
    if (data.adminSessionDuration !== void 0 && req.adminRole !== "owner") {
      res.status(403).json({ error: "Only the Owner can change admin session expiry duration." });
      return;
    }
    const ref = adminDb.collection("settings").doc("site");
    const prevSnap = await ref.get();
    const prev = prevSnap.data() || {};
    await ref.set(
      {
        ...data,
        updatedBy: String(req.authUser.email || ""),
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail: String(req.authUser.email || ""),
      action: "Updated Site Settings",
      target: "settings/site",
      oldValue: `theme=${prev.defaultTheme || ""}, maintenance=${Boolean(prev.maintenanceMode)}`,
      newValue: `theme=${data.defaultTheme || prev.defaultTheme || ""}, maintenance=${Boolean(data.maintenanceMode ?? prev.maintenanceMode)}`,
      ip: getSafeClientIp(req),
      detail: `Updated ${Object.keys(data).join(", ")}.`,
      severity: data.maintenanceMode === true ? "warning" : "info"
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to save settings.");
  }
});
apiRouter.put("/admin/cms", requirePermission("manageSettings"), async (req, res) => {
  const parsed = cmsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid CMS payload.", details: parsed.error.flatten() });
    return;
  }
  try {
    const cmsRef = adminDb.collection("settings").doc("cms");
    const prevSnap = await cmsRef.get();
    const actorEmail = String(req.authUser.email || "");
    if (prevSnap.exists) {
      const revRef = adminDb.collection("cmsRevisions").doc();
      const prevData = prevSnap.data();
      await revRef.set({
        id: revRef.id,
        summary: parsed.data.summary || `Before update by ${actorEmail}`,
        actorEmail,
        snapshot: prevData,
        createdAt: FieldValue.serverTimestamp()
      });
    }
    await cmsRef.set(
      {
        ...parsed.data.cms,
        updatedBy: actorEmail,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    await adminDb.collection("settings").doc("site").set(
      {
        announcement: parsed.data.cms.announcementEnabled ? parsed.data.cms.announcementText : "",
        updatedBy: actorEmail,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail,
      action: "Updated Landing CMS",
      target: "settings/cms",
      oldValue: String(prevSnap.data()?.heroHeadline || ""),
      newValue: parsed.data.cms.heroHeadline,
      ip: getSafeClientIp(req),
      detail: parsed.data.summary || "Published landing page CMS changes (revision snapshot saved)."
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to save landing CMS.");
  }
});
apiRouter.post("/admin/cms/revert/:revId", requirePermission("manageSettings"), async (req, res) => {
  try {
    const revRef = adminDb.collection("cmsRevisions").doc(req.params.revId);
    const revSnap = await revRef.get();
    if (!revSnap.exists) {
      res.status(404).json({ error: "Revision snapshot not found." });
      return;
    }
    const revData = revSnap.data();
    const snapshot = revData.snapshot;
    const actorEmail = String(req.authUser.email || "");
    const cmsRef = adminDb.collection("settings").doc("cms");
    const currentSnap = await cmsRef.get();
    if (currentSnap.exists) {
      const undoRef = adminDb.collection("cmsRevisions").doc();
      await undoRef.set({
        id: undoRef.id,
        summary: `Auto-backup before reverting to "${revData.summary}"`,
        actorEmail,
        snapshot: currentSnap.data(),
        createdAt: FieldValue.serverTimestamp()
      });
    }
    await cmsRef.set({
      ...snapshot,
      updatedBy: actorEmail,
      updatedAt: FieldValue.serverTimestamp()
    });
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail,
      action: "Reverted Landing CMS",
      target: req.params.revId,
      ip: getSafeClientIp(req),
      detail: `Restored CMS snapshot: ${revData.summary || req.params.revId}`,
      severity: "warning"
    });
    res.json({ ok: true, snapshot });
  } catch (err) {
    handleServerError(res, err, "Failed to revert CMS version.");
  }
});
apiRouter.put("/admin/legal", requirePermission("manageSettings"), async (req, res) => {
  const parsed = legalPagesUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid legal pages payload.", details: parsed.error.flatten() });
    return;
  }
  try {
    const actorEmail = String(req.authUser.email || "");
    await adminDb.collection("settings").doc("legal").set(
      {
        ...parsed.data,
        updatedBy: actorEmail,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail,
      action: "Updated Legal Pages",
      target: "settings/legal",
      ip: getSafeClientIp(req),
      detail: "Updated Terms of Service, Privacy Policy, and Refund Policy."
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to save legal pages.");
  }
});
apiRouter.put("/admin/emails", requirePermission("manageSettings"), async (req, res) => {
  const parsed = emailTemplatesUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid email templates payload.", details: parsed.error.flatten() });
    return;
  }
  try {
    const actorEmail = String(req.authUser.email || "");
    await adminDb.collection("settings").doc("emails").set(
      {
        ...parsed.data,
        updatedBy: actorEmail,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: req.adminRole,
      actorEmail,
      action: "Updated Email Templates",
      target: "settings/emails",
      ip: getSafeClientIp(req),
      detail: "Updated automated email templates."
    });
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Failed to save email templates.");
  }
});
apiRouter.get("/admin/audit-logs", requireAdmin, async (req, res) => {
  try {
    const q = req.adminRole === "owner" ? adminDb.collection("auditLogs").orderBy("createdAt", "desc").limit(150) : adminDb.collection("auditLogs").where("actorUid", "==", req.authUser.uid).orderBy("createdAt", "desc").limit(100);
    const snap = await q.get();
    const logs = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        actorUid: String(x.actorUid || ""),
        actorRole: x.actorRole || "admin",
        actor: String(x.actorEmail || "system"),
        action: String(x.action || ""),
        target: String(x.target || ""),
        oldValue: String(x.oldValue || ""),
        newValue: String(x.newValue || ""),
        ip: String(x.ip || ""),
        detail: String(x.detail || ""),
        severity: x.severity || "info",
        timestamp: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : ""
      };
    });
    res.json({ logs });
  } catch (err) {
    handleServerError(res, err, "Failed to load audit logs.");
  }
});
apiRouter.get("/admin/security-alerts", requireOwner, async (_req, res) => {
  try {
    const snap = await adminDb.collection("securityAlerts").orderBy("createdAt", "desc").limit(50).get();
    const alerts = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        type: x.type || "unknown_admin_login",
        emailAttempted: String(x.emailAttempted || ""),
        ip: String(x.ip || ""),
        userAgent: String(x.userAgent || ""),
        count: Number(x.count || 1),
        lockedUntilMs: Number(x.lockedUntilMs || 0),
        createdAt: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : ""
      };
    });
    res.json({ alerts });
  } catch (err) {
    handleServerError(res, err, "Failed to load security alerts.");
  }
});
apiRouter.post("/admin/security-alerts/clear", requireOwner, async (req, res) => {
  try {
    const snap = await adminDb.collection("securityAlerts").limit(100).get();
    const batch = adminDb.batch();
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
    await appendAuditLog({
      actorUid: req.authUser.uid,
      actorRole: "owner",
      actorEmail: String(req.authUser.email || ""),
      action: "Cleared Security Alerts",
      target: "securityAlerts",
      ip: getSafeClientIp(req),
      detail: `Dismissed ${snap.size} login security alert(s).`
    });
    res.json({ ok: true, cleared: snap.size });
  } catch (err) {
    handleServerError(res, err, "Failed to clear security alerts.");
  }
});

// server/routes/publicApiV2.ts
import { Router as Router2 } from "express";
import rateLimit2 from "express-rate-limit";
var publicApiV2Router = Router2();
var apiV2Limiter = rateLimit2({
  windowMs: 60 * 1e3,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Rate limit exceeded (60 requests/min). Please slow down." }
});
publicApiV2Router.use(apiV2Limiter);
publicApiV2Router.post("/", async (req, res) => {
  const parsed = publicApiV2Schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid API v2 request parameters.", details: parsed.error.flatten() });
    return;
  }
  const input = parsed.data;
  try {
    const keyHash = sha256Hex(input.key);
    const keyDoc = await adminDb.collection("apiKeys").doc(keyHash).get();
    if (!keyDoc.exists) {
      res.status(401).json({ error: "Invalid API key." });
      return;
    }
    const uid = String(keyDoc.data().uid);
    const userSnap = await adminDb.collection("users").doc(uid).get();
    if (!userSnap.exists) {
      res.status(401).json({ error: "Account not found for API key." });
      return;
    }
    const user = userSnap.data();
    if (user.status === "Suspended") {
      res.status(403).json({ error: "Account is suspended." });
      return;
    }
    const settingsSnap = await adminDb.collection("settings").doc("site").get();
    const currency = String(settingsSnap.data()?.currency || "USD");
    if (input.action === "balance") {
      res.json({
        balance: Number(user.balance || 0).toFixed(4),
        currency
      });
      return;
    }
    if (input.action === "services") {
      const svcSnap = await adminDb.collection("services").where("enabled", "==", true).get();
      const customRates = user.customRates || {};
      const list = svcSnap.docs.map((d) => d.data()).sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0)).map((s) => ({
        service: Number(s.displayId),
        name: String(s.name),
        type: String(s.serviceType || "Default"),
        category: String(s.category),
        rate: resolveEffectiveRate(Number(s.ratePer1000), Number(s.displayId), customRates).toFixed(4),
        min: String(s.min),
        max: String(s.max),
        refill: Boolean(s.refill),
        dripfeed: Boolean(s.dripFeed),
        cancel: Boolean(s.cancel)
      }));
      res.json(list);
      return;
    }
    if (input.action === "add") {
      if (!input.service || !input.link) {
        res.status(400).json({ error: "Missing required fields: service and link." });
        return;
      }
      const qty = input.quantity !== void 0 ? Number(input.quantity) : 1;
      const result = await placeOrderServer({
        userId: uid,
        serviceIdOrDisplayId: input.service,
        link: input.link,
        quantity: Number.isFinite(qty) ? Math.floor(qty) : 1,
        comments: input.comments,
        runs: input.runs !== void 0 ? Number(input.runs) : void 0,
        interval: input.interval !== void 0 ? Number(input.interval) : void 0
      });
      if (result.status === "Failed") {
        res.status(502).json({ error: result.errorMessage || "Order rejected; wallet refunded." });
        return;
      }
      res.json({ order: result.orderNumber });
      return;
    }
    if (input.action === "status") {
      if (input.orders) {
        const ids = input.orders.split(",").map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n > 0).slice(0, 50);
        const out = {};
        for (const num of ids) {
          const snap2 = await adminDb.collection("orders").where("userId", "==", uid).where("orderNumber", "==", num).limit(1).get();
          if (snap2.empty) {
            out[String(num)] = { error: "Incorrect order ID" };
          } else {
            const o2 = snap2.docs[0].data();
            out[String(num)] = {
              charge: Number(o2.charge || 0).toFixed(4),
              start_count: String(o2.startCount || 0),
              status: String(o2.status),
              remains: String(o2.remains || 0),
              currency
            };
          }
        }
        res.json(out);
        return;
      }
      const orderNum = Number(input.order);
      if (!Number.isInteger(orderNum) || orderNum <= 0) {
        res.status(400).json({ error: "Invalid order ID." });
        return;
      }
      const snap = await adminDb.collection("orders").where("userId", "==", uid).where("orderNumber", "==", orderNum).limit(1).get();
      if (snap.empty) {
        res.status(404).json({ error: "Order not found." });
        return;
      }
      const o = snap.docs[0].data();
      res.json({
        charge: Number(o.charge || 0).toFixed(4),
        start_count: String(o.startCount || 0),
        status: String(o.status),
        remains: String(o.remains || 0),
        currency
      });
      return;
    }
    if (input.action === "refill") {
      const orderNum = Number(input.order);
      const snap = await adminDb.collection("orders").where("userId", "==", uid).where("orderNumber", "==", orderNum).limit(1).get();
      if (snap.empty) {
        res.status(404).json({ error: "Order not found." });
        return;
      }
      const orderDoc = snap.docs[0];
      const o = orderDoc.data();
      if (!o.refillSupported || o.status !== "Completed") {
        res.status(400).json({ error: "Order is not eligible for refill." });
        return;
      }
      const targetProvId = String(o.activeProviderId || o.providerId || "");
      const provSnap = await adminDb.collection("providers").doc(targetProvId).get();
      if (!provSnap.exists || !provSnap.data()?.apiKeyEncrypted) {
        res.status(400).json({ error: "Fulfillment node unavailable." });
        return;
      }
      const refillRes = await executeProviderCall({
        providerId: targetProvId,
        providerName: String(provSnap.data().name),
        apiUrl: String(provSnap.data().apiUrl),
        apiKeyEncrypted: String(provSnap.data().apiKeyEncrypted),
        action: "refill",
        orderNumber: Number(o.orderNumber),
        run: (adapter) => adapter.refillOrder(String(o.providerOrderId))
      });
      await orderDoc.ref.update({
        status: "Processing",
        refillStatus: refillRes.refill === false ? "Rejected" : "Requested",
        refillId: typeof refillRes.refill === "string" ? refillRes.refill : "",
        updatedAt: FieldValue.serverTimestamp()
      });
      res.json({ refill: refillRes.refill });
      return;
    }
    if (input.action === "cancel") {
      const orderNum = Number(input.order);
      const snap = await adminDb.collection("orders").where("userId", "==", uid).where("orderNumber", "==", orderNum).limit(1).get();
      if (snap.empty) {
        res.status(404).json({ error: "Order not found." });
        return;
      }
      const orderDoc = snap.docs[0];
      const o = orderDoc.data();
      if (!o.cancelSupported || !["Pending", "Pending - Awaiting Stock", "Processing", "In Progress"].includes(String(o.status))) {
        res.status(400).json({ error: "Order cannot be canceled." });
        return;
      }
      const targetProvId = String(o.activeProviderId || o.providerId || "");
      if (targetProvId && o.providerDispatched) {
        const provSnap = await adminDb.collection("providers").doc(targetProvId).get();
        if (provSnap.exists && provSnap.data()?.apiKeyEncrypted) {
          await executeProviderCall({
            providerId: targetProvId,
            providerName: String(provSnap.data().name),
            apiUrl: String(provSnap.data().apiUrl),
            apiKeyEncrypted: String(provSnap.data().apiKeyEncrypted),
            action: "cancel",
            orderNumber: Number(o.orderNumber),
            run: (adapter) => adapter.cancelOrder(String(o.providerOrderId))
          }).catch(() => {
          });
        }
      }
      await refundOrderInTx({
        orderDocId: orderDoc.id,
        targetStatus: "Canceled",
        reason: "Canceled via Public API v2",
        actorEmail: String(user.email || "")
      });
      res.json({ cancel: 1 });
    }
  } catch (err) {
    if (isIamPermissionError(err)) {
      res.status(503).json({
        error: "Server Firebase Admin SDK credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON on the server."
      });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : "API v2 internal error" });
  }
});

// server/routing.ts
function shouldServeSpaFallback(reqPath) {
  const cleanPath = String(reqPath || "/").split("?")[0].toLowerCase();
  if (cleanPath.startsWith("/api/") || cleanPath === "/api") return false;
  if (cleanPath.startsWith("/assets/")) return false;
  const staticExtensions = [
    ".js",
    ".mjs",
    ".cjs",
    ".css",
    ".map",
    ".json",
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".svg",
    ".ico",
    ".woff",
    ".woff2",
    ".ttf",
    ".eot"
  ];
  return !staticExtensions.some((ext) => cleanPath.endsWith(ext));
}

// server.ts
var __dirname2 = path3.dirname(fileURLToPath3(import.meta.url));
var isDevServer = process.env.VITE_DEV_SERVER === "true";
function resolveProjectRoot() {
  const candidates = [__dirname2, process.cwd()];
  for (const dir of candidates) {
    if (fs3.existsSync(path3.join(dir, "package.json")) || fs3.existsSync(path3.join(dir, "dist", "index.html"))) {
      return dir;
    }
  }
  return __dirname2;
}
var projectRoot = resolveProjectRoot();
async function ensureProductionDist(distDir) {
  const indexHtml = path3.join(distDir, "index.html");
  if (fs3.existsSync(indexHtml)) {
    return true;
  }
  console.log("[server] dist/index.html missing \u2014 building frontend bundle automatically...");
  try {
    const { build } = await import("vite");
    await build({
      root: projectRoot,
      logLevel: "info"
    });
    return fs3.existsSync(indexHtml);
  } catch (err) {
    console.error(
      "[server] Automatic frontend build failed:",
      err instanceof Error ? err.message : err
    );
    return false;
  }
}
async function startServer() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app2.use(express.json({ limit: "1mb" }));
  app2.use(express.urlencoded({ extended: true, limit: "1mb" }));
  app2.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      mode: isDevServer ? "development" : "production",
      node: process.version,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app2.get("/healthz", (_req, res) => {
    res.status(200).send("ok");
  });
  app2.use("/api/v2", publicApiV2Router);
  app2.use("/api", apiRouter);
  if (isDevServer) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      root: projectRoot,
      server: {
        middlewareMode: true,
        hmr: false
      },
      appType: "spa"
    });
    app2.use(vite.middlewares);
  } else {
    const distDir = path3.resolve(projectRoot, "dist");
    const hasDist = await ensureProductionDist(distDir);
    if (!hasDist) {
      console.warn('[server] Serving without dist/index.html; run "npm run build" to generate static assets.');
    }
    app2.use(
      express.static(distDir, {
        index: false,
        maxAge: "7d",
        setHeaders(res, filePath) {
          if (filePath.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          }
        }
      })
    );
    app2.get("*", (req, res) => {
      if (!shouldServeSpaFallback(req.path)) {
        res.status(404).type("text/plain").send("Asset not found");
        return;
      }
      const indexHtml = path3.join(distDir, "index.html");
      if (fs3.existsSync(indexHtml)) {
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        res.sendFile(indexHtml);
      } else {
        res.status(503).type("text/html").send(
          '<!doctype html><html><body style="font-family:system-ui;padding:2rem;background:#f8fafc;color:#0f172a"><h1>App Build Required</h1><p>Static frontend build is missing. Please run <code>npm run build</code> and restart Node.js.</p></body></html>'
        );
      }
    });
  }
  const rawPort = process.env.PORT;
  const isSocketPath = Boolean(rawPort && Number.isNaN(Number(rawPort)));
  if (isSocketPath && rawPort) {
    app2.listen(rawPort, () => {
      console.log(`[server] SocialPulse listening on socket ${rawPort}`);
    });
  } else {
    const port = Number(rawPort || 3e3);
    app2.listen(port, "0.0.0.0", () => {
      console.log(
        `[server] SocialPulse running (${isDevServer ? "vite-dev" : "production"}) on http://0.0.0.0:${port}`
      );
    });
  }
  const SYNC_INTERVAL_MS = 2 * 60 * 1e3;
  setInterval(() => {
    syncOrdersWithProviders().catch((err) => {
      if (!isIamPermissionError(err)) {
        console.warn("[scheduler] Order sync cycle error:", err instanceof Error ? err.message : err);
      }
    });
  }, SYNC_INTERVAL_MS);
  const DAILY_CATALOG_SYNC_MS = 24 * 60 * 60 * 1e3;
  setInterval(() => {
    syncAllProviderCatalogsAndPrices().catch((err) => {
      if (!isIamPermissionError(err)) {
        console.warn("[scheduler] Daily catalog safety sync error:", err instanceof Error ? err.message : err);
      }
    });
  }, DAILY_CATALOG_SYNC_MS);
}
startServer().catch((err) => {
  console.error("[server] Fatal startup error:", err);
  process.exit(1);
});
