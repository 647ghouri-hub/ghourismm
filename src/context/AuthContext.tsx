import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase';
import type { AdminPermissions, AdminRole } from '../types/smm';
import {
  createDefaultAdminPermissions,
  createFullOwnerPermissions,
  DEFAULT_OWNER_EMAIL,
  normalizeEmail,
  resolveClientRole,
  sanitizePermissionsForAdmin,
  type RoleSource,
} from '../utils/rbac';

export type FirestoreConnectionStatus = 'checking' | 'OK' | 'ERROR';

export interface AuthContextValue {
  loading: boolean;
  user: User | null;
  isAuthenticated: boolean;
  uid: string;
  email: string;
  emailLower: string;
  emailVerified: boolean;
  providerId: string;
  displayName: string;
  photoURL: string;
  role: AdminRole;
  roleSource: RoleSource;
  isOwner: boolean;
  isAdmin: boolean;
  permissions: AdminPermissions;
  firestoreStatus: FirestoreConnectionStatus;
  firestoreError: string | null;
  userDocSyncError: string | null;
  lastAuthAtMs: number;
  refreshRoleAndConnection: () => Promise<void>;
  signInWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signInWithEmail: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  updatePasswordAction: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function extractProviderId(user: User | null): string {
  if (!user) return 'none';
  if (user.providerData && user.providerData.length > 0) {
    return user.providerData.map((p) => p.providerId).filter(Boolean).join(', ') || 'firebase';
  }
  return 'firebase';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AdminRole>('user');
  const [roleSource, setRoleSource] = useState<RoleSource>('logged out');
  const [permissions, setPermissions] = useState<AdminPermissions>(() =>
    sanitizePermissionsForAdmin(null)
  );
  const [firestoreStatus, setFirestoreStatus] = useState<FirestoreConnectionStatus>('checking');
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [userDocSyncError, setUserDocSyncError] = useState<string | null>(null);
  const [lastAuthAtMs, setLastAuthAtMs] = useState<number>(0);

  const runLiveFirestoreCheck = useCallback(async (): Promise<{ ok: boolean; error: string | null }> => {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      setFirestoreStatus('OK');
      setFirestoreError(null);
      return { ok: true, error: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFirestoreStatus('ERROR');
      setFirestoreError(msg);
      return { ok: false, error: msg };
    }
  }, []);

  const syncRoleAndUserDocument = useCallback(
    async (firebaseUser: User | null) => {
      void runLiveFirestoreCheck();

      if (!firebaseUser) {
        setUser(null);
        setRole('user');
        setRoleSource('logged out');
        setPermissions(sanitizePermissionsForAdmin(null));
        setUserDocSyncError(null);
        setLastAuthAtMs(0);
        setLoading(false);
        return;
      }

      setUser(firebaseUser);
      const emailLower = normalizeEmail(firebaseUser.email);

      let adminDocExists = false;
      let adminStatus: string | null = null;
      let adminDocPerms: Partial<Record<string, unknown>> | null = null;

      if (emailLower && emailLower !== DEFAULT_OWNER_EMAIL) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', emailLower));
          if (adminSnap.exists()) {
            adminDocExists = true;
            const d = adminSnap.data();
            adminStatus = d?.status ? String(d.status) : 'Active';
            adminDocPerms = (d?.permissions as Partial<Record<string, unknown>>) || null;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.warn('[AuthContext] admins lookup warning:', msg);
          setFirestoreStatus('ERROR');
          setFirestoreError(msg);
        }
      }

      const resolved = resolveClientRole({
        email: emailLower,
        adminDocExists,
        adminStatus,
        ownerEmail: DEFAULT_OWNER_EMAIL,
      });

      let resolvedPerms: AdminPermissions;
      if (resolved.role === 'owner') {
        resolvedPerms = createFullOwnerPermissions();
      } else if (resolved.role === 'admin') {
        resolvedPerms = adminDocPerms
          ? sanitizePermissionsForAdmin(adminDocPerms)
          : createDefaultAdminPermissions();
      } else {
        resolvedPerms = sanitizePermissionsForAdmin(null);
      }

      setRole(resolved.role);
      setRoleSource(resolved.source);
      setPermissions(resolvedPerms);

      const tokenRes = await firebaseUser.getIdTokenResult().catch(() => null);
      const authTimeMs = tokenRes?.authTime ? Date.parse(tokenRes.authTime) : Date.now();
      setLastAuthAtMs(Number.isFinite(authTimeMs) ? authTimeMs : Date.now());

      // STEP 2: Create or update users/{uid} cleanly on every login
      // Normal users never write role or balance on update.
      try {
        const userRef = doc(db, 'users', firebaseUser.uid);
        const existingSnap = await getDoc(userRef);
        const cleanDisplayName = (
          firebaseUser.displayName ||
          emailLower.split('@')[0] ||
          'Member'
        )
          .trim()
          .slice(0, 120);
        const cleanPhotoUrl = (firebaseUser.photoURL || '').slice(0, 500);

        if (!existingSnap.exists()) {
          await setDoc(userRef, {
            uid: firebaseUser.uid,
            email: emailLower || firebaseUser.email || '',
            displayName: cleanDisplayName,
            name: cleanDisplayName,
            photoURL: cleanPhotoUrl,
            role: resolved.role,
            tier: resolved.role === 'owner' ? 'VIP' : 'Standard',
            status: 'Active',
            balance: 0,
            totalSpent: 0,
            ordersCount: 0,
            customRates: {},
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            lastLogin: serverTimestamp(),
          });
        } else if (resolved.role === 'owner' || resolved.role === 'admin') {
          await updateDoc(userRef, {
            email: emailLower || firebaseUser.email || '',
            displayName: cleanDisplayName,
            name: cleanDisplayName,
            photoURL: cleanPhotoUrl,
            role: resolved.role,
            lastLogin: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(userRef, {
            displayName: cleanDisplayName,
            name: cleanDisplayName,
            photoURL: cleanPhotoUrl,
            lastLogin: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        setUserDocSyncError(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('[AuthContext] users/{uid} sync warning:', msg);
        setUserDocSyncError(msg);
      }

      setLoading(false);
    },
    [runLiveFirestoreCheck]
  );

  useEffect(() => {
    let resolved = false;
    const fallbackTimer = setTimeout(() => {
      if (!resolved) {
        setLoading(false);
      }
    }, 2500);

    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      resolved = true;
      clearTimeout(fallbackTimer);
      void syncRoleAndUserDocument(firebaseUser);
    });
    return () => {
      clearTimeout(fallbackTimer);
      unsub();
    };
  }, [syncRoleAndUserDocument]);

  const refreshRoleAndConnection = useCallback(async () => {
    await syncRoleAndUserDocument(auth.currentUser);
  }, [syncRoleAndUserDocument]);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      return { ok: true };
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Google sign-in failed.';
      const code = (err as { code?: string } | null)?.code || '';
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      let friendly = raw;
      if (code === 'auth/unauthorized-domain' || raw.includes('auth/unauthorized-domain')) {
        friendly = `This domain (${host}) is not authorized in Firebase Authentication. Add "${host}" under Firebase Console -> Authentication -> Settings -> Authorized domains.`;
      } else if (code === 'auth/popup-blocked' || raw.includes('auth/popup-blocked')) {
        friendly = 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
      } else if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        raw.includes('auth/popup-closed-by-user')
      ) {
        friendly = 'Google sign-in was canceled before completion.';
      }
      return { ok: false, error: friendly };
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      return { ok: true };
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Sign-in failed.';
      const friendly = raw.includes('auth/operation-not-allowed')
        ? 'Email/Password sign-in is not enabled in Firebase Console yet. Enable it under Authentication -> Sign-in method, or use Continue with Google.'
        : raw;
      return { ok: false, error: friendly };
    }
  }, []);

