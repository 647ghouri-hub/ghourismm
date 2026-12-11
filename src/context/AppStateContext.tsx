import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { updateProfile, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CMS_CONFIG,
  DEFAULT_EMAIL_TEMPLATES,
  DEFAULT_LEGAL_PAGES,
  DEFAULT_SITE_SETTINGS,
  INITIAL_SERVICES,
} from '../data/mockData';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from './AuthContext';
import {
  createFullOwnerPermissions,
  DEFAULT_OWNER_EMAIL,
  hasAdminPermission,
  isOwnerEmail,
  isSessionExpired,
  normalizeEmail,
  sanitizePermissionsForAdmin,
} from '../utils/rbac';
import {
  convertBetweenCurrencies,
  DEFAULT_CURRENCY_RATES,
  formatConvertedPrice,
  getCurrencyDefinition,
  type SupportedCurrencyCode,
} from '../utils/currency';
import { computeResellerPrice, detectPriceChange, roundCurrency } from '../utils/smm';
import { isServiceLossRisk, mapUpstreamOrderStatus } from '../utils/autoPurchase';
import type {
  AdminInviteRecord,
  AdminMemberRecord,
  AdminPermissions,
  AdminRole,
  AdminUser,
  AuditLogEntry,
  CmsRevision,
  EmailTemplatesConfig,
  LandingCmsConfig,
  LegalPagesConfig,
  OrderStatus,
  PaymentProof,
  ProviderApiLogEntry,
  ProviderConfig,
  ProviderRawService,
  RefillStatus,
  SecurityAlertEntry,
  ServiceCategory,
  ServiceType,
  SiteSettings,
  SmmOrder,
  SmmService,
  SupportTicket,
  TicketPriority,
  Transaction,
} from '../types/smm';

export type ToastType = 'success' | 'info' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

function formatTs(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    try {
      const d = (val as { toDate: () => Date }).toDate();
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
    } catch {
      return '';
    }
  }
  return '';
}

