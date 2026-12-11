import type { AdminPermissionKey, AdminPermissions, AdminRole } from '../types/smm.ts';

export const DEFAULT_OWNER_EMAIL = '647ghouri@gmail.com';

export const GRANTABLE_PERMISSION_KEYS: Exclude<AdminPermissionKey, 'manageAdmins'>[] = [
  'manageServices',
  'manageProviders',
  'manageUsers',
  'manageOrders',
  'managePayments',
  'manageTickets',
  'manageSettings',
];

export const ALL_PERMISSION_KEYS: AdminPermissionKey[] = [
  ...GRANTABLE_PERMISSION_KEYS,
  'manageAdmins',
];

export const PERMISSION_META: Record<
  AdminPermissionKey,
  { label: string; description: string; ownerOnly?: boolean }
> = {
  manageServices: {
    label: 'Services & Categories',
    description: 'Create, import, edit, reorder, hide, or delete storefront services & categories.',
  },
  manageProviders: {
    label: 'Providers & API Routing',
    description: 'Manage upstream SMM providers, test balances, and inspect API logs.',
  },
  manageUsers: {
    label: 'Customers & Balances',
    description: 'View customer profiles, ban/unban accounts, adjust balances, and set custom rates.',
  },
  manageOrders: {
    label: 'Orders & Fulfillment',
    description: 'Sync order statuses, resend failed orders, switch providers, and process refunds.',
  },
  managePayments: {
    label: 'Payments & Deposit Proofs',
    description: 'Review manual payment proofs, approve/reject deposits, and inspect ledger activity.',
  },
  manageTickets: {
    label: 'Support Desk',
    description: 'Read customer tickets, send support replies, and update ticket statuses.',
  },
  manageSettings: {
    label: 'CMS, Branding & Settings',
    description: 'Edit landing page CMS, legal pages, email templates, themes, SEO, and settings.',
  },
  manageAdmins: {
    label: 'Team & Permissions (Owner Only)',
    description: 'Add, suspend, or remove administrators and assign permissions.',
    ownerOnly: true,
  },
};

export function createFullOwnerPermissions(): AdminPermissions {
  return {
    manageServices: true,
    manageProviders: true,
    manageUsers: true,
    manageOrders: true,
    managePayments: true,
    manageTickets: true,
    manageSettings: true,
    manageAdmins: true,
  };
}

export function createDefaultAdminPermissions(): AdminPermissions {
  return {
    manageServices: true,
    manageProviders: false,
    manageUsers: false,
    manageOrders: true,
    managePayments: false,
    manageTickets: true,
    manageSettings: false,
    manageAdmins: false,
  };
}

export function sanitizePermissionsForAdmin(
  input?: Partial<Record<string, unknown>> | null
): AdminPermissions {
  const safe: AdminPermissions = {
    manageServices: false,
    manageProviders: false,
    manageUsers: false,
    manageOrders: false,
    managePayments: false,
    manageTickets: false,
    manageSettings: false,
    manageAdmins: false,
  };
  if (input && typeof input === 'object') {
    for (const key of GRANTABLE_PERMISSION_KEYS) {
      safe[key] = input[key] === true;
    }
  }
  // Never allow non-owner admins to hold manageAdmins
  safe.manageAdmins = false;
  return safe;
}

export function hasAdminPermission(
  role: AdminRole | undefined | null,
  permissions: Partial<AdminPermissions> | undefined | null,
  required: AdminPermissionKey
): boolean {
  if (role === 'owner') return true;
  if (role !== 'admin') return false;
  if (required === 'manageAdmins') return false;
  return Boolean(permissions && permissions[required] === true);
}

export function normalizeEmail(email: string | undefined | null): string {
  return (email || '').trim().toLowerCase();
}

export function isOwnerEmail(email: string | undefined | null, configuredOwnerEmail = DEFAULT_OWNER_EMAIL): boolean {
  const norm = normalizeEmail(email);
  const ownerNorm = normalizeEmail(configuredOwnerEmail);
  return Boolean(norm && ownerNorm && norm === ownerNorm);
}

export type RoleSource =
  | 'hardcoded owner email'
  | 'admins collection'
  | 'default'
  | 'logged out';

export function resolveClientRole(params: {
  email: string | undefined | null;
  adminDocExists?: boolean;
  adminStatus?: string | null;
  ownerEmail?: string;
}): { role: AdminRole; source: RoleSource; emailLower: string } {
  const emailLower = normalizeEmail(params.email);
  if (!emailLower) {
    return { role: 'user', source: 'logged out', emailLower: '' };
  }
  if (isOwnerEmail(emailLower, params.ownerEmail || DEFAULT_OWNER_EMAIL)) {
    return { role: 'owner', source: 'hardcoded owner email', emailLower };
  }
  if (params.adminDocExists && params.adminStatus !== 'Suspended') {
    return { role: 'admin', source: 'admins collection', emailLower };
  }
  return { role: 'user', source: 'default', emailLower };
}

export function resolveSessionMaxAgeSeconds(duration?: string | null): number {
  return duration === '7d' ? 7 * 24 * 60 * 60 : 12 * 60 * 60;
}

export function isSessionExpired(
  authTimeSeconds: number,
  nowSeconds: number,
  duration?: string | null
): boolean {
  const maxAge = resolveSessionMaxAgeSeconds(duration);
  if (!Number.isFinite(authTimeSeconds) || authTimeSeconds <= 0) return true;
  return nowSeconds - authTimeSeconds > maxAge;
}

export function canModifyAdminTarget(params: {
  actorRole: AdminRole;
  actorUid: string;
  targetUid: string;
  targetRole: AdminRole;
  targetEmail?: string;
  ownerEmail?: string;
}): { allowed: boolean; reason?: string } {
  if (params.actorRole !== 'owner') {
    return { allowed: false, reason: 'Only the Owner can manage team administrators.' };
  }
  if (
    params.targetRole === 'owner' ||
    params.targetUid === params.actorUid ||
    isOwnerEmail(params.targetEmail, params.ownerEmail)
  ) {
    return { allowed: false, reason: 'The Owner account is permanent and cannot be modified or removed.' };
  }
  return { allowed: true };
}

export function reorderArrayItems<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function isValidHexColor(color: string | undefined | null): boolean {
  if (!color) return false;
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color.trim());
}
