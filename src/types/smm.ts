export type PlatformId =
  | 'Instagram'
  | 'TikTok'
  | 'YouTube'
  | 'Facebook'
  | 'Telegram'
  | 'X'
  | string;

export type ServiceType =
  | 'Default'
  | 'Package'
  | 'Custom Comments'
  | 'Drip-feed';

export type OrderStatus =
  | 'Pending'
  | 'Pending - Awaiting Stock'
  | 'Processing'
  | 'In Progress'
  | 'Needs Review'
  | 'Completed'
  | 'Partial'
  | 'Canceled'
  | 'Failed';

export type RefillStatus = 'None' | 'Requested' | 'Processing' | 'Completed' | 'Rejected';

export type TicketStatus = 'Open' | 'Answered' | 'Closed';
export type TicketPriority = 'Low' | 'Medium' | 'High';

export type TransactionType = 'Deposit' | 'Order' | 'Refund' | 'Adjustment';
export type PaymentProofStatus = 'Pending' | 'Approved' | 'Rejected';

export type AdminRole = 'owner' | 'admin' | 'user';

export type AdminPermissionKey =
  | 'manageServices'
  | 'manageProviders'
  | 'manageUsers'
  | 'manageOrders'
  | 'managePayments'
  | 'manageTickets'
  | 'manageSettings'
  | 'manageAdmins';

export type AdminPermissions = Record<AdminPermissionKey, boolean>;