function extractTsMs(val: unknown): number | undefined {
  if (!val) return undefined;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const p = Date.parse(val);
    return Number.isFinite(p) ? p : undefined;
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    try {
      return (val as { toDate: () => Date }).toDate().getTime();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function mapServiceDoc(id: string, d: Record<string, unknown>): SmmService {
  return {
    id: Number(d.displayId || 1000),
    docId: id,
    category: String(d.category || 'Instagram'),
    serviceType: (d.serviceType as ServiceType) || 'Default',
    name: String(d.name || 'Service'),
    description: String(d.description || ''),
    ratePer1000: Number(d.ratePer1000 || 0),
    providerRatePer1000: Number(d.providerRatePer1000 || 0),
    previousProviderRate: d.previousProviderRate !== undefined ? Number(d.previousProviderRate) : undefined,
    priceChanged: Boolean(d.priceChanged),
    lossRisk: Boolean(d.lossRisk),
    providerUnavailable: Boolean(d.providerUnavailable),
    autoDisabledReason: d.autoDisabledReason ? String(d.autoDisabledReason) : undefined,
    marginPercent: Number(d.marginPercent || 0),
    min: Number(d.min || 1),
    max: Number(d.max || 10000),
    avgTime: String(d.avgTime || '15 mins'),
    refill: Boolean(d.refill),
    dripFeed: Boolean(d.dripFeed),
    cancel: Boolean(d.cancel),
    enabled: d.enabled !== false,
    isManual: Boolean(d.isManual),
    sortOrder: Number(d.sortOrder || 0),
    providerId: String(d.providerId || ''),
    providerServiceId: String(d.providerServiceId || ''),
    providerName: String(d.providerName || 'Provider'),
    backupProviderId: d.backupProviderId ? String(d.backupProviderId) : undefined,
    backupProviderName: d.backupProviderName ? String(d.backupProviderName) : undefined,
    backupProviderServiceId: d.backupProviderServiceId ? String(d.backupProviderServiceId) : undefined,
    backupProviderRatePer1000:
      d.backupProviderRatePer1000 !== undefined ? Number(d.backupProviderRatePer1000) : undefined,
  };
}

function mapOrderDoc(id: string, d: Record<string, unknown>, includeAdminFields: boolean): SmmOrder {
  const base: SmmOrder = {
    id: Number(d.orderNumber || 0),
    docId: id,
    userId: String(d.userId || ''),
    userEmail: String(d.userEmail || ''),
    serviceId: Number(d.serviceDisplayId || 0),
    serviceDocId: String(d.serviceId || ''),
    serviceName: String(d.serviceName || ''),
    serviceType: (d.serviceType as ServiceType) || 'Default',
    category: String(d.category || 'Instagram'),
    link: String(d.link || ''),
    quantity: Number(d.quantity || 0),
    comments: d.comments ? String(d.comments) : undefined,
    runs: d.runs ? Number(d.runs) : undefined,
    interval: d.interval ? Number(d.interval) : undefined,
    charge: Number(d.charge || 0),
    refunded: Boolean(d.refunded),
    refundedAmount: Number(d.refundedAmount || 0),
    startCount: Number(d.startCount || 0),
    remains: Number(d.remains || 0),
    refillSupported: Boolean(d.refillSupported),
    cancelSupported: Boolean(d.cancelSupported),
    refillStatus: (d.refillStatus as RefillStatus) || 'None',
    refillId: d.refillId ? String(d.refillId) : undefined,
    errorMessage: d.errorMessage ? String(d.errorMessage) : undefined,
    status: (d.status as OrderStatus) || 'Pending',
    createdAt: formatTs(d.createdAt),
    createdAtMs: extractTsMs(d.createdAt),
    providerOrderId: includeAdminFields ? String(d.providerOrderId || '') : '',
  };

  if (includeAdminFields) {
    base.providerId = d.providerId ? String(d.providerId) : undefined;
    base.providerName = d.providerName ? String(d.providerName) : undefined;
    base.providerServiceId = d.providerServiceId ? String(d.providerServiceId) : undefined;
    base.activeProviderId = d.activeProviderId ? String(d.activeProviderId) : undefined;
    base.activeProviderName = d.activeProviderName ? String(d.activeProviderName) : undefined;
    base.activeProviderServiceId = d.activeProviderServiceId ? String(d.activeProviderServiceId) : undefined;
    base.sellPrice = d.sellPrice !== undefined ? Number(d.sellPrice) : base.charge;
    base.providerCost = Number(d.providerCost || 0);
    base.profit = d.profit !== undefined ? Number(d.profit) : undefined;
    base.providerActualCharge =
      d.providerActualCharge !== undefined ? Number(d.providerActualCharge) : undefined;
    base.needsReviewReason = d.needsReviewReason ? String(d.needsReviewReason) : undefined;
    base.idempotencyKey = d.idempotencyKey ? String(d.idempotencyKey) : undefined;
    base.providerDispatched = Boolean(d.providerDispatched);
    base.dispatchAttempts = d.dispatchAttempts !== undefined ? Number(d.dispatchAttempts) : undefined;
    base.usedBackupProvider = Boolean(d.usedBackupProvider);
    base.providerResponseRaw = d.providerResponseRaw ? String(d.providerResponseRaw) : undefined;
  }

  return base;
}

function mapProviderDoc(id: string, data: Record<string, unknown>): ProviderConfig {
  const bal = Number(data.balance || 0);
  const threshold = Number(data.lowBalanceThreshold ?? 10);
  const syncedStr = formatTs(data.lastSyncedAt);
  return {
    id,
    name: String(data.name || ''),
    apiUrl: String(data.apiUrl || ''),
    apiKeyMasked: String(data.apiKeyMasked || '****'),
    adapterType: 'smm_v2',
    note: String(data.note || ''),
    enabled: data.enabled !== false,
    balance: bal,
    currency: String(data.currency || 'USD'),
    lowBalanceThreshold: threshold,
    lowBalanceAlert: Boolean(data.lowBalanceAlert ?? bal < threshold),
    servicesCount: Number(data.servicesCount || 0),
    status: (data.status as ProviderConfig['status']) || 'Disconnected',
    latencyMs: Number(data.latencyMs || 0),
    lastSynced: syncedStr || 'Never',
    lastError: data.lastError ? String(data.lastError) : undefined,
  };
}

interface AppStateContextValue {
  authReady: boolean;
  sessionSynced: boolean;
  firebaseUser: User | null;
  userId: string;
  userName: string;
  userEmail: string;
  userBalance: number;
  userTier: 'Standard' | 'Reseller' | 'VIP';
  userStatus: 'Active' | 'Suspended';
  customRates: Record<string, number>;
  apiKey: string;
  apiKeyMasked: string;
  isAuthenticated: boolean;
  isAdmin: boolean;
  adminRole: AdminRole;
  adminPermissions: AdminPermissions;
  sessionDuration: '12h' | '7d';
  adminSessionExpired: boolean;
  iamErrorBanner: string | null;
  dismissIamBanner: () => void;
  siteSettings: SiteSettings;
  displayCurrency: SupportedCurrencyCode;
  setDisplayCurrency: (code: SupportedCurrencyCode) => void;
  formatPrice: (amountInBaseCurrency: number, decimals?: number) => string;
  convertToDisplay: (amountInBaseCurrency: number) => number;
  convertFromDisplayToBase: (amountInDisplayCurrency: number) => number;
  cmsConfig: LandingCmsConfig;
  cmsRevisions: CmsRevision[];
  legalPages: LegalPagesConfig;
  emailTemplates: EmailTemplatesConfig;
  categories: ServiceCategory[];
  services: SmmService[];
  orders: SmmOrder[];
  transactions: Transaction[];
  tickets: SupportTicket[];
  providers: ProviderConfig[];
  providerApiLogs: ProviderApiLogEntry[];
  users: AdminUser[];
  paymentProofs: PaymentProof[];
  auditLogs: AuditLogEntry[];
  teamMembers: AdminMemberRecord[];
  adminInvites: AdminInviteRecord[];
  securityAlerts: SecurityAlertEntry[];
  toasts: ToastItem[];
  showToast: (type: ToastType, title: string, message?: string) => void;
  dismissToast: (id: string) => void;
  signInWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signInWithEmail: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  updatePasswordAction: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  logoutUser: () => Promise<void>;
  reportUnauthorizedAdminLogin: (
    email: string,
    reason?: string
  ) => Promise<{ status: number; message: string; lockedUntilMs?: number; retryAfterSec?: number; remainingAttempts?: number }>;
  placeOrder: (
    serviceId: number | string,
    link: string,
    quantity: number,
    options?: { comments?: string; runs?: number; interval?: number; idempotencyKey?: string }
  ) => Promise<{ ok: boolean; error?: string; orderId?: number; status?: OrderStatus }>;
  refillOrder: (orderDocId: string) => Promise<void>;
  cancelOrder: (orderDocId: string) => Promise<void>;
  submitManualPayment: (
    method: string,
    amount: number,
    referenceId: string,
    note: string,
    screenshotLabel: string,
    screenshotPreviewUrl?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  createTicket: (subject: string, category: SupportTicket['category'], priority: TicketPriority, message: string) => Promise<void>;
  replyToTicket: (ticketId: string, body: string, sender: 'user' | 'support') => Promise<void>;
  updateTicketStatus: (ticketId: string, status: SupportTicket['status']) => Promise<void>;
  regenerateApiKey: () => Promise<string | null>;
  refreshProviders: () => Promise<void>;
  refreshProviderLogs: () => Promise<void>;
  processPendingOrders: (providerId?: string) => Promise<{ checked: number; dispatched: number; reEnabledServices: number } | null>;
  addProvider: (payload: {
    name: string;
    apiUrl: string;
    apiKey: string;
    note?: string;
    enabled?: boolean;
    lowBalanceThreshold?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateProvider: (
    providerId: string,
    payload: {
      name?: string;
      apiUrl?: string;
      apiKey?: string;
      note?: string;
      enabled?: boolean;
      lowBalanceThreshold?: number;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteProvider: (providerId: string) => Promise<boolean>;
  testProviderConnection: (providerId: string) => Promise<{
    ok: boolean;
    latencyMs?: number;
    balance?: number;
    currency?: string;
    resolvedApiUrl?: string;
    suggestedApiUrl?: string;
    error?: string;
  }>;
  testDraftProvider: (payload: {
    providerId?: string;
    name?: string;
    apiUrl: string;
    apiKey?: string;
    lowBalanceThreshold?: number;
  }) => Promise<{
    ok: boolean;
    latencyMs?: number;
    balance?: number;
    currency?: string;
    resolvedApiUrl?: string;
    suggestedApiUrl?: string;
    error?: string;
  }>;
  fetchProviderRawServices: (providerId: string) => Promise<ProviderRawService[]>;
  importSelectedServices: (
    providerId: string,
    items: Array<{
      providerServiceId: string;
      name: string;
      category: string;
      serviceType: ServiceType;
      description: string;
      providerRatePer1000?: number;
      marginPercent: number;
      min: number;
      max: number;
      refill?: boolean;
      dripFeed?: boolean;
      cancel?: boolean;
      enabled: boolean;
    }>
  ) => Promise<boolean>;
  syncAllServicePrices: () => Promise<void>;
  seedInitialCatalog: () => Promise<void>;
  createManualService: (payload: {
    name: string;
    category: string;
    serviceType: ServiceType;
    description: string;
    ratePer1000: number;
    min: number;
    max: number;
    avgTime: string;
    refill: boolean;
    dripFeed: boolean;
    cancel: boolean;
    enabled: boolean;
  }) => Promise<boolean>;
  deleteService: (docId: string) => Promise<boolean>;
  reorderServices: (orderedDocIds: string[]) => Promise<boolean>;
  createCategory: (payload: {
    id?: string;
    name: string;
    icon: string;
    defaultMarginPercent: number;
    enabled: boolean;
    sortOrder?: number;
  }) => Promise<boolean>;
  reorderCategories: (orderedIds: string[]) => Promise<boolean>;
  deleteCategory: (id: string) => Promise<boolean>;
  updateServiceDetails: (
    docId: string,
    updates: Partial<
      Pick<
        SmmService,
        | 'name'
        | 'category'
        | 'description'
        | 'marginPercent'
        | 'ratePer1000'
        | 'min'
        | 'max'
        | 'enabled'
        | 'sortOrder'
        | 'serviceType'
        | 'refill'
        | 'cancel'
        | 'backupProviderId'
        | 'backupProviderServiceId'
        | 'backupProviderRatePer1000'
      >
    >
  ) => Promise<void>;
  bulkServicesAction: (
    serviceDocIds: string[],
    action: 'enable' | 'disable' | 'delete' | 'category' | 'margin' | 'applySyncedPrices' | 'reorder',
    extra?: { category?: string; marginPercent?: number }
  ) => Promise<void>;
  syncOrdersNow: () => Promise<void>;
  updateOrderStatus: (orderDocId: string, status: OrderStatus) => Promise<void>;
  resendFailedOrder: (orderDocId: string) => Promise<void>;
  switchOrderProvider: (orderDocId: string, providerId: string, providerServiceId: string) => Promise<boolean>;
  refundOrder: (orderDocId: string) => Promise<void>;
  adjustUserBalance: (userId: string, delta: number, reason: string) => Promise<void>;
  toggleUserStatus: (userId: string, nextStatus: 'Active' | 'Suspended') => Promise<void>;
  saveUserCustomRates: (userId: string, customRates: Record<string, number>) => Promise<void>;
  reviewPaymentProof: (proofId: string, decision: 'Approved' | 'Rejected') => Promise<void>;
  saveSiteSettings: (updates: Partial<SiteSettings>) => Promise<boolean>;
  saveCmsConfig: (cms: LandingCmsConfig, summary?: string) => Promise<boolean>;
  revertCmsRevision: (revId: string) => Promise<boolean>;
  saveLegalPages: (legal: LegalPagesConfig) => Promise<boolean>;
  saveEmailTemplates: (emails: EmailTemplatesConfig) => Promise<boolean>;
  refreshTeam: () => Promise<void>;
  inviteAdmin: (email: string, permissions: AdminPermissions) => Promise<{ ok: boolean; promotedImmediately?: boolean; error?: string }>;
  updateAdminPermissions: (uid: string, permissions: AdminPermissions) => Promise<boolean>;
  toggleAdminStatus: (uid: string, status: 'Active' | 'Suspended') => Promise<boolean>;
  removeAdmin: (uid: string) => Promise<boolean>;
  revokeAdminInvite: (inviteId: string) => Promise<boolean>;
  clearSecurityAlerts: () => Promise<boolean>;
  updateUserProfile: (name: string) => Promise<void>;
}

const AppStateContext = createContext<AppStateContextValue | undefined>(undefined);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const {
    loading: authLoading,
    user: authUser,
    email: authEmail,
    displayName: authDisplayName,
    role: authRole,
    isAdmin: authIsAdmin,
    permissions: authPermissions,
    lastAuthAtMs,
    signInWithGoogle: authSignInWithGoogle,
    signInWithEmail: authSignInWithEmail,
    signUpWithEmail: authSignUpWithEmail,
    sendPasswordReset: authSendPasswordReset,
    updatePasswordAction: authUpdatePasswordAction,
    logout: authLogout,
    refreshRoleAndConnection,
  } = useAuth();

  const authReady = !authLoading;
  const sessionSynced = !authLoading;
  const firebaseUser = authUser;
  const isAdmin = authIsAdmin;
  const adminRole = authRole;
  const adminPermissions = authPermissions;

  const [sessionDuration, setSessionDuration] = useState<'12h' | '7d'>('12h');
  const [adminSessionExpired, setAdminSessionExpired] = useState(false);
  const [iamErrorBanner, setIamErrorBanner] = useState<string | null>(null);

  const [userName, setUserName] = useState('Guest');
  const [userEmail, setUserEmail] = useState('');
  const [userBalance, setUserBalance] = useState(0);
  const [userTier, setUserTier] = useState<'Standard' | 'Reseller' | 'VIP'>('Standard');
  const [userStatus, setUserStatus] = useState<'Active' | 'Suspended'>('Active');
  const [customRates, setCustomRates] = useState<Record<string, number>>({});
  const [apiKey, setApiKey] = useState('');
  const [apiKeyMasked, setApiKeyMasked] = useState('Not generated yet');

  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [displayCurrency, setDisplayCurrencyState] = useState<SupportedCurrencyCode>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem('ghourismm_currency') : null;
      if (saved) return getCurrencyDefinition(saved).code;
    } catch {
      // Ignore storage access errors
    }
    return getCurrencyDefinition(DEFAULT_SITE_SETTINGS.currency).code;
  });

  const setDisplayCurrency = useCallback((code: SupportedCurrencyCode) => {
    const normalized = getCurrencyDefinition(code).code;
    setDisplayCurrencyState(normalized);
    try {
      window.localStorage.setItem('ghourismm_currency', normalized);
    } catch {
      // Ignore storage access errors
    }
  }, []);
  const [cmsConfig, setCmsConfig] = useState<LandingCmsConfig>(DEFAULT_CMS_CONFIG);
  const [cmsRevisions, setCmsRevisions] = useState<CmsRevision[]>([]);
  const [legalPages, setLegalPages] = useState<LegalPagesConfig>(DEFAULT_LEGAL_PAGES);
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplatesConfig>(DEFAULT_EMAIL_TEMPLATES);
  const [categories, setCategories] = useState<ServiceCategory[]>(DEFAULT_CATEGORIES);
  const [services, setServices] = useState<SmmService[]>(INITIAL_SERVICES);
  const [orders, setOrders] = useState<SmmOrder[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [providerApiLogs, setProviderApiLogs] = useState<ProviderApiLogEntry[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [paymentProofs, setPaymentProofs] = useState<PaymentProof[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [teamMembers, setTeamMembers] = useState<AdminMemberRecord[]>([]);
  const [adminInvites, setAdminInvites] = useState<AdminInviteRecord[]>([]);
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlertEntry[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const unsubsRef = useRef<Unsubscribe[]>([]);
  const encryptedKeysRef = useRef<Map<string, string>>(new Map());

  const clearPrivateSubs = useCallback(() => {
    for (const u of unsubsRef.current) {
      try {
        u();
      } catch {
        // Ignore
      }
    }
    unsubsRef.current = [];
  }, []);

  const dismissIamBanner = useCallback(() => {
    setIamErrorBanner(null);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (type: ToastType, title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
      setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast]
  );

  const apiFetch = useCallback(
    async <T,>(url: string, options: RequestInit = {}): Promise<T> => {
      const user = auth.currentUser;
      const headers = new Headers(options.headers);
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (user) {
        const token = await user.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(url, { ...options, headers });
      const contentType = res.headers.get('content-type') || '';
      const rawText = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        const looksHtml =
          contentType.toLowerCase().includes('text/html') ||
          rawText.trimStart().toLowerCase().startsWith('<');
        if (looksHtml) {
          throw new Error(
            'Backend API server is unreachable from this host (received HTML instead of JSON). Deploy or run the Node server for provider proxy calls.'
          );
        }
      }
      if (!res.ok) {
        if (data?.error === 'ADMIN_SESSION_EXPIRED') {
          setAdminSessionExpired(true);
        }
        if (data?.error === 'SERVER_IAM_REQUIRED') {
          setIamErrorBanner(
            typeof data.message === 'string'
              ? data.message
              : 'Server IAM permissions required for Admin SDK.'
          );
        }
        const errText =
          typeof data?.message === 'string' && data.message
            ? data.message
            : typeof data?.error === 'string' && data.error
              ? data.error
              : `Request failed (${res.status})`;
        throw new Error(errText);
      }
      return data as T;
    },
    []
  );

  // Public Firestore listener for settings/site
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'settings', 'site'),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        const dur: '12h' | '7d' = d.adminSessionDuration === '7d' ? '7d' : '12h';
        setSessionDuration(dur);
        const rawPm = (d.paymentMethods || {}) as Record<string, unknown>;
        const rawInst = (d.manualPaymentInstructions || {}) as Record<string, unknown>;
        const isLegacyEasyPaisa =
          !rawInst.easyPaisaAccountNumber ||
          rawInst.easyPaisaAccountNumber === '03450000000' ||
          rawInst.easyPaisaAccountTitle === 'GhouriSmm Merchant';

        setSiteSettings((prev) => ({
          ...prev,
          siteName: !d.siteName || d.siteName === 'SocialPulse' ? 'GhouriSmm' : String(d.siteName),
          logoUrl: String(d.logoUrl || ''),
          faviconUrl: String(d.faviconUrl || ''),
          seoTitle: String(d.seoTitle || DEFAULT_SITE_SETTINGS.seoTitle),
          seoDescription: String(d.seoDescription || DEFAULT_SITE_SETTINGS.seoDescription),
          currency: String(d.currency || 'USD'),
          currencySymbol: String(d.currencySymbol || '$'),
          currencyRates: {
            ...DEFAULT_CURRENCY_RATES,
            ...(d.currencyRates && typeof d.currencyRates === 'object'
              ? (d.currencyRates as Record<string, number>)
              : {}),
          },
          defaultTheme: String(d.defaultTheme || 'light-clean'),
          displayFont: String(d.displayFont || DEFAULT_SITE_SETTINGS.displayFont),
          bodyFont: String(d.bodyFont || DEFAULT_SITE_SETTINGS.bodyFont),
          customColors: {
            ...DEFAULT_SITE_SETTINGS.customColors,
            ...(d.customColors || {}),
          },
          announcement: String(d.announcement || ''),
          globalMarginPercent: Number(d.globalMarginPercent ?? 60),
          minDeposit: Number(d.minDeposit ?? 5),
          supportEmail:
            !d.supportEmail || d.supportEmail === 'desk@socialpulse.io'
              ? 'desk@ghourismm.com'
              : String(d.supportEmail),
          whatsappNumber: String(d.whatsappNumber || DEFAULT_SITE_SETTINGS.whatsappNumber),
          maintenanceMode: Boolean(d.maintenanceMode),
          maintenanceMessage: String(d.maintenanceMessage || DEFAULT_SITE_SETTINGS.maintenanceMessage),
          adminSessionDuration: dur,
          autoDisableOnLowBalance: Boolean(d.autoDisableOnLowBalance),
          autoDisableLossRisk: Boolean(d.autoDisableLossRisk),
          autoAdjustPriceOnRateIncrease: Boolean(d.autoAdjustPriceOnRateIncrease),
          providerBalanceCacheSeconds: Number(d.providerBalanceCacheSeconds ?? 45),
          paymentMethods: {
            manualJazzCash: rawPm.manualJazzCash !== undefined ? Boolean(rawPm.manualJazzCash) : true,
            manualEasyPaisa: rawPm.manualEasyPaisa !== undefined ? Boolean(rawPm.manualEasyPaisa) : true,
            manualBinance:
              rawPm.manualBinance !== undefined
                ? Boolean(rawPm.manualBinance)
                : rawPm.manualUsdt !== undefined
                  ? Boolean(rawPm.manualUsdt)
                  : true,
          },
          manualPaymentInstructions: {
            ...DEFAULT_SITE_SETTINGS.manualPaymentInstructions,
            jazzCashLabel: String(rawInst.jazzCashLabel || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.jazzCashLabel),
            jazzCashAccountTitle: String(
              rawInst.jazzCashAccountTitle || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.jazzCashAccountTitle
            ),
            jazzCashTillId: String(
              rawInst.jazzCashTillId || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.jazzCashTillId
            ),
            jazzCashQrUrl: String(rawInst.jazzCashQrUrl || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.jazzCashQrUrl),
            jazzCashDetails: String(
              rawInst.jazzCashDetails || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.jazzCashDetails
            ),
            easyPaisaLabel:
              !rawInst.easyPaisaLabel || rawInst.easyPaisaLabel === 'EasyPaisa / Raast'
                ? DEFAULT_SITE_SETTINGS.manualPaymentInstructions.easyPaisaLabel
                : String(rawInst.easyPaisaLabel),
            easyPaisaAccountTitle: isLegacyEasyPaisa
              ? DEFAULT_SITE_SETTINGS.manualPaymentInstructions.easyPaisaAccountTitle
              : String(rawInst.easyPaisaAccountTitle),
            easyPaisaAccountNumber: isLegacyEasyPaisa
              ? DEFAULT_SITE_SETTINGS.manualPaymentInstructions.easyPaisaAccountNumber
              : String(rawInst.easyPaisaAccountNumber),
            easyPaisaQrUrl: String(rawInst.easyPaisaQrUrl || ''),
            easyPaisaDetails: isLegacyEasyPaisa
              ? DEFAULT_SITE_SETTINGS.manualPaymentInstructions.easyPaisaDetails
              : String(rawInst.easyPaisaDetails || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.easyPaisaDetails),
            binanceLabel: String(rawInst.binanceLabel || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binanceLabel),
            binancePayId: String(rawInst.binancePayId || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binancePayId),
            binanceWalletAddress: String(
              rawInst.binanceWalletAddress || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binanceWalletAddress
            ),
            binanceQrUrl: String(rawInst.binanceQrUrl || ''),
            binanceDetails: String(
              rawInst.binanceDetails || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.binanceDetails
            ),
            generalNote: String(rawInst.generalNote || DEFAULT_SITE_SETTINGS.manualPaymentInstructions.generalNote),
          },
        }));
      },
      () => {
        // Fallback silently on offline / initial boot
      }
    );
    return () => unsub();
  }, []);

  // Sync SEO title, description, and favicon dynamically
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (siteSettings.seoTitle) {
      document.title = siteSettings.seoTitle;
    }
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && siteSettings.seoDescription) {
      metaDesc.setAttribute('content', siteSettings.seoDescription);
    }
    if (siteSettings.faviconUrl) {
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = siteSettings.faviconUrl;
    }
  }, [siteSettings.seoTitle, siteSettings.seoDescription, siteSettings.faviconUrl]);

  // Public Firestore listener for settings/cms & settings/legal
  useEffect(() => {
    const unsubCms = onSnapshot(
      doc(db, 'settings', 'cms'),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setCmsConfig({
          ...DEFAULT_CMS_CONFIG,
          ...d,
          heroTrustBadges: Array.isArray(d.heroTrustBadges) ? d.heroTrustBadges : DEFAULT_CMS_CONFIG.heroTrustBadges,
          stats: Array.isArray(d.stats) ? d.stats : DEFAULT_CMS_CONFIG.stats,
          features: Array.isArray(d.features) ? d.features : DEFAULT_CMS_CONFIG.features,
          steps: Array.isArray(d.steps) ? d.steps : DEFAULT_CMS_CONFIG.steps,
          testimonials: Array.isArray(d.testimonials) ? d.testimonials : DEFAULT_CMS_CONFIG.testimonials,
          faqs: Array.isArray(d.faqs) ? d.faqs : DEFAULT_CMS_CONFIG.faqs,
          footerLinks: Array.isArray(d.footerLinks) ? d.footerLinks : DEFAULT_CMS_CONFIG.footerLinks,
          socialLinks: Array.isArray(d.socialLinks) ? d.socialLinks : DEFAULT_CMS_CONFIG.socialLinks,
          updatedAt: formatTs(d.updatedAt),
        } as LandingCmsConfig);
      },
      () => {}
    );

    const unsubLegal = onSnapshot(
      doc(db, 'settings', 'legal'),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setLegalPages({
          termsTitle: String(d.termsTitle || DEFAULT_LEGAL_PAGES.termsTitle),
          termsContent: String(d.termsContent || DEFAULT_LEGAL_PAGES.termsContent),
          privacyTitle: String(d.privacyTitle || DEFAULT_LEGAL_PAGES.privacyTitle),
          privacyContent: String(d.privacyContent || DEFAULT_LEGAL_PAGES.privacyContent),
          refundTitle: String(d.refundTitle || DEFAULT_LEGAL_PAGES.refundTitle),
          refundContent: String(d.refundContent || DEFAULT_LEGAL_PAGES.refundContent),
          updatedAt: formatTs(d.updatedAt),
          updatedBy: d.updatedBy ? String(d.updatedBy) : undefined,
        });
      },
      () => {}
    );

    return () => {
      unsubCms();
      unsubLegal();
    };
  }, []);

  // Public categories listener (all for admin, enabled for public)
  useEffect(() => {
    const q = isAdmin
      ? query(collection(db, 'categories'))
      : query(collection(db, 'categories'), where('enabled', '==', true));

    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setCategories(isAdmin ? [] : DEFAULT_CATEGORIES);
          return;
        }
        const loaded: ServiceCategory[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              name: String(x.name || ''),
              slug: String(x.slug || d.id),
              icon: String(x.icon || 'Layers'),
              sortOrder: Number(x.sortOrder || 0),
              defaultMarginPercent: Number(x.defaultMarginPercent ?? 60),
              enabled: x.enabled !== false,
            };
          })
          .sort((a, b) => a.sortOrder - b.sortOrder);
        setCategories(loaded);
      },
      () => {}
    );
    return () => unsub();
  }, [isAdmin]);

  // Public services subscription (replaced with full admin subscription when isAdmin)
  useEffect(() => {
    const q = isAdmin
      ? query(collection(db, 'services'))
      : query(collection(db, 'services'), where('enabled', '==', true));

    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          if (isAdmin) {
            setServices([]);
          } else {
            setServices(INITIAL_SERVICES);
          }
          return;
        }
        const loaded = snap.docs
          .map((d) => mapServiceDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (a.sortOrder ?? a.id) - (b.sortOrder ?? b.id));
        setServices(loaded);
      },
      () => {
        // Keep fallback catalog visible if network/rules block unauth query
      }
    );
    return () => unsub();
  }, [isAdmin]);

  const refreshProviders = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const snap = await getDocs(collection(db, 'providers'));
      const keyMap = new Map<string, string>();
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          if (typeof data.apiKeyEncrypted === 'string' && data.apiKeyEncrypted) {
            keyMap.set(d.id, data.apiKeyEncrypted);
          }
          return {
            item: mapProviderDoc(d.id, data),
            createdMs: extractTsMs(data.createdAt) || 0,
          };
        })
        .sort((a, b) => b.createdMs - a.createdMs)
        .map((x) => x.item);
      encryptedKeysRef.current = keyMap;
      setProviders(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast('error', 'Failed to refresh providers', msg);
    }
  }, [showToast]);

  const refreshProviderLogs = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const res = await apiFetch<{ logs: ProviderApiLogEntry[] }>('/api/admin/provider-logs');
      setProviderApiLogs(res.logs || []);
    } catch {
      // Handled cleanly
    }
  }, [apiFetch]);

  const refreshTeam = useCallback(async () => {
    if (!authUser || authRole !== 'owner') return;
    try {
      const adminsSnap = await getDocs(collection(db, 'admins'));
      const list: AdminMemberRecord[] = adminsSnap.docs.map((d) => {
        const x = d.data();
        const docEmail = normalizeEmail(String(x.email || d.id));
        return {
          uid: d.id,
          email: docEmail,
          role: x.role === 'owner' ? 'owner' : 'admin',
          status: x.status === 'Suspended' ? 'Suspended' : 'Active',
          permissions:
            x.role === 'owner'
              ? createFullOwnerPermissions()
              : sanitizePermissionsForAdmin(x.permissions),
          grantedBy: String(x.grantedBy || DEFAULT_OWNER_EMAIL),
          createdAt: formatTs(x.createdAt),
          lastLoginAt: formatTs(x.lastLoginAt),
        };
      });
      setTeamMembers(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast('error', 'Failed to load team list', msg);
    }
  }, [authRole, authUser, showToast]);

  // Firestore real-time subscriptions driven directly by AuthContext (single source of truth)
  useEffect(() => {
    if (authLoading) return;
    clearPrivateSubs();

    const user = authUser;
    if (!user) {
      setAdminSessionExpired(false);
      setIamErrorBanner(null);
      setUserName('Guest');
      setUserEmail('');
      setUserBalance(0);
      setCustomRates({});
      setApiKey('');
      setApiKeyMasked('Not generated yet');
      setOrders([]);
      setTransactions([]);
      setTickets([]);
      setProviders([]);
      setProviderApiLogs([]);
      setUsers([]);
      setPaymentProofs([]);
      setAuditLogs([]);
      setCmsRevisions([]);
      setTeamMembers([]);
      setAdminInvites([]);
      setSecurityAlerts([]);
      return;
    }

    setUserEmail(authEmail || user.email || '');
    setUserName(authDisplayName || user.email?.split('@')[0] || 'Member');

    // Optional background server ping for full-stack mode (never blocks or overrides client role)
    void apiFetch<{ iamAvailable?: boolean }>('/api/auth/session', {
      method: 'POST',
      body: JSON.stringify({ name: user.displayName || '' }),
    })
      .then((res) => {
        if (res?.iamAvailable === false) {
          setIamErrorBanner(null);
        }
      })
      .catch(() => {
        // Static hosting (Vercel) or offline server: client Firestore mode works directly
      });

    if (lastAuthAtMs > 0) {
      const authSec = Math.floor(lastAuthAtMs / 1000);
      const nowSec = Math.floor(Date.now() / 1000);
      setAdminSessionExpired(authIsAdmin && isSessionExpired(authSec, nowSec, sessionDuration));
    } else {
      setAdminSessionExpired(false);
    }

    const adminFlag = authIsAdmin;
    const resolvedRole = authRole;
    const resolvedPerms = authPermissions;

    let cancelled = false;

    const bindSubscriptions = async () => {
      if (cancelled) return;

      // Subscribe to user's own profile doc
      const uSub = onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          setUserName(String(d.name || user.displayName || 'Member'));
          setUserEmail(String(d.email || user.email || ''));
          setUserBalance(Number(d.balance || 0));
          setUserTier((d.tier as 'Standard' | 'Reseller' | 'VIP') || 'Standard');
          setUserStatus((d.status as 'Active' | 'Suspended') || 'Active');
          setCustomRates((d.customRates as Record<string, number>) || {});
          setApiKeyMasked(String(d.apiKeyMasked || 'Not generated yet'));
        },
        (err) => console.warn('[users snapshot]', err.message)
      );
      unsubsRef.current.push(uSub);

      // Orders subscription (Admin gets all, User gets own)
      const ordersQuery = adminFlag
        ? query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(200))
        : query(collection(db, 'orders'), where('userId', '==', user.uid), limit(150));
      const oSub = onSnapshot(
        ordersQuery,
        (snap) => {
          const list = snap.docs
            .map((d) => mapOrderDoc(d.id, d.data() as Record<string, unknown>, adminFlag))
            .sort((a, b) => b.id - a.id);
          setOrders(list);
        },
        (err) => console.warn('[orders snapshot]', err.message)
      );
      unsubsRef.current.push(oSub);

      // Transactions subscription (user's ledger)
      const txQuery = query(collection(db, 'transactions'), where('userId', '==', user.uid), limit(150));
      const txSub = onSnapshot(
        txQuery,
        (snap) => {
          const list: Transaction[] = snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: d.id,
                userId: String(x.userId || ''),
                userEmail: String(x.userEmail || ''),
                date: formatTs(x.createdAt),
                type: (x.type as Transaction['type']) || 'Order',
                description: String(x.description || ''),
                reason: String(x.reason || ''),
                actorEmail: String(x.actorEmail || ''),
                amount: Number(x.amount || 0),
                balanceBefore: x.balanceBefore !== undefined ? Number(x.balanceBefore) : undefined,
                balanceAfter: Number(x.balanceAfter || 0),
                method: String(x.method || 'Wallet'),
                referenceId: String(x.referenceId || ''),
              };
            })
            .sort((a, b) => b.date.localeCompare(a.date));
          setTransactions(list);
        },
        (err) => console.warn('[transactions snapshot]', err.message)
      );
      unsubsRef.current.push(txSub);

      // Payment proofs subscription
      const payQuery = adminFlag
        ? query(collection(db, 'paymentProofs'), limit(150))
        : query(collection(db, 'paymentProofs'), where('userId', '==', user.uid), limit(100));
      const pSub = onSnapshot(
        payQuery,
        (snap) => {
          const list: PaymentProof[] = snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: d.id,
                userId: String(x.userId || ''),
                userEmail: String(x.userEmail || ''),
                method: String(x.method || ''),
                amount: Number(x.amount || 0),
                referenceId: String(x.referenceId || ''),
                submittedAt: formatTs(x.createdAt),
                status: (x.status as PaymentProof['status']) || 'Pending',
                note: String(x.note || ''),
                screenshotLabel: String(x.screenshotLabel || ''),
                screenshotPreviewUrl: x.screenshotPreviewUrl ? String(x.screenshotPreviewUrl) : undefined,
                reviewedBy: x.reviewedBy ? String(x.reviewedBy) : undefined,
              };
            })
            .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
          setPaymentProofs(list);
        },
        (err) => console.warn('[paymentProofs snapshot]', err.message)
      );
      unsubsRef.current.push(pSub);

      // Tickets subscription
      const tktQuery = adminFlag
        ? query(collection(db, 'tickets'), limit(100))
        : query(collection(db, 'tickets'), where('userId', '==', user.uid), limit(50));
      const tSub = onSnapshot(
        tktQuery,
        async (snap) => {
          const items: SupportTicket[] = [];
          for (const d of snap.docs) {
            const x = d.data();
            let msgs: SupportTicket['messages'] = [];
            try {
              const msgSnap = await getDocs(query(collection(db, 'tickets', d.id, 'messages'), orderBy('createdAt', 'asc')));
              msgs = msgSnap.docs.map((m) => {
                const md = m.data();
                return {
                  id: m.id,
                  sender: (md.sender as 'user' | 'support') || 'user',
                  senderName: String(md.senderName || 'User'),
                  body: String(md.body || ''),
                  timestamp: formatTs(md.createdAt),
                };
              });
            } catch {
              msgs = [];
            }
            items.push({
              id: d.id,
              userId: String(x.userId || ''),
              userEmail: String(x.userEmail || ''),
              subject: String(x.subject || ''),
              category: (x.category as SupportTicket['category']) || 'General',
              priority: (x.priority as SupportTicket['priority']) || 'Medium',
              status: (x.status as SupportTicket['status']) || 'Open',
              updatedAt: formatTs(x.updatedAt),
              messages: msgs,
            });
          }
          setTickets(items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
        },
        (err) => console.warn('[tickets snapshot]', err.message)
      );
      unsubsRef.current.push(tSub);

      // Admin-only collections (permission & role scoped to match firestore.rules)
      if (adminFlag) {
        const usersSub = onSnapshot(
          query(collection(db, 'users'), limit(250)),
          (snap) => {
            const list: AdminUser[] = snap.docs.map((d) => {
              const x = d.data();
              return {
                id: d.id,
                name: String(x.name || ''),
                email: String(x.email || ''),
                role: (x.role as AdminRole) || 'user',
                balance: Number(x.balance || 0),
                totalSpent: Number(x.totalSpent || 0),
                ordersCount: Number(x.ordersCount || 0),
                status: (x.status as 'Active' | 'Suspended') || 'Active',
                joinedAt: formatTs(x.createdAt),
                tier: (x.tier as 'Standard' | 'Reseller' | 'VIP') || 'Standard',
                customRates: (x.customRates as Record<string, number>) || {},
                apiKeyMasked: x.apiKeyMasked ? String(x.apiKeyMasked) : undefined,
              };
            });
            setUsers(list);
          },
          (err) => console.warn('[admin users snapshot]', err.message)
        );
        unsubsRef.current.push(usersSub);

        const auditQuery =
          resolvedRole === 'owner'
            ? query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(200))
            : query(collection(db, 'auditLogs'), where('actorUid', '==', user.uid), limit(150));

        const auditSub = onSnapshot(
          auditQuery,
          (snap) => {
            const list: AuditLogEntry[] = snap.docs
              .map((d) => {
                const x = d.data();
                return {
                  id: d.id,
                  actorUid: x.actorUid ? String(x.actorUid) : undefined,
                  actorRole: (x.actorRole as AuditLogEntry['actorRole']) || 'admin',
                  timestamp: formatTs(x.createdAt),
                  actor: String(x.actorEmail || ''),
                  action: String(x.action || ''),
                  target: String(x.target || ''),
                  oldValue: x.oldValue ? String(x.oldValue) : undefined,
                  newValue: x.newValue ? String(x.newValue) : undefined,
                  ip: x.ip ? String(x.ip) : undefined,
                  detail: String(x.detail || ''),
                  severity: (x.severity as AuditLogEntry['severity']) || 'info',
                };
              })
              .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
            setAuditLogs(list);
          },
          (err) => console.warn('[admin auditLogs snapshot]', err.message)
        );
        unsubsRef.current.push(auditSub);

        if (hasAdminPermission(resolvedRole, resolvedPerms, 'manageProviders')) {
          const provSub = onSnapshot(
            query(collection(db, 'providers')),
            (snap) => {
              const keyMap = new Map<string, string>();
              const list = snap.docs
                .map((d) => {
                  const data = d.data() as Record<string, unknown>;
                  if (typeof data.apiKeyEncrypted === 'string' && data.apiKeyEncrypted) {
                    keyMap.set(d.id, data.apiKeyEncrypted);
                  }
                  return {
                    item: mapProviderDoc(d.id, data),
                    createdMs: extractTsMs(data.createdAt) || 0,
                  };
                })
                .sort((a, b) => b.createdMs - a.createdMs)
                .map((x) => x.item);
              encryptedKeysRef.current = keyMap;
              setProviders(list);
            },
            (err) => console.warn('[admin providers snapshot]', err.message)
          );
          unsubsRef.current.push(provSub);

          const logsSub = onSnapshot(
            query(collection(db, 'providerApiLogs'), orderBy('createdAt', 'desc'), limit(150)),
            (snap) => {
              const list: ProviderApiLogEntry[] = snap.docs.map((d) => {
                const x = d.data();
                return {
                  id: d.id,
                  providerId: String(x.providerId || ''),
                  providerName: String(x.providerName || ''),
                  action: String(x.action || ''),
                  status: (x.status as ProviderApiLogEntry['status']) || 'success',
                  latencyMs: Number(x.latencyMs || 0),
                  orderNumber: x.orderNumber !== undefined ? Number(x.orderNumber) : undefined,
                  error: x.error ? String(x.error) : '',
                  createdAt: formatTs(x.createdAt),
                };
              });
              setProviderApiLogs(list);
            },
            (err) => console.warn('[admin providerApiLogs snapshot]', err.message)
          );
          unsubsRef.current.push(logsSub);
        }

        if (hasAdminPermission(resolvedRole, resolvedPerms, 'manageSettings')) {
          const emailSub = onSnapshot(
            doc(db, 'settings', 'emails'),
            (snap) => {
              if (!snap.exists()) return;
              const d = snap.data();
              setEmailTemplates({
                welcome: d.welcome || DEFAULT_EMAIL_TEMPLATES.welcome,
                orderReceipt: d.orderReceipt || DEFAULT_EMAIL_TEMPLATES.orderReceipt,
                depositApproved: d.depositApproved || DEFAULT_EMAIL_TEMPLATES.depositApproved,
                adminInvite: d.adminInvite || DEFAULT_EMAIL_TEMPLATES.adminInvite,
                updatedAt: formatTs(d.updatedAt),
                updatedBy: d.updatedBy ? String(d.updatedBy) : undefined,
              });
            },
            () => {}
          );
          unsubsRef.current.push(emailSub);

          const revSub = onSnapshot(
            query(collection(db, 'cmsRevisions'), orderBy('createdAt', 'desc'), limit(25)),
            (snap) => {
              const list: CmsRevision[] = snap.docs.map((d) => {
                const x = d.data();
                return {
                  id: d.id,
                  summary: String(x.summary || 'CMS Snapshot'),
                  actorEmail: String(x.actorEmail || ''),
                  createdAt: formatTs(x.createdAt),
                  snapshot: (x.snapshot as LandingCmsConfig) || DEFAULT_CMS_CONFIG,
                };
              });
              setCmsRevisions(list);
            },
            () => {}
          );
          unsubsRef.current.push(revSub);
        }

        if (resolvedRole === 'owner') {
          const adminsSub = onSnapshot(
            query(collection(db, 'admins')),
            (snap) => {
              const list: AdminMemberRecord[] = snap.docs.map((d) => {
                const x = d.data();
                return {
                  uid: d.id,
                  email: normalizeEmail(String(x.email || d.id)),
                  role: x.role === 'owner' ? 'owner' : 'admin',
                  status: x.status === 'Suspended' ? 'Suspended' : 'Active',
                  permissions:
                    x.role === 'owner'
                      ? createFullOwnerPermissions()
                      : sanitizePermissionsForAdmin(x.permissions),
                  grantedBy: String(x.grantedBy || DEFAULT_OWNER_EMAIL),
                  createdAt: formatTs(x.createdAt),
                  lastLoginAt: formatTs(x.lastLoginAt),
                };
              });
              setTeamMembers(list);
            },
            (err) => {
              console.warn('[admins snapshot]', err.message);
            }
          );
          unsubsRef.current.push(adminsSub);

          const invitesSub = onSnapshot(
            query(collection(db, 'adminInvites')),
            (snap) => {
              const list: AdminInviteRecord[] = snap.docs.map((d) => {
                const x = d.data();
                return {
                  id: d.id,
                  email: String(x.email || ''),
                  permissions: sanitizePermissionsForAdmin(x.permissions),
                  status: (x.status as AdminInviteRecord['status']) || 'Pending',
                  invitedBy: String(x.invitedBy || ''),
                  createdAt: formatTs(x.createdAt),
                  acceptedAt: formatTs(x.acceptedAt),
                };
              });
              setAdminInvites(list);
            },
            () => {}
          );
          unsubsRef.current.push(invitesSub);

          const alertsSub = onSnapshot(
            query(collection(db, 'securityAlerts'), orderBy('createdAt', 'desc'), limit(40)),
            (snap) => {
              const list: SecurityAlertEntry[] = snap.docs.map((d) => {
                const x = d.data();
                return {
                  id: d.id,
                  type: (x.type as SecurityAlertEntry['type']) || 'unknown_admin_login',
                  emailAttempted: String(x.emailAttempted || ''),
                  ip: String(x.ip || ''),
                  userAgent: x.userAgent ? String(x.userAgent) : undefined,
                  count: Number(x.count || 1),
                  lockedUntilMs: Number(x.lockedUntilMs || 0),
                  createdAt: formatTs(x.createdAt),
                };
              });
              setSecurityAlerts(list);
            },
            () => {}
          );
          unsubsRef.current.push(alertsSub);
        }
      }
    };

    void bindSubscriptions();

    return () => {
      cancelled = true;
      clearPrivateSubs();
    };
  }, [
    apiFetch,
    authDisplayName,
    authEmail,
    authIsAdmin,
    authLoading,
    authPermissions,
    authRole,
    authUser,
    clearPrivateSubs,
    lastAuthAtMs,
    sessionDuration,
  ]);

  // -------------------------------------------------------------------------
  // Auth Actions (delegated to single AuthContext source of truth)
  // -------------------------------------------------------------------------
  const signInWithGoogle = useCallback(async () => {
    const res = await authSignInWithGoogle();
    if (res.ok) {
      showToast('success', 'Signed in with Google', 'Welcome to GhouriSmm.');
    } else if (res.error) {
      showToast('error', 'Authentication failed', res.error);
    }
    return res;
  }, [authSignInWithGoogle, showToast]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const res = await authSignInWithEmail(email, password);
      if (res.ok) {
        showToast('success', 'Signed in', 'Welcome back to your workspace.');
      }
      return res;
    },
    [authSignInWithEmail, showToast]
  );

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const res = await authSignUpWithEmail(name, email, password);
      if (res.ok) {
        showToast('success', 'Account created', 'Verification email sent. Please verify your email.');
      }
      return res;
    },
    [authSignUpWithEmail, showToast]
  );

  const sendPasswordReset = useCallback(
    async (email: string) => authSendPasswordReset(email),
    [authSendPasswordReset]
  );

  const updatePasswordAction = useCallback(
    async (newPassword: string) => {
      const res = await authUpdatePasswordAction(newPassword);
      if (res.ok) {
        showToast('success', 'Password updated');
      }
      return res;
    },
    [authUpdatePasswordAction, showToast]
  );

  const logoutUser = useCallback(async () => {
    clearPrivateSubs();
    await authLogout();
    setAdminSessionExpired(false);
    setIamErrorBanner(null);
    setUserName('Guest');
    setUserEmail('');
    setUserBalance(0);
    setCustomRates({});
    setApiKey('');
    setApiKeyMasked('Not generated yet');
    setOrders([]);
    setTransactions([]);
    setTickets([]);
    setProviders([]);
    setProviderApiLogs([]);
    setUsers([]);
    setPaymentProofs([]);
    setAuditLogs([]);
    setCmsRevisions([]);
    setTeamMembers([]);
    setAdminInvites([]);
    setSecurityAlerts([]);
    showToast('info', 'Signed out', 'Your session has been closed.');
  }, [authLogout, clearPrivateSubs, showToast]);

  // -------------------------------------------------------------------------
  // User Order, Payment, Ticket, API Key Actions
  // -------------------------------------------------------------------------
  const placeOrder = useCallback(
    async (
      serviceId: number | string,
      link: string,
      quantity: number,
      options?: { comments?: string; runs?: number; interval?: number; idempotencyKey?: string }
    ) => {
      try {
        const res = await apiFetch<{
          orderNumber: number;
          status: OrderStatus;
          charge: number;
          errorMessage?: string;
        }>('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            serviceId,
            link,
            quantity,
            comments: options?.comments,
            runs: options?.runs,
            interval: options?.interval,
            idempotencyKey: options?.idempotencyKey,
          }),
        });
        if (res.status === 'Pending - Awaiting Stock') {
          showToast(
            'warning',
            `Order #${res.orderNumber} queued`,
            `$${res.charge.toFixed(2)} reserved. Waiting for provider fulfillment queue.`
          );
        } else if (res.status === 'Needs Review') {
          showToast(
            'warning',
            `Order #${res.orderNumber} under review`,
            'Our team is verifying delivery status with upstream.'
          );
        } else {
          showToast('success', `Order #${res.orderNumber} placed`, `$${res.charge.toFixed(2)} charged from wallet.`);
        }
        return { ok: true, orderId: res.orderNumber, status: res.status };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to place order.';
        showToast('error', 'Order failed', msg);
        return { ok: false, error: msg };
      }
    },
    [apiFetch, showToast]
  );

  const refillOrder = useCallback(
    async (orderDocId: string) => {
      try {
        await apiFetch(`/api/orders/${orderDocId}/refill`, { method: 'POST' });
        showToast('info', 'Refill requested', 'Provider refill signal dispatched.');
      } catch (err) {
        showToast('error', 'Refill failed', err instanceof Error ? err.message : 'Error');
      }
    },
    [apiFetch, showToast]
  );

  const cancelOrder = useCallback(
    async (orderDocId: string) => {
      try {
        const res = await apiFetch<{ refunded: number }>(`/api/orders/${orderDocId}/cancel`, { method: 'POST' });
        showToast('info', 'Order canceled', `Refunded $${res.refunded.toFixed(2)} to your wallet.`);
      } catch (err) {
        showToast('error', 'Cancel failed', err instanceof Error ? err.message : 'Error');
      }
    },
    [apiFetch, showToast]
  );

  const submitManualPayment = useCallback(
    async (
      method: string,
      amount: number,
      referenceId: string,
      note: string,
      screenshotLabel: string,
      screenshotPreviewUrl?: string
    ) => {
      if (!firebaseUser) {
        return { ok: false, error: 'You must be signed in to submit a payment proof.' };
      }
      try {
        await apiFetch('/api/payments/proof', {
          method: 'POST',
          body: JSON.stringify({
            method,
            amount,
            referenceId,
            note,
            screenshotLabel,
            screenshotPreviewUrl,
          }),
        });
        showToast('success', 'Payment proof submitted', `Reference ${referenceId} queued for admin review.`);
        return { ok: true };
      } catch (apiErr) {
        try {
          const proofRef = doc(collection(db, 'paymentProofs'));
          await setDoc(proofRef, {
            id: proofRef.id,
            userId: firebaseUser.uid,
            userEmail: firebaseUser.email || userEmail || '',
            method: method.trim(),
            amount: Math.round(amount * 100) / 100,
            referenceId: referenceId.trim(),
            note: (note || 'Manual wallet top-up proof.').trim(),
            screenshotLabel: (screenshotLabel || 'receipt').trim(),
            screenshotPreviewUrl: screenshotPreviewUrl || '',
            status: 'Pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          showToast('success', 'Payment proof submitted', `Reference ${referenceId} queued for admin review.`);
          return { ok: true };
        } catch (fsErr) {
          const msg =
            fsErr instanceof Error
              ? fsErr.message
              : apiErr instanceof Error
                ? apiErr.message
                : 'Submission failed.';
          showToast('error', 'Submission failed', msg);
          return { ok: false, error: msg };
        }
      }
    },
    [apiFetch, firebaseUser, showToast, userEmail]
  );

  const createTicket = useCallback(
    async (subject: string, category: SupportTicket['category'], priority: TicketPriority, message: string) => {
      if (!firebaseUser) return;
      const ticketRef = doc(collection(db, 'tickets'));
      const msgRef = doc(collection(db, 'tickets', ticketRef.id, 'messages'));
      try {
        await setDoc(ticketRef, {
          id: ticketRef.id,
          userId: firebaseUser.uid,
          userEmail: firebaseUser.email || userEmail,
          subject: subject.trim(),
          category,
          priority,
          status: 'Open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(msgRef, {
          id: msgRef.id,
          ticketId: ticketRef.id,
          senderId: firebaseUser.uid,
          sender: 'user',
          senderName: userName,
          body: message.trim(),
          createdAt: serverTimestamp(),
        });
        showToast('success', 'Support ticket created', 'Our desk will reply shortly.');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tickets/${ticketRef.id}`);
      }
    },
    [firebaseUser, showToast, userEmail, userName]
  );

  const replyToTicket = useCallback(
    async (ticketId: string, body: string, sender: 'user' | 'support') => {
      if (!firebaseUser || !body.trim()) return;
      const msgRef = doc(collection(db, 'tickets', ticketId, 'messages'));
      try {
        await setDoc(msgRef, {
          id: msgRef.id,
          ticketId,
          senderId: firebaseUser.uid,
          sender,
          senderName: sender === 'support' ? `Admin · ${userName}` : userName,
          body: body.trim(),
          createdAt: serverTimestamp(),
        });
        if (sender === 'support') {
          await updateDoc(doc(db, 'tickets', ticketId), {
            status: 'Answered',
            updatedAt: serverTimestamp(),
          });
        }
        showToast('success', 'Reply posted');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tickets/${ticketId}/messages`);
      }
    },
    [firebaseUser, showToast, userName]
  );

  const updateTicketStatus = useCallback(
    async (ticketId: string, status: SupportTicket['status']) => {
      try {
        await updateDoc(doc(db, 'tickets', ticketId), {
          status,
          updatedAt: serverTimestamp(),
        });
        showToast('info', `Ticket marked ${status}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tickets/${ticketId}`);
      }
    },
    [showToast]
  );

  const regenerateApiKey = useCallback(async () => {
    try {
      const res = await apiFetch<{ apiKey: string; apiKeyMasked: string }>('/api/user/api-key', {
        method: 'POST',
      });
      setApiKey(res.apiKey);
      setApiKeyMasked(res.apiKeyMasked);
      showToast('warning', 'API key generated', 'Copy and store your new secret key now.');
      return res.apiKey;
    } catch (err) {
      showToast('error', 'Failed to generate API key', err instanceof Error ? err.message : 'Error');
      return null;
    }
  }, [apiFetch, showToast]);

  const updateUserProfile = useCallback(
    async (name: string) => {
      if (!firebaseUser || !name.trim()) return;
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          name: name.trim(),
          updatedAt: serverTimestamp(),
        });
        await updateProfile(firebaseUser, { displayName: name.trim() }).catch(() => {});
        showToast('success', 'Profile saved');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, showToast]
  );

  // -------------------------------------------------------------------------
  // Admin Operations (Provider Gateway + Firestore Verified)
  // -------------------------------------------------------------------------
  const testDraftProvider = useCallback(
    async (payload: {
      providerId?: string;
      name?: string;
      apiUrl: string;
      apiKey?: string;
      lowBalanceThreshold?: number;
    }) => {
      try {
        const encryptedFromStore =
          payload.providerId && !payload.apiKey?.trim()
            ? encryptedKeysRef.current.get(payload.providerId)
            : undefined;
        const res = await apiFetch<{
          ok: true;
          balance: number;
          currency: string;
          latencyMs: number;
          lowBalanceAlert?: boolean;
          status?: ProviderConfig['status'];
          resolvedApiUrl?: string;
          suggestedApiUrl?: string;
          error?: string;
        }>('/api/provider-gateway/test', {
          method: 'POST',
          body: JSON.stringify({
            providerId: payload.providerId,
            providerName: payload.name || 'Provider',
            apiUrl: payload.apiUrl,
            apiKey: payload.apiKey?.trim() || undefined,
            apiKeyEncrypted: encryptedFromStore,
            lowBalanceThreshold: payload.lowBalanceThreshold ?? 10,
          }),
        });
        return res;
      } catch (err) {
        return {
          ok: false as const,
          error: err instanceof Error ? err.message : 'Connection test failed.',
        };
      }
    },
    [apiFetch]
  );

  const testProviderConnection = useCallback(
    async (providerId: string) => {
      const prov = providers.find((p) => p.id === providerId);
      const apiKeyEncrypted = encryptedKeysRef.current.get(providerId);
      if (!prov) {
        const msg = 'Provider not found in workspace.';
        showToast('error', 'Provider test failed', msg);
        return { ok: false, error: msg };
      }

      try {
        const res = await apiFetch<{
          ok: boolean;
          balance: number;
          currency: string;
          latencyMs: number;
          lowBalanceAlert?: boolean;
          status?: ProviderConfig['status'];
          resolvedApiUrl?: string;
          suggestedApiUrl?: string;
        }>('/api/provider-gateway/test', {
          method: 'POST',
          body: JSON.stringify({
            providerId,
            providerName: prov.name,
            apiUrl: prov.apiUrl,
            apiKeyEncrypted,
            lowBalanceThreshold: prov.lowBalanceThreshold ?? 10,
          }),
        });

        const nextStatus: ProviderConfig['status'] =
          res.status || (res.latencyMs > 1500 ? 'Degraded' : 'Connected');
        const nextAlert = res.balance < (prov.lowBalanceThreshold ?? 10);
        const nextUrl = res.suggestedApiUrl || (res.resolvedApiUrl && res.resolvedApiUrl !== prov.apiUrl ? res.resolvedApiUrl : undefined);

        await updateDoc(doc(db, 'providers', providerId), {
          balance: res.balance,
          currency: res.currency,
          latencyMs: res.latencyMs,
          lowBalanceAlert: nextAlert,
          status: nextStatus,
          lastError: '',
          ...(nextUrl ? { apiUrl: nextUrl } : {}),
          lastSyncedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});

        showToast(
          'success',
          'Connection verified',
          `Balance: ${res.balance} ${res.currency} (${res.latencyMs}ms)`
        );
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Connection failed';
        await updateDoc(doc(db, 'providers', providerId), {
          status: 'Disconnected',
          lastError: msg.slice(0, 300),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        showToast('error', 'Provider test failed', msg);
        return { ok: false, error: msg };
      }
    },
    [apiFetch, providers, showToast]
  );

  const addProvider = useCallback(
    async (payload: {
      name: string;
      apiUrl: string;
      apiKey: string;
      note?: string;
      enabled?: boolean;
      lowBalanceThreshold?: number;
    }) => {
      try {
        const enc = await apiFetch<{
          ok: boolean;
          apiUrl: string;
          apiKeyEncrypted: string;
          apiKeyMasked: string;
        }>('/api/provider-gateway/encrypt', {
          method: 'POST',
          body: JSON.stringify({
            apiUrl: payload.apiUrl,
            apiKey: payload.apiKey,
          }),
        });

        const ref = doc(collection(db, 'providers'));
        const threshold = Math.max(0, Number(payload.lowBalanceThreshold ?? 10) || 0);

        // Immediately test live connection so newly added providers show Connected & live balance right away
        let initialStatus: ProviderConfig['status'] = 'Disconnected';
        let initialBalance = 0;
        let initialCurrency = 'USD';
        let initialLatency = 0;
        let initialLowAlert = true;
        let initialError = '';
        let resolvedApiUrl = enc.apiUrl;

        const probe = await testDraftProvider({
          name: payload.name,
          apiUrl: enc.apiUrl,
          apiKey: payload.apiKey,
          lowBalanceThreshold: threshold,
        });
        if (probe.ok && probe.balance !== undefined) {
          initialLatency = probe.latencyMs || 0;
          initialStatus = initialLatency > 1500 ? 'Degraded' : 'Connected';
          initialBalance = probe.balance;
          initialCurrency = probe.currency || 'USD';
          initialLowAlert = probe.balance < threshold;
          if (probe.suggestedApiUrl) {
            resolvedApiUrl = probe.suggestedApiUrl;
          }
        } else if (probe.error) {
          initialError = probe.error.slice(0, 300);
        }

        encryptedKeysRef.current.set(ref.id, enc.apiKeyEncrypted);
        await setDoc(ref, {
          id: ref.id,
          name: payload.name.trim(),
          apiUrl: resolvedApiUrl,
          apiKeyEncrypted: enc.apiKeyEncrypted,
          apiKeyMasked: enc.apiKeyMasked,
          adapterType: 'smm_v2',
          note: (payload.note || '').trim(),
          enabled: payload.enabled !== false,
          balance: initialBalance,
          currency: initialCurrency,
          lowBalanceThreshold: threshold,
          lowBalanceAlert: initialLowAlert,
          servicesCount: 0,
          status: initialStatus,
          latencyMs: initialLatency,
          lastError: initialError,
          ...(probe.ok ? { lastSyncedAt: serverTimestamp() } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (probe.ok) {
          showToast(
            'success',
            'Provider connected & saved',
            `${payload.name} live balance: ${initialBalance} ${initialCurrency} (${initialLatency}ms).`
          );
        } else {
          showToast(
            'warning',
            'Provider saved (check connection)',
            initialError || 'Saved encrypted credentials, but initial test failed.'
          );
        }
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error';
        showToast('error', 'Failed to add provider', msg);
        return { ok: false, error: msg };
      }
    },
    [apiFetch, showToast, testDraftProvider]
  );

  const updateProvider = useCallback(
    async (
      providerId: string,
      payload: {
        name?: string;
        apiUrl?: string;
        apiKey?: string;
        note?: string;
        enabled?: boolean;
        lowBalanceThreshold?: number;
      }
    ) => {
      try {
        const current = providers.find((p) => p.id === providerId);
        const updates: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (payload.name !== undefined) updates.name = payload.name.trim();
        if (payload.note !== undefined) updates.note = payload.note.trim();
        if (payload.enabled !== undefined) updates.enabled = payload.enabled;
        if (payload.lowBalanceThreshold !== undefined) {
          updates.lowBalanceThreshold = payload.lowBalanceThreshold;
          updates.lowBalanceAlert = Number(current?.balance || 0) < payload.lowBalanceThreshold;
        }

        if (payload.apiUrl !== undefined || payload.apiKey?.trim()) {
          const enc = await apiFetch<{
            ok: boolean;
            apiUrl: string;
            apiKeyEncrypted?: string;
            apiKeyMasked?: string;
          }>('/api/provider-gateway/encrypt', {
            method: 'POST',
            body: JSON.stringify({
              apiUrl: payload.apiUrl ?? current?.apiUrl ?? '',
              apiKey: payload.apiKey?.trim() || undefined,
            }),
          });
          updates.apiUrl = enc.apiUrl;
          if (enc.apiKeyEncrypted && enc.apiKeyMasked) {
            updates.apiKeyEncrypted = enc.apiKeyEncrypted;
            updates.apiKeyMasked = enc.apiKeyMasked;
            encryptedKeysRef.current.set(providerId, enc.apiKeyEncrypted);
          }
          updates.lastError = '';
        }

        await updateDoc(doc(db, 'providers', providerId), updates);
        showToast('success', 'Provider updated');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error';
        showToast('error', 'Update failed', msg);
        return { ok: false, error: msg };
      }
    },
    [apiFetch, providers, showToast]
  );

  const deleteProvider = useCallback(
    async (providerId: string) => {
      try {
        await deleteDoc(doc(db, 'providers', providerId));
        encryptedKeysRef.current.delete(providerId);
        showToast('warning', 'Provider deleted');
        return true;
      } catch (err) {
        showToast('error', 'Delete failed', err instanceof Error ? err.message : 'Error');
        return false;
      }
    },
    [showToast]
  );

  const fetchProviderRawServices = useCallback(
    async (providerId: string) => {
      const prov = providers.find((p) => p.id === providerId);
      const apiKeyEncrypted = encryptedKeysRef.current.get(providerId);
      if (!prov) {
        throw new Error('Selected provider was not found.');
      }
      if (!apiKeyEncrypted) {
        throw new Error('Encrypted API key not loaded yet. Click Refresh or edit and re-save this provider.');
      }

      const res = await apiFetch<{ services: ProviderRawService[]; total?: number }>(
        '/api/provider-gateway/services',
        {
          method: 'POST',
          body: JSON.stringify({
            providerId,
            providerName: prov.name,
            apiUrl: prov.apiUrl,
            apiKeyEncrypted,
          }),
        }
      );

      const importedByProvSvcId = new Map<string, SmmService>();
      for (const svc of services) {
        if (svc.providerId === providerId && svc.providerServiceId) {
          importedByProvSvcId.set(svc.providerServiceId, svc);
        }
      }

      const enriched = (res.services || []).map((raw) => {
        const existing = importedByProvSvcId.get(raw.providerServiceId);
        const prevRate = existing ? existing.providerRatePer1000 : raw.providerRatePer1000;
        const changed = existing ? detectPriceChange(prevRate, raw.providerRatePer1000) : false;
        return {
          ...raw,
          providerName: prov.name,
          previousProviderRate: prevRate,
          priceChanged: changed,
        };
      });

      await updateDoc(doc(db, 'providers', providerId), {
        status: 'Connected',
        lastError: '',
        lastSyncedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});

      return enriched;
    },
    [apiFetch, providers, services]
  );

  const importSelectedServices = useCallback(
    async (
      providerId: string,
      items: Array<{
        providerServiceId: string;
        name: string;
        category: string;
        serviceType: ServiceType;
        description: string;
        providerRatePer1000?: number;
        marginPercent: number;
        min: number;
        max: number;
        refill?: boolean;
        dripFeed?: boolean;
        cancel?: boolean;
        enabled: boolean;
      }>
    ) => {
      try {
        const prov = providers.find((p) => p.id === providerId);
        const provName = (prov?.name || 'Provider').trim().slice(0, 120) || 'Provider';

        const existingByDocId = new Map<string, SmmService>();
        let maxDisplayId = 1000;
        let maxSortOrder = 0;
        for (const s of services) {
          if (s.docId) existingByDocId.set(s.docId, s);
          maxDisplayId = Math.max(maxDisplayId, Number(s.id) || 1000);
          maxSortOrder = Math.max(maxSortOrder, Number(s.sortOrder) || 0);
        }

        const VALID_TYPES: ServiceType[] = ['Default', 'Package', 'Custom Comments', 'Drip-feed'];
        let importedCount = 0;

        for (let i = 0; i < items.length; i += 400) {
          const chunk = items.slice(i, i + 400);
          const batch = writeBatch(db);

          for (const item of chunk) {
            const rawDocId = `${providerId}_${item.providerServiceId}`
              .replace(/[^a-zA-Z0-9_-]/g, '_')
              .slice(0, 128);
            const existing = existingByDocId.get(rawDocId);
            if (!existing) {
              maxDisplayId += 1;
              maxSortOrder += 1;
            }

            const providerRate = Math.max(0, Number(item.providerRatePer1000 ?? existing?.providerRatePer1000 ?? 0));
            const safeMargin = Math.min(10000, Math.max(0, Number(item.marginPercent) || 0));
            const sellRate = computeResellerPrice(providerRate, safeMargin);
            const safeMin = Math.max(1, Math.floor(Number(item.min) || 1));
            const safeMax = Math.max(safeMin, Math.floor(Number(item.max) || safeMin));
            const safeType: ServiceType = VALID_TYPES.includes(item.serviceType) ? item.serviceType : 'Default';
            const safeCategory = (item.category || 'General').trim().slice(0, 80) || 'General';
            const safeName = (item.name || `Service #${item.providerServiceId}`).trim().slice(0, 240);

            batch.set(
              doc(db, 'services', rawDocId),
              {
                id: rawDocId,
                displayId: existing ? existing.id : maxDisplayId,
                providerId: providerId.slice(0, 128),
                providerName: provName,
                providerServiceId: String(item.providerServiceId).trim().slice(0, 64),
                isManual: false,
                category: safeCategory,
                serviceType: safeType,
                name: safeName,
                description: (item.description || '').trim().slice(0, 1000),
                providerRatePer1000: providerRate,
                previousProviderRate: providerRate,
                priceChanged: false,
                lossRisk: isServiceLossRisk(sellRate, providerRate),
                marginPercent: safeMargin,
                ratePer1000: sellRate,
                min: safeMin,
                max: safeMax,
                avgTime: '15 mins',
                refill: item.refill !== undefined ? Boolean(item.refill) : Boolean(existing?.refill),
                dripFeed: item.dripFeed !== undefined ? Boolean(item.dripFeed) : Boolean(existing?.dripFeed),
                cancel: item.cancel !== undefined ? Boolean(item.cancel) : Boolean(existing?.cancel),
                enabled: item.enabled !== false,
                sortOrder: existing ? Number(existing.sortOrder || maxSortOrder) : maxSortOrder,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
            importedCount += 1;
          }

          await batch.commit();
        }

        const totalImportedForProv = new Set([
          ...services.filter((s) => s.providerId === providerId && s.docId).map((s) => s.docId as string),
          ...items.map((item) =>
            `${providerId}_${item.providerServiceId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128)
          ),
        ]).size;

        await updateDoc(doc(db, 'providers', providerId), {
          servicesCount: totalImportedForProv,
          updatedAt: serverTimestamp(),
        }).catch(() => {});

        showToast('success', 'Services imported', `Imported ${importedCount} services to storefront catalog.`);
        return true;
      } catch (err) {
        showToast('error', 'Import failed', err instanceof Error ? err.message : 'Error');
        return false;
      }
    },
    [providers, services, showToast]
  );

  const syncAllServicePrices = useCallback(async () => {
    try {
      const enabledProviders = providers.filter(
        (p) => p.enabled && encryptedKeysRef.current.has(p.id)
      );
      if (enabledProviders.length === 0) {
        showToast('warning', 'No connected providers', 'Add and connect an active provider first.');
        return;
      }

      let checkedProviders = 0;
      let changedCount = 0;
      const updates: Array<{ docId: string; patch: Record<string, unknown> }> = [];

      for (const prov of enabledProviders) {
        const apiKeyEncrypted = encryptedKeysRef.current.get(prov.id);
        if (!apiKeyEncrypted) continue;
        try {
          const res = await apiFetch<{ services: ProviderRawService[] }>('/api/provider-gateway/services', {
            method: 'POST',
            body: JSON.stringify({
              providerId: prov.id,
              providerName: prov.name,
              apiUrl: prov.apiUrl,
              apiKeyEncrypted,
            }),
          });
          checkedProviders += 1;

          const upstreamMap = new Map<string, ProviderRawService>();
          for (const raw of res.services || []) {
            upstreamMap.set(raw.providerServiceId, raw);
          }

          const linkedServices = services.filter((s) => s.providerId === prov.id && !s.isManual && s.docId);
          for (const svc of linkedServices) {
            const upstream = svc.providerServiceId ? upstreamMap.get(svc.providerServiceId) : undefined;
            if (!upstream) {
              if (!svc.providerUnavailable) {
                updates.push({
                  docId: svc.docId!,
                  patch: {
                    providerUnavailable: true,
                    updatedAt: serverTimestamp(),
                  },
                });
              }
              continue;
            }

            const prevRate = svc.providerRatePer1000;
            const nextRate = upstream.providerRatePer1000;
            const rateChanged = detectPriceChange(prevRate, nextRate);
            const autoAdjust = Boolean(siteSettings.autoAdjustPriceOnRateIncrease && rateChanged && nextRate > prevRate);
            const nextSell = autoAdjust ? computeResellerPrice(nextRate, svc.marginPercent) : svc.ratePer1000;
            const nextLossRisk = isServiceLossRisk(nextSell, nextRate);

            if (rateChanged || svc.providerUnavailable || nextLossRisk !== Boolean(svc.lossRisk)) {
              if (rateChanged) changedCount += 1;
              updates.push({
                docId: svc.docId!,
                patch: {
                  previousProviderRate: prevRate,
                  providerRatePer1000: nextRate,
                  ratePer1000: nextSell,
                  priceChanged: rateChanged && !autoAdjust,
                  lossRisk: nextLossRisk,
                  providerUnavailable: false,
                  updatedAt: serverTimestamp(),
                },
              });
            }
          }

          await updateDoc(doc(db, 'providers', prov.id), {
            status: 'Connected',
            lastError: '',
            lastSyncedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        } catch {
          // Continue syncing remaining providers
        }
      }

      for (let i = 0; i < updates.length; i += 400) {
        const batch = writeBatch(db);
        for (const u of updates.slice(i, i + 400)) {
          batch.update(doc(db, 'services', u.docId), u.patch);
        }
        await batch.commit();
      }

      showToast(
        changedCount > 0 ? 'warning' : 'success',
        'Price sync complete',
        `Checked ${checkedProviders} providers · ${changedCount} price changes flagged.`
      );
    } catch (err) {
      showToast('error', 'Sync failed', err instanceof Error ? err.message : 'Error');
    }
  }, [apiFetch, providers, services, showToast, siteSettings.autoAdjustPriceOnRateIncrease]);

  const seedInitialCatalog = useCallback(async () => {
    try {
      const batch = writeBatch(db);
      INITIAL_SERVICES.forEach((s, idx) => {
        const id = `seed_${s.id}`;
        batch.set(doc(db, 'services', id), {
          id,
          displayId: s.id,
          providerId: 'seed_local',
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
          lossRisk: false,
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
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      showToast('success', 'Starter catalog seeded', `Added ${INITIAL_SERVICES.length} services to Firestore.`);
    } catch (err) {
      showToast('error', 'Seed failed', err instanceof Error ? err.message : 'Error');
    }
  }, [showToast]);

  const updateServiceDetails = useCallback(
    async (
      docId: string,
      updates: Partial<
        Pick<
          SmmService,
          | 'name'
          | 'category'
          | 'description'
          | 'marginPercent'
          | 'ratePer1000'
          | 'min'
          | 'max'
          | 'enabled'
          | 'sortOrder'
          | 'serviceType'
          | 'refill'
          | 'cancel'
          | 'backupProviderId'
          | 'backupProviderServiceId'
          | 'backupProviderRatePer1000'
        >
      >
    ) => {
      try {
        await updateDoc(doc(db, 'services', docId), {
          ...updates,
          updatedAt: serverTimestamp(),
        });
        showToast('success', 'Service updated');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast('error', 'Update failed', msg);
      }
    },
    [showToast]
  );

  const bulkServicesAction = useCallback(
    async (
      serviceDocIds: string[],
      action: 'enable' | 'disable' | 'delete' | 'category' | 'margin' | 'applySyncedPrices' | 'reorder',
      extra?: { category?: string; marginPercent?: number }
    ) => {
      try {
        await apiFetch('/api/admin/services/bulk', {
          method: 'POST',
          body: JSON.stringify({
            serviceIds: serviceDocIds,
            action,
            category: extra?.category,
            marginPercent: extra?.marginPercent,
          }),
        });
        showToast('success', 'Bulk action applied', `Updated ${serviceDocIds.length} services.`);
      } catch {
        try {
          const batch = writeBatch(db);
          serviceDocIds.forEach((id, idx) => {
            const ref = doc(db, 'services', id);
            if (action === 'enable') batch.update(ref, { enabled: true, updatedAt: serverTimestamp() });
            else if (action === 'disable') batch.update(ref, { enabled: false, updatedAt: serverTimestamp() });
            else if (action === 'delete') batch.delete(ref);
            else if (action === 'category' && extra?.category)
              batch.update(ref, { category: extra.category, updatedAt: serverTimestamp() });
            else if (action === 'reorder')
              batch.update(ref, { sortOrder: idx + 1, updatedAt: serverTimestamp() });
          });
          await batch.commit();
          showToast('success', 'Bulk action applied', `Updated ${serviceDocIds.length} services.`);
        } catch (err2) {
          showToast('error', 'Bulk action failed', err2 instanceof Error ? err2.message : String(err2));
        }
      }
    },
    [apiFetch, showToast]
  );

  const createManualService = useCallback(
    async (payload: {
      name: string;
      category: string;
      serviceType: ServiceType;
      description: string;
      ratePer1000: number;
      min: number;
      max: number;
      avgTime: string;
      refill: boolean;
      dripFeed: boolean;
      cancel: boolean;
      enabled: boolean;
    }) => {
      try {
        const id = `svc_man_${Date.now()}`;
        const maxDisplay = services.reduce((m, s) => Math.max(m, s.id || 1000), 1000);
        await setDoc(doc(db, 'services', id), {
          id,
          displayId: maxDisplay + 1,
          providerId: 'manual',
          providerName: 'Manual Fulfillment',
          providerServiceId: `manual_${maxDisplay + 1}`,
          isManual: true,
          category: payload.category,
          serviceType: payload.serviceType,
          name: payload.name.trim(),
          description: payload.description.trim(),
          providerRatePer1000: payload.ratePer1000,
          marginPercent: 0,
          ratePer1000: payload.ratePer1000,
          min: payload.min,
          max: payload.max,
          avgTime: payload.avgTime || '15 mins',
          refill: payload.refill,
          dripFeed: payload.dripFeed,
          cancel: payload.cancel,
          enabled: payload.enabled,
          sortOrder: services.length + 1,
          updatedAt: serverTimestamp(),
        });
        showToast('success', 'Manual service created', `${payload.name} added to catalog.`);
        return true;
      } catch (err) {
        showToast('error', 'Failed to create manual service', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [services, showToast]
  );

  const deleteService = useCallback(
    async (docId: string) => {
      try {
        await deleteDoc(doc(db, 'services', docId));
        showToast('warning', 'Service deleted');
        return true;
      } catch (err) {
        showToast('error', 'Delete failed', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [showToast]
  );

  const reorderServices = useCallback(
    async (orderedDocIds: string[]) => {
      if (orderedDocIds.length === 0) return false;
      try {
        const batch = writeBatch(db);
        orderedDocIds.forEach((id, index) => {
          batch.update(doc(db, 'services', id), { sortOrder: index + 1, updatedAt: serverTimestamp() });
        });
        await batch.commit();
        showToast('success', 'Service order saved');
        return true;
      } catch (err) {
        showToast('error', 'Reorder failed', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [showToast]
  );

  const createCategory = useCallback(
    async (payload: {
      id?: string;
      name: string;
      icon: string;
      defaultMarginPercent: number;
      enabled: boolean;
      sortOrder?: number;
    }) => {
      try {
        const slug = payload.name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `cat-${Date.now()}`;
        const id = payload.id || slug.replace(/-/g, '_');
        await setDoc(
          doc(db, 'categories', id),
          {
            id,
            name: payload.name.trim(),
            slug,
            icon: payload.icon || 'Layers',
            sortOrder: payload.sortOrder ?? categories.length + 1,
            defaultMarginPercent: Number(payload.defaultMarginPercent || 0),
            enabled: payload.enabled !== false,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        showToast('success', payload.id ? 'Category updated' : 'Category created');
        return true;
      } catch (err) {
        showToast('error', 'Category save failed', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [categories.length, showToast]
  );

  const reorderCategories = useCallback(
    async (orderedIds: string[]) => {
      if (orderedIds.length === 0) return false;
      try {
        const batch = writeBatch(db);
        orderedIds.forEach((id, index) => {
          batch.update(doc(db, 'categories', id), { sortOrder: index + 1, updatedAt: serverTimestamp() });
        });
        await batch.commit();
        showToast('success', 'Category order updated');
        return true;
      } catch (err) {
        showToast('error', 'Category reorder failed', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [showToast]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      try {
        await deleteDoc(doc(db, 'categories', id));
        showToast('warning', 'Category deleted');
        return true;
      } catch (err) {
        showToast('error', 'Category delete failed', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [showToast]
  );

  const syncOrdersNow = useCallback(async () => {
    try {
      const res = await apiFetch<{ checked: number; updated: number; refunded: number }>(
        '/api/admin/orders/sync',
        { method: 'POST' }
      );
      showToast('success', 'Orders synced', `Checked ${res.checked} active · ${res.updated} updated · ${res.refunded} refunded.`);
    } catch {
      try {
        const activeOrders = orders.filter(
          (o) =>
            o.docId &&
            o.providerOrderId &&
            ['Pending', 'Processing', 'In Progress'].includes(o.status) &&
            (o.activeProviderId || o.providerId) &&
            (o.activeProviderId || o.providerId) !== 'manual'
        );
        let updated = 0;
        const grouped = new Map<string, SmmOrder[]>();
        for (const o of activeOrders) {
          const pid = o.activeProviderId || o.providerId || '';
          const arr = grouped.get(pid) || [];
          arr.push(o);
          grouped.set(pid, arr);
        }
        for (const [pid, list] of grouped.entries()) {
          const prov = providers.find((p) => p.id === pid);
          const enc = encryptedKeysRef.current.get(pid);
          if (!prov || !enc) continue;
          const statusRes = await apiFetch<{
            statuses: Record<string, { status: OrderStatus; startCount: number; remains: number; charge?: number }>;
          }>('/api/provider-gateway/status', {
            method: 'POST',
            body: JSON.stringify({
              providerId: pid,
              apiUrl: prov.apiUrl,
              apiKeyEncrypted: enc,
              providerOrderIds: list.map((x) => x.providerOrderId),
            }),
          });
          for (const ord of list) {
            const st = statusRes.statuses?.[ord.providerOrderId];
            if (!st || !ord.docId) continue;
            const mapped = mapUpstreamOrderStatus(st.status);
            await updateDoc(doc(db, 'orders', ord.docId), {
              status: mapped,
              startCount: st.startCount,
              remains: mapped === 'Completed' ? 0 : st.remains,
              ...(st.charge !== undefined ? { providerActualCharge: roundCurrency(st.charge, 4) } : {}),
              updatedAt: serverTimestamp(),
            });
            updated += 1;
          }
        }
        showToast('success', 'Orders synced via gateway', `Checked ${activeOrders.length} active · ${updated} updated.`);
      } catch (err2) {
        showToast('error', 'Order sync failed', err2 instanceof Error ? err2.message : 'Error');
      }
    }
  }, [apiFetch, orders, providers, showToast]);

  const updateOrderStatus = useCallback(
    async (orderDocId: string, status: OrderStatus) => {
      try {
        await apiFetch(`/api/admin/orders/${orderDocId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
        showToast('info', 'Order status updated', `Set to ${status}.`);
      } catch {
        try {
          await updateDoc(doc(db, 'orders', orderDocId), {
            status,
            updatedAt: serverTimestamp(),
          });
          showToast('info', 'Order status updated', `Set to ${status}.`);
        } catch (err) {
          showToast('error', 'Update failed', err instanceof Error ? err.message : String(err));
        }
      }
    },
    [apiFetch, showToast]
  );

  const processPendingOrders = useCallback(
    async (providerId?: string) => {
      try {
        const res = await apiFetch<{
          checked: number;
          dispatched: number;
          reEnabledServices: number;
        }>('/api/admin/providers/process-pending', {
          method: 'POST',
          body: JSON.stringify(providerId ? { providerId } : {}),
        });
        await refreshProviders();
        showToast(
          res.dispatched > 0 ? 'success' : 'info',
          'Pending orders processed',
          `Checked ${res.checked} awaiting stock · ${res.dispatched} dispatched · ${res.reEnabledServices} services re-enabled.`
        );
        return res;
      } catch (err) {
        showToast('error', 'Process pending failed', err instanceof Error ? err.message : 'Error');
        return null;
      }
    },
    [apiFetch, refreshProviders, showToast]
  );

  const resendFailedOrder = useCallback(
    async (orderDocId: string) => {
      try {
        const res = await apiFetch<{ status: OrderStatus; providerOrderId: string }>(
          `/api/admin/orders/${orderDocId}/resend`,
          { method: 'POST' }
        );
        showToast(
          res.status === 'Failed' ? 'warning' : 'success',
          `Retry result: ${res.status}`,
          res.providerOrderId ? `Provider ID: ${res.providerOrderId}` : undefined
        );
      } catch (serverErr) {
        const ord = orders.find((o) => o.docId === orderDocId);
        const pid = ord?.activeProviderId || ord?.providerId || '';
        const prov = providers.find((p) => p.id === pid);
        const enc = encryptedKeysRef.current.get(pid);
        if (ord && prov && enc && ord.providerServiceId) {
          try {
            const dispatched = await apiFetch<{ order: string; rawResponse: string }>(
              '/api/provider-gateway/order',
              {
                method: 'POST',
                body: JSON.stringify({
                  providerId: pid,
                  providerName: prov.name,
                  apiUrl: prov.apiUrl,
                  apiKeyEncrypted: enc,
                  providerServiceId: ord.activeProviderServiceId || ord.providerServiceId,
                  link: ord.link,
                  quantity: ord.quantity,
                  serviceType: ord.serviceType,
                  comments: ord.comments,
                  runs: ord.runs,
                  interval: ord.interval,
                }),
              }
            );
            await updateDoc(doc(db, 'orders', orderDocId), {
              status: 'Processing',
              providerDispatched: true,
              providerOrderId: dispatched.order,
              providerResponseRaw: dispatched.rawResponse,
              errorMessage: '',
              updatedAt: serverTimestamp(),
            });
            showToast('success', 'Order dispatched via gateway', `Provider Order ID: ${dispatched.order}`);
            return;
          } catch (gwErr) {
            showToast('error', 'Resend failed', gwErr instanceof Error ? gwErr.message : 'Error');
            return;
          }
        }
        showToast('error', 'Resend failed', serverErr instanceof Error ? serverErr.message : 'Error');
      }
    },
    [apiFetch, orders, providers, showToast]
  );

  const switchOrderProvider = useCallback(
    async (orderDocId: string, providerId: string, providerServiceId: string) => {
      try {
        const res = await apiFetch<{ status: OrderStatus; providerOrderId: string }>(
          `/api/admin/orders/${orderDocId}/switch-provider`,
          {
            method: 'POST',
            body: JSON.stringify({ providerId, providerServiceId }),
          }
        );
        showToast(
          res.status === 'Processing' ? 'success' : 'warning',
          `Switched provider -> ${res.status}`,
          res.providerOrderId ? `Provider Order: ${res.providerOrderId}` : undefined
        );
        return true;
      } catch (serverErr) {
        const ord = orders.find((o) => o.docId === orderDocId);
        const prov = providers.find((p) => p.id === providerId);
        const enc = encryptedKeysRef.current.get(providerId);
        if (ord && prov && enc) {
          try {
            const dispatched = await apiFetch<{ order: string; rawResponse: string }>(
              '/api/provider-gateway/order',
              {
                method: 'POST',
                body: JSON.stringify({
                  providerId,
                  providerName: prov.name,
                  apiUrl: prov.apiUrl,
                  apiKeyEncrypted: enc,
                  providerServiceId,
                  link: ord.link,
                  quantity: ord.quantity,
                  serviceType: ord.serviceType,
                  comments: ord.comments,
                  runs: ord.runs,
                  interval: ord.interval,
                }),
              }
            );
            await updateDoc(doc(db, 'orders', orderDocId), {
              status: 'Processing',
              activeProviderId: providerId,
              activeProviderName: prov.name,
              activeProviderServiceId: providerServiceId,
              providerDispatched: true,
              providerOrderId: dispatched.order,
              providerResponseRaw: dispatched.rawResponse,
              errorMessage: '',
              updatedAt: serverTimestamp(),
            });
            showToast('success', 'Switched provider via gateway', `Provider Order: ${dispatched.order}`);
            return true;
          } catch (gwErr) {
            showToast('error', 'Switch provider failed', gwErr instanceof Error ? gwErr.message : 'Error');
            return false;
          }
        }
        showToast('error', 'Switch provider failed', serverErr instanceof Error ? serverErr.message : 'Error');
        return false;
      }
    },
    [apiFetch, orders, providers, showToast]
  );

  const refundOrder = useCallback(
    async (orderDocId: string) => {
      try {
        const res = await apiFetch<{ refunded: number }>(`/api/admin/orders/${orderDocId}/refund`, {
          method: 'POST',
          body: JSON.stringify({ reason: 'Manual admin refund' }),
        });
        showToast('warning', 'Order refunded', `$${res.refunded.toFixed(2)} returned to customer wallet.`);
      } catch (err) {
        showToast('error', 'Refund failed', err instanceof Error ? err.message : 'Error');
      }
    },
    [apiFetch, showToast]
  );

  const adjustUserBalance = useCallback(
    async (uid: string, delta: number, reason: string) => {
      try {
        const res = await apiFetch<{ balanceAfter: number }>(`/api/admin/users/${uid}/balance`, {
          method: 'POST',
          body: JSON.stringify({ delta, reason }),
        });
        showToast('success', 'Balance adjusted', `New wallet balance: $${res.balanceAfter.toFixed(2)}`);
      } catch (err) {
        showToast('error', 'Adjustment failed', err instanceof Error ? err.message : 'Error');
      }
    },
    [apiFetch, showToast]
  );

  const toggleUserStatus = useCallback(
    async (uid: string, nextStatus: 'Active' | 'Suspended') => {
      try {
        await updateDoc(doc(db, 'users', uid), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        showToast('info', `User ${nextStatus}`);
      } catch (err) {
        showToast('error', 'Failed to update standing', err instanceof Error ? err.message : String(err));
      }
    },
    [showToast]
  );

  const saveUserCustomRates = useCallback(
    async (uid: string, rates: Record<string, number>) => {
      try {
        await updateDoc(doc(db, 'users', uid), {
          customRates: rates,
          updatedAt: serverTimestamp(),
        });
        showToast('success', 'Custom rates saved');
      } catch (err) {
        showToast('error', 'Failed to save custom rates', err instanceof Error ? err.message : String(err));
      }
    },
    [showToast]
  );

  const reviewPaymentProof = useCallback(
    async (proofId: string, decision: 'Approved' | 'Rejected') => {
      try {
        const res = await apiFetch<{ amountCredited: number }>(`/api/admin/payments/${proofId}/review`, {
          method: 'POST',
          body: JSON.stringify({ decision }),
        });
        showToast(
          decision === 'Approved' ? 'success' : 'warning',
          `Payment ${decision}`,
          decision === 'Approved' ? `$${res.amountCredited.toFixed(2)} credited via ledger.` : undefined
        );
      } catch (err) {
        showToast('error', 'Review failed', err instanceof Error ? err.message : 'Error');
      }
    },
    [apiFetch, showToast]
  );

  const saveSiteSettings = useCallback(
    async (updates: Partial<SiteSettings>) => {
      try {
        const merged = {
          ...siteSettings,
          ...updates,
          updatedAt: serverTimestamp(),
          updatedBy: authEmail || DEFAULT_OWNER_EMAIL,
        };
        await setDoc(doc(db, 'settings', 'site'), merged, { merge: true });
        showToast('success', 'Platform settings saved');
        return true;
      } catch (err) {
        showToast('error', 'Settings save failed', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [authEmail, showToast, siteSettings]
  );

  const saveCmsConfig = useCallback(
    async (cms: LandingCmsConfig, summary?: string) => {
      try {
        const actor = authEmail || DEFAULT_OWNER_EMAIL;
        const revId = `rev_${Date.now()}`;
        await Promise.all([
          setDoc(
            doc(db, 'settings', 'cms'),
            { ...cms, updatedAt: serverTimestamp(), updatedBy: actor },
            { merge: true }
          ),
          setDoc(doc(db, 'cmsRevisions', revId), {
            id: revId,
            summary: summary || 'CMS Update',
            actorEmail: actor,
            snapshot: cmsConfig,
            createdAt: serverTimestamp(),
          }),
        ]);
        showToast('success', 'Landing CMS published', 'Previous version backed up for 1-click Undo.');
        return true;
      } catch (err) {
        showToast('error', 'Failed to publish CMS', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [authEmail, cmsConfig, showToast]
  );

  const revertCmsRevision = useCallback(
    async (revId: string) => {
      try {
        const rev = cmsRevisions.find((r) => r.id === revId);
        if (!rev) {
          throw new Error('Revision snapshot not found.');
        }
        await setDoc(
          doc(db, 'settings', 'cms'),
          {
            ...rev.snapshot,
            updatedAt: serverTimestamp(),
            updatedBy: authEmail || DEFAULT_OWNER_EMAIL,
          },
          { merge: true }
        );
        showToast('warning', 'CMS version restored', 'Landing page reverted to selected snapshot.');
        return true;
      } catch (err) {
        showToast('error', 'Revert failed', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [authEmail, cmsRevisions, showToast]
  );

  const saveLegalPages = useCallback(
    async (legal: LegalPagesConfig) => {
      try {
        await setDoc(
          doc(db, 'settings', 'legal'),
          {
            ...legal,
            updatedAt: serverTimestamp(),
            updatedBy: authEmail || DEFAULT_OWNER_EMAIL,
          },
          { merge: true }
        );
        showToast('success', 'Legal pages updated');
        return true;
      } catch (err) {
        showToast('error', 'Failed to save legal pages', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [authEmail, showToast]
  );

  const saveEmailTemplates = useCallback(
    async (emails: EmailTemplatesConfig) => {
      try {
        await setDoc(
          doc(db, 'settings', 'emails'),
          {
            ...emails,
            updatedAt: serverTimestamp(),
            updatedBy: authEmail || DEFAULT_OWNER_EMAIL,
          },
          { merge: true }
        );
        showToast('success', 'Email templates saved');
        return true;
      } catch (err) {
        showToast('error', 'Failed to save email templates', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [authEmail, showToast]
  );

  const inviteAdmin = useCallback(
    async (email: string, permissions: AdminPermissions) => {
      const targetEmail = normalizeEmail(email);
      if (!targetEmail || !targetEmail.includes('@')) {
        const msg = 'Enter a valid email address.';
        showToast('error', 'Invalid email', msg);
        return { ok: false, error: msg };
      }
      if (isOwnerEmail(targetEmail)) {
        const msg = `${DEFAULT_OWNER_EMAIL} is already the permanent Owner.`;
        showToast('warning', 'Already Owner', msg);
        return { ok: false, error: msg };
      }
      try {
        const safePerms = sanitizePermissionsForAdmin(permissions);
        const actorEmail = normalizeEmail(authEmail) || DEFAULT_OWNER_EMAIL;
        await setDoc(doc(db, 'admins', targetEmail), {
          uid: targetEmail,
          email: targetEmail,
          role: 'admin',
          status: 'Active',
          permissions: safePerms,
          grantedBy: actorEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await refreshTeam();
        showToast(
          'success',
          'Admin added to Firestore',
          `Saved admins/${targetEmail}. Signing in with ${targetEmail} now grants ADMIN role immediately.`
        );
        return { ok: true, promotedImmediately: true };
      } catch (err) {
        const realMsg = err instanceof Error ? err.message : String(err);
        showToast('error', 'Failed to add admin', realMsg);
        return { ok: false, error: realMsg };
      }
    },
    [authEmail, refreshTeam, showToast]
  );

  const updateAdminPermissions = useCallback(
    async (docId: string, permissions: AdminPermissions) => {
      try {
        const safePerms = sanitizePermissionsForAdmin(permissions);
        await updateDoc(doc(db, 'admins', docId), {
          permissions: safePerms,
          updatedAt: serverTimestamp(),
        });
        await refreshTeam();
        showToast('success', 'Admin permissions updated');
        return true;
      } catch (err) {
        const realMsg = err instanceof Error ? err.message : String(err);
        showToast('error', 'Permission update failed', realMsg);
        return false;
      }
    },
    [refreshTeam, showToast]
  );

  const toggleAdminStatus = useCallback(
    async (docId: string, status: 'Active' | 'Suspended') => {
      if (isOwnerEmail(docId)) {
        showToast('error', 'Action blocked', 'The Owner account cannot be suspended.');
        return false;
      }
      try {
        await updateDoc(doc(db, 'admins', docId), {
          status,
          updatedAt: serverTimestamp(),
        });
        await refreshTeam();
        showToast(
          status === 'Suspended' ? 'warning' : 'success',
          status === 'Suspended' ? 'Admin suspended' : 'Admin reactivated'
        );
        return true;
      } catch (err) {
        const realMsg = err instanceof Error ? err.message : String(err);
        showToast('error', 'Status update failed', realMsg);
        return false;
      }
    },
    [refreshTeam, showToast]
  );

  const removeAdmin = useCallback(
    async (docId: string) => {
      if (isOwnerEmail(docId)) {
        showToast('error', 'Action blocked', 'The Owner account cannot be removed.');
        return false;
      }
      try {
        await deleteDoc(doc(db, 'admins', docId));
        await refreshTeam();
        showToast('warning', 'Administrator removed', `Deleted admins/${docId} from Firestore.`);
        return true;
      } catch (err) {
        const realMsg = err instanceof Error ? err.message : String(err);
        showToast('error', 'Remove failed', realMsg);
        return false;
      }
    },
    [refreshTeam, showToast]
  );

  const revokeAdminInvite = useCallback(
    async (inviteId: string) => {
      try {
        await deleteDoc(doc(db, 'adminInvites', inviteId));
        await refreshTeam();
        showToast('warning', 'Invite revoked');
        return true;
      } catch (err) {
        const realMsg = err instanceof Error ? err.message : String(err);
        showToast('error', 'Revoke failed', realMsg);
        return false;
      }
    },
    [refreshTeam, showToast]
  );

  const clearSecurityAlerts = useCallback(async () => {
    try {
      await apiFetch('/api/admin/security-alerts/clear', { method: 'POST' });
      setSecurityAlerts([]);
      showToast('info', 'Security alerts cleared');
      return true;
    } catch (err) {
      showToast('error', 'Failed to clear alerts', err instanceof Error ? err.message : 'Error');
      return false;
    }
  }, [apiFetch, showToast]);

  const reportUnauthorizedAdminLogin = useCallback(
    async (email: string, reason = 'unauthorized_admin_login') => {
      try {
        const res = await fetch('/api/auth/admin-login-attempt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim() || 'unknown', reason }),
        });
        const data = await res.json().catch(() => ({}));
        return {
          status: res.status,
          message: String(data?.message || data?.error || 'Unauthorized credentials.'),
          lockedUntilMs: data?.lockedUntilMs ? Number(data.lockedUntilMs) : undefined,
          retryAfterSec: data?.retryAfterSec ? Number(data.retryAfterSec) : undefined,
          remainingAttempts:
            data?.remainingAttempts !== undefined ? Number(data.remainingAttempts) : undefined,
        };
      } catch {
        return {
          status: 403,
          message: 'Credentials are not authorized for restricted console access.',
        };
      }
    },
    []
  );

  const formatPrice = useCallback(
    (amountInBaseCurrency: number, decimals = 2) =>
      formatConvertedPrice(amountInBaseCurrency, {
        displayCurrency,
        baseCurrency: siteSettings.currency,
        rates: siteSettings.currencyRates,
        customBaseSymbol: siteSettings.currencySymbol,
        decimals,
      }),
    [displayCurrency, siteSettings.currency, siteSettings.currencyRates, siteSettings.currencySymbol]
  );

  const convertToDisplay = useCallback(
    (amountInBaseCurrency: number) =>
      convertBetweenCurrencies(
        amountInBaseCurrency,
        siteSettings.currency || 'USD',
        displayCurrency,
        siteSettings.currencyRates
      ),
    [displayCurrency, siteSettings.currency, siteSettings.currencyRates]
  );

  const convertFromDisplayToBase = useCallback(
    (amountInDisplayCurrency: number) =>
      convertBetweenCurrencies(
        amountInDisplayCurrency,
        displayCurrency,
        siteSettings.currency || 'USD',
        siteSettings.currencyRates
      ),
    [displayCurrency, siteSettings.currency, siteSettings.currencyRates]
  );

  const value = useMemo<AppStateContextValue>(
    () => ({
      authReady,
      sessionSynced,
      firebaseUser,
      userId: firebaseUser?.uid || '',
      userName,
      userEmail,
      userBalance,
      userTier,
      userStatus,
      customRates,
      apiKey,
      apiKeyMasked,
      isAuthenticated: Boolean(firebaseUser),
      isAdmin,
      adminRole,
      adminPermissions,
      sessionDuration,
      adminSessionExpired,
      iamErrorBanner,
      dismissIamBanner,
      siteSettings,
      displayCurrency,
      setDisplayCurrency,
      formatPrice,
      convertToDisplay,
      convertFromDisplayToBase,
      cmsConfig,
      cmsRevisions,
      legalPages,
      emailTemplates,
      categories,
      services,
      orders,
      transactions,
      tickets,
      providers,
      providerApiLogs,
      users,
      paymentProofs,
      auditLogs,
      teamMembers,
      adminInvites,
      securityAlerts,
      toasts,
      showToast,
      dismissToast,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      updatePasswordAction,
      logoutUser,
      reportUnauthorizedAdminLogin,
      placeOrder,
      refillOrder,
      cancelOrder,
      submitManualPayment,
      createTicket,
      replyToTicket,
      updateTicketStatus,
      regenerateApiKey,
      refreshProviders,
      refreshProviderLogs,
      processPendingOrders,
      addProvider,
      updateProvider,
      deleteProvider,
      testProviderConnection,
      testDraftProvider,
      fetchProviderRawServices,
      importSelectedServices,
      syncAllServicePrices,
      seedInitialCatalog,
      createManualService,
      deleteService,
      reorderServices,
      createCategory,
      reorderCategories,
      deleteCategory,
      updateServiceDetails,
      bulkServicesAction,
      syncOrdersNow,
      updateOrderStatus,
      resendFailedOrder,
      switchOrderProvider,
      refundOrder,
      adjustUserBalance,
      toggleUserStatus,
      saveUserCustomRates,
      reviewPaymentProof,
      saveSiteSettings,
      saveCmsConfig,
      revertCmsRevision,
      saveLegalPages,
      saveEmailTemplates,
      refreshTeam,
      inviteAdmin,
      updateAdminPermissions,
      toggleAdminStatus,
      removeAdmin,
      revokeAdminInvite,
      clearSecurityAlerts,
      updateUserProfile,
    }),
    [
      authReady,
      sessionSynced,
      firebaseUser,
      userName,
      userEmail,
      userBalance,
      userTier,
      userStatus,
      customRates,
      apiKey,
      apiKeyMasked,
      isAdmin,
      adminRole,
      adminPermissions,
      sessionDuration,
      adminSessionExpired,
      iamErrorBanner,
      dismissIamBanner,
      siteSettings,
      displayCurrency,
      setDisplayCurrency,
      formatPrice,
      convertToDisplay,
      convertFromDisplayToBase,
      cmsConfig,
      cmsRevisions,
      legalPages,
      emailTemplates,
      categories,
      services,
      orders,
      transactions,
      tickets,
      providers,
      providerApiLogs,
      users,
      paymentProofs,
      auditLogs,
      teamMembers,
      adminInvites,
      securityAlerts,
      toasts,
      showToast,
      dismissToast,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      updatePasswordAction,
      logoutUser,
      reportUnauthorizedAdminLogin,
      placeOrder,
      refillOrder,
      cancelOrder,
      submitManualPayment,
      createTicket,
      replyToTicket,
      updateTicketStatus,
      regenerateApiKey,
      refreshProviders,
      refreshProviderLogs,
      processPendingOrders,
      addProvider,
      updateProvider,
      deleteProvider,
      testProviderConnection,
      testDraftProvider,
      fetchProviderRawServices,
      importSelectedServices,
      syncAllServicePrices,
      seedInitialCatalog,
      createManualService,
      deleteService,
      reorderServices,
      createCategory,
      reorderCategories,
      deleteCategory,
      updateServiceDetails,
      bulkServicesAction,
      syncOrdersNow,
      updateOrderStatus,
      resendFailedOrder,
      switchOrderProvider,
      refundOrder,
      adjustUserBalance,
      toggleUserStatus,
      saveUserCustomRates,
      reviewPaymentProof,
      saveSiteSettings,
      saveCmsConfig,
      revertCmsRevision,
      saveLegalPages,
      saveEmailTemplates,
      refreshTeam,
      inviteAdmin,
      updateAdminPermissions,
      toggleAdminStatus,
      removeAdmin,
      revokeAdminInvite,
      clearSecurityAlerts,
      updateUserProfile,
    ]
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used inside AppStateProvider');
  }
  return ctx;
}