  const signUpWithEmail = useCallback(async (name: string, email: string, password: string) => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: name.trim() });
      await sendEmailVerification(cred.user).catch(() => {});
      return { ok: true };
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Sign-up failed.';
      const friendly = raw.includes('auth/operation-not-allowed')
        ? 'Email/Password sign-up is not enabled in Firebase Console yet. Enable Email/Password under Authentication -> Sign-in method, or use Continue with Google.'
        : raw;
      return { ok: false, error: friendly };
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Reset failed.' };
    }
  }, []);

  const updatePasswordAction = useCallback(async (newPassword: string) => {
    if (!auth.currentUser) return { ok: false, error: 'Not signed in.' };
    try {
      await updatePassword(auth.currentUser, newPassword);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Re-authenticate to update password.',
      };
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setUser(null);
    setRole('user');
    setRoleSource('logged out');
    setPermissions(sanitizePermissionsForAdmin(null));
    setUserDocSyncError(null);
    setLastAuthAtMs(0);
  }, []);

  const emailLower = normalizeEmail(user?.email);

  const value = useMemo<AuthContextValue>(
    () => ({
      loading,
      user,
      isAuthenticated: Boolean(user),
      uid: user?.uid || '',
      email: user?.email || '',
      emailLower,
      emailVerified: Boolean(user?.emailVerified),
      providerId: extractProviderId(user),
      displayName: user?.displayName || emailLower.split('@')[0] || 'Guest',
      photoURL: user?.photoURL || '',
      role,
      roleSource,
      isOwner: role === 'owner',
      isAdmin: role === 'owner' || role === 'admin',
      permissions,
      firestoreStatus,
      firestoreError,
      userDocSyncError,
      lastAuthAtMs,
      refreshRoleAndConnection,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      updatePasswordAction,
      logout,
    }),
    [
      loading,
      user,
      emailLower,
      role,
      roleSource,
      permissions,
      firestoreStatus,
      firestoreError,
      userDocSyncError,
      lastAuthAtMs,
      refreshRoleAndConnection,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      updatePasswordAction,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