export interface AdminMemberRecord {
  uid: string;
  email: string;
  role: 'owner' | 'admin';
  status: 'Active' | 'Suspended';
  permissions: AdminPermissions;
  grantedBy: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AdminInviteRecord {
  id: string;
  email: string;
  permissions: AdminPermissions;
  status: 'Pending' | 'Accepted' | 'Revoked';
  invitedBy: string;
  createdAt: string;
  acceptedAt?: string;
}

export interface SecurityAlertEntry {
  id: string;
  type: 'unknown_admin_login' | 'rate_limited_admin_login';
  emailAttempted: string;
  ip: string;
  userAgent?: string;
  count: number;
  lockedUntilMs?: number;
  createdAt: string;
}

export interface SmmService {
  id: number;
  docId?: string;
  category: PlatformId;
  serviceType: ServiceType;
  name: string;
  description: string;
  ratePer1000: number;
  providerRatePer1000: number;
  previousProviderRate?: number;
  priceChanged?: boolean;
  lossRisk?: boolean;
  providerUnavailable?: boolean;
  autoDisabledReason?: string;
  isManual?: boolean;
  marginPercent: number;
  min: number;
  max: number;
  avgTime: string;
  refill: boolean;
  dripFeed: boolean;
  cancel: boolean;
  enabled: boolean;
  sortOrder?: number;
  providerId?: string;
  providerServiceId?: string;
  providerName: string;
  backupProviderId?: string;
  backupProviderName?: string;
  backupProviderServiceId?: string;
  backupProviderRatePer1000?: number;
}

export interface ProviderRawService {
  id: string;
  providerId: string;
  providerName: string;
  providerServiceId: string;
  name: string;
  category: string;
  serviceType: ServiceType;
  description: string;
  providerRatePer1000: number;
  previousProviderRate?: number;
  priceChanged?: boolean;
  min: number;
  max: number;
  refill: boolean;
  dripFeed: boolean;
  cancel: boolean;
}

export interface SmmOrder {
  id: number;
  docId?: string;
  userId: string;
  userEmail: string;
  serviceId: number;
  serviceDocId?: string;
  serviceName: string;
  serviceType: ServiceType;
  category: PlatformId;
  providerId?: string;
  providerName?: string;
  providerServiceId?: string;
  activeProviderId?: string;
  activeProviderName?: string;
  activeProviderServiceId?: string;
  sellPrice?: number;
  providerCost?: number;
  profit?: number;
  providerActualCharge?: number;
  link: string;
  quantity: number;
  comments?: string;
  runs?: number;
  interval?: number;
  charge: number;
  refunded?: boolean;
  refundedAmount?: number;
  startCount: number;
  remains: number;
  refillSupported?: boolean;
  cancelSupported?: boolean;
  refillStatus?: RefillStatus;
  refillId?: string;
  errorMessage?: string;
  needsReviewReason?: string;
  idempotencyKey?: string;
  providerDispatched?: boolean;
  dispatchAttempts?: number;
  usedBackupProvider?: boolean;
  providerResponseRaw?: string;
  status: OrderStatus;
  createdAt: string;
  createdAtMs?: number;
  providerOrderId: string;
}

export interface Transaction {
  id: string;
  userId?: string;
  userEmail?: string;
  date: string;
  type: TransactionType;
  description: string;
  reason?: string;
  actorEmail?: string;
  amount: number;
  balanceBefore?: number;
  balanceAfter: number;
  method: string;
  referenceId?: string;
}

export interface TicketMessage {
  id: string;
  sender: 'user' | 'support';
  senderName: string;
  body: string;
  timestamp: string;
}

export interface SupportTicket {
  id: string;
  userId?: string;
  userEmail: string;
  subject: string;
  category: 'Order Issue' | 'Payment' | 'API' | 'General';
  priority: TicketPriority;
  status: TicketStatus;
  updatedAt: string;
  messages: TicketMessage[];
}

export interface ProviderConfig {
  id: string;
  name: string;
  apiUrl: string;
  apiKeyMasked: string;
  adapterType: 'smm_v2';
  note?: string;
  enabled: boolean;
  balance: number;
  currency: string;
  lowBalanceThreshold: number;
  lowBalanceAlert: boolean;
  servicesCount: number;
  status: 'Connected' | 'Degraded' | 'Disconnected';
  lastSynced: string;
  latencyMs: number;
  lastError?: string;
}

export interface ProviderApiLogEntry {
  id: string;
  providerId: string;
  providerName: string;
  action: string;
  status: 'success' | 'error' | 'timeout' | 'rate_limited';
  latencyMs: number;
  orderNumber?: number;
  error?: string;
  createdAt: string;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  balance: number;
  totalSpent: number;
  ordersCount: number;
  status: 'Active' | 'Suspended';
  joinedAt: string;
  tier: 'Standard' | 'Reseller' | 'VIP';
  customRates?: Record<string, number>;
  apiKeyMasked?: string;
}

export interface PaymentProof {
  id: string;
  userId?: string;
  userEmail: string;
  method: string;
  amount: number;
  referenceId: string;
  submittedAt: string;
  status: PaymentProofStatus;
  note: string;
  screenshotLabel: string;
  screenshotPreviewUrl?: string;
  reviewedBy?: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid?: string;
  actorRole?: AdminRole | 'system';
  timestamp: string;
  actor: string;
  action: string;
  target: string;
  oldValue?: string;
  newValue?: string;
  ip?: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface ServiceCategory {
  id: string;
  name: string;
  slug: string;
  icon: string;
  sortOrder: number;
  defaultMarginPercent: number;
  enabled: boolean;
}

export interface PaymentMethodsConfig {
  manualJazzCash: boolean;
  manualEasyPaisa: boolean;
  manualBinance: boolean;
}

export interface ManualPaymentInstructions {
  jazzCashLabel: string;
  jazzCashAccountTitle: string;
  jazzCashTillId: string;
  jazzCashQrUrl: string;
  jazzCashDetails: string;
  easyPaisaLabel: string;
  easyPaisaAccountTitle: string;
  easyPaisaAccountNumber: string;
  easyPaisaQrUrl: string;
  easyPaisaDetails: string;
  binanceLabel: string;
  binancePayId: string;
  binanceWalletAddress: string;
  binanceQrUrl: string;
  binanceDetails: string;
  generalNote: string;
}

export interface CustomColorOverrides {
  enabled: boolean;
  primary: string;
  secondary: string;
  background: string;
  surface: string;
  text: string;
}

export interface SiteSettings {
  siteName: string;
  logoUrl: string;
  faviconUrl: string;
  seoTitle: string;
  seoDescription: string;
  currency: string;
  currencySymbol: string;
  currencyRates: Record<string, number>;
  defaultTheme: string;
  displayFont: string;
  bodyFont: string;
  customColors: CustomColorOverrides;
  announcement: string;
  globalMarginPercent: number;
  minDeposit: number;
  supportEmail: string;
  whatsappNumber: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  adminSessionDuration: '12h' | '7d';
  autoDisableOnLowBalance: boolean;
  autoDisableLossRisk: boolean;
  autoAdjustPriceOnRateIncrease: boolean;
  providerBalanceCacheSeconds: number;
  paymentMethods: PaymentMethodsConfig;
  manualPaymentInstructions: ManualPaymentInstructions;
}

export interface CmsStatItem {
  id: string;
  label: string;
  value: number;
  suffix: string;
  prefix?: string;
}

export interface CmsFeatureItem {
  id: string;
  title: string;
  description: string;
  icon: string;
}

export interface CmsStepItem {
  id: string;
  step: string;
  title: string;
  description: string;
}

export interface CmsTestimonialItem {
  id: string;
  name: string;
  role: string;
  company: string;
  quote: string;
  metric: string;
}

export interface CmsFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface CmsFooterLink {
  id: string;
  label: string;
  href: string;
}

export interface CmsSocialLink {
  id: string;
  platform: string;
  url: string;
}

export interface LandingCmsConfig {
  announcementEnabled: boolean;
  announcementText: string;
  heroEyebrow: string;
  heroHeadline: string;
  heroHighlight: string;
  heroSubtext: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  heroTrustBadges: string[];
  stats: CmsStatItem[];
  featuresEyebrow: string;
  featuresHeadline: string;
  features: CmsFeatureItem[];
  howItWorksEyebrow: string;
  howItWorksHeadline: string;
  howItWorksSubtext: string;
  steps: CmsStepItem[];
  testimonialsHeadline: string;
  testimonials: CmsTestimonialItem[];
  faqsHeadline: string;
  faqs: CmsFaqItem[];
  footerTagline: string;
  footerLinks: CmsFooterLink[];
  socialLinks: CmsSocialLink[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface CmsRevision {
  id: string;
  summary: string;
  actorEmail: string;
  createdAt: string;
  snapshot: LandingCmsConfig;
}

export interface LegalPagesConfig {
  termsTitle: string;
  termsContent: string;
  privacyTitle: string;
  privacyContent: string;
  refundTitle: string;
  refundContent: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface EmailTemplateItem {
  id: 'welcome' | 'orderReceipt' | 'depositApproved' | 'adminInvite';
  name: string;
  subject: string;
  body: string;
}

export interface EmailTemplatesConfig {
  welcome: EmailTemplateItem;
  orderReceipt: EmailTemplateItem;
  depositApproved: EmailTemplateItem;
  adminInvite: EmailTemplateItem;
  updatedAt?: string;
  updatedBy?: string;
}
