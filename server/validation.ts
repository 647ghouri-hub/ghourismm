import { z } from 'zod';

export const providerCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  apiUrl: z.string().trim().min(3).max(500),
  apiKey: z.string().trim().min(4).max(300),
  note: z.string().trim().max(500).optional().default(''),
  enabled: z.boolean().optional().default(true),
  lowBalanceThreshold: z.number().min(0).max(100_000).optional().default(10),
  adapterType: z.enum(['smm_v2']).optional().default('smm_v2'),
});

export const providerUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  apiUrl: z.string().trim().min(3).max(500).optional(),
  apiKey: z.string().trim().min(4).max(300).optional(),
  note: z.string().trim().max(500).optional(),
  enabled: z.boolean().optional(),
  lowBalanceThreshold: z.number().min(0).max(100_000).optional(),
});

export const importServicesSchema = z.object({
  providerId: z.string().trim().min(1).max(128),
  items: z
    .array(
      z.object({
        providerServiceId: z.string().trim().min(1).max(64),
        name: z.string().trim().min(1).max(240),
        category: z.string().trim().min(1).max(80),
        serviceType: z.enum(['Default', 'Package', 'Custom Comments', 'Drip-feed']).optional(),
        description: z.string().trim().max(1000).optional().default(''),
        providerRatePer1000: z.number().min(0).max(1_000_000).optional(),
        marginPercent: z.number().min(0).max(10000),
        min: z.number().int().min(1).optional(),
        max: z.number().int().min(1).optional(),
        avgTime: z.string().trim().max(64).optional().default('15 mins'),
        refill: z.boolean().optional(),
        dripFeed: z.boolean().optional(),
        cancel: z.boolean().optional(),
        enabled: z.boolean().optional().default(true),
      })
    )
    .min(1)
    .max(500),
});

export const manualServiceCreateSchema = z.object({
  name: z.string().trim().min(2).max(240),
  category: z.string().trim().min(1).max(80),
  serviceType: z.enum(['Default', 'Package', 'Custom Comments', 'Drip-feed']).optional().default('Default'),
  description: z.string().trim().max(1000).optional().default(''),
  ratePer1000: z.number().min(0).max(1_000_000),
  min: z.number().int().min(1).max(50_000_000),
  max: z.number().int().min(1).max(50_000_000),
  avgTime: z.string().trim().max(64).optional().default('1–6 hours'),
  refill: z.boolean().optional().default(false),
  dripFeed: z.boolean().optional().default(false),
  cancel: z.boolean().optional().default(true),
  enabled: z.boolean().optional().default(true),
});

export const serviceUpdateSchema = z.object({
  name: z.string().trim().min(1).max(240).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  serviceType: z.enum(['Default', 'Package', 'Custom Comments', 'Drip-feed']).optional(),
  description: z.string().trim().max(1000).optional(),
  marginPercent: z.number().min(0).max(10000).optional(),
  ratePer1000: z.number().min(0).max(1000000).optional(),
  min: z.number().int().min(1).optional(),
  max: z.number().int().min(1).optional(),
  avgTime: z.string().trim().max(64).optional(),
  refill: z.boolean().optional(),
  dripFeed: z.boolean().optional(),
  cancel: z.boolean().optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1000000).optional(),
  backupProviderId: z.string().trim().max(128).optional(),
  backupProviderServiceId: z.string().trim().max(64).optional(),
  backupProviderRatePer1000: z.number().min(0).max(1_000_000).optional(),
});

export const bulkServicesSchema = z.object({
  serviceIds: z.array(z.string().trim().min(1).max(128)).min(1).max(500),
  action: z.enum(['enable', 'disable', 'delete', 'category', 'margin', 'applySyncedPrices', 'reorder']),
  category: z.string().trim().min(1).max(80).optional(),
  marginPercent: z.number().min(0).max(10000).optional(),
});

export const categoryUpsertSchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  name: z.string().trim().min(1).max(80),
  icon: z.string().trim().min(1).max(40).optional().default('Layers'),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  defaultMarginPercent: z.number().min(0).max(10000).optional().default(60),
  enabled: z.boolean().optional().default(true),
});

export const categoryReorderSchema = z.object({
  orderedIds: z.array(z.string().trim().min(1).max(128)).min(1).max(100),
});

export const orderCreateSchema = z.object({
  serviceId: z.union([z.number().int().positive(), z.string().trim().min(1).max(128)]),
  link: z.string().trim().min(3).max(500),
  quantity: z.number().int().min(1).max(50_000_000).optional().default(1),
  comments: z.string().max(4000).optional(),
  runs: z.number().int().min(2).max(200).optional(),
  interval: z.number().int().min(5).max(10080).optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

export const adminOrderStatusSchema = z.object({
  status: z.enum([
    'Pending',
    'Pending - Awaiting Stock',
    'Processing',
    'In Progress',
    'Needs Review',
    'Completed',
    'Partial',
    'Canceled',
    'Failed',
  ]),
  remains: z.number().int().min(0).optional(),
});

export const adminSwitchProviderSchema = z.object({
  providerId: z.string().trim().min(1).max(128),
  providerServiceId: z.string().trim().min(1).max(64),
});

export const userBalanceAdjustSchema = z.object({
  delta: z.number().refine((n) => Number.isFinite(n) && n !== 0 && Math.abs(n) <= 1_000_000, {
    message: 'Amount must be a non-zero number within bounds.',
  }),
  reason: z.string().trim().min(2).max(300),
});

export const userCustomRatesSchema = z.object({
  customRates: z.record(z.string().min(1).max(32), z.number().min(0).max(1_000_000)),
});

export const userStandingSchema = z.object({
  status: z.enum(['Active', 'Suspended']),
});

export const paymentProofCreateSchema = z.object({
  method: z.string().trim().min(2).max(80),
  amount: z.number().positive().max(1_000_000),
  referenceId: z.string().trim().min(2).max(140),
  note: z.string().trim().max(500).optional().default(''),
  screenshotLabel: z.string().trim().min(1).max(200),
  screenshotPreviewUrl: z.string().max(200_000).optional(),
});

export const paymentReviewSchema = z.object({
  decision: z.enum(['Approved', 'Rejected']),
});

const hexColorSchema = z.string().trim().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);

export const settingsUpdateSchema = z.object({
  siteName: z.string().trim().min(1).max(80).optional(),
  logoUrl: z.string().trim().max(500).optional(),
  faviconUrl: z.string().trim().max(500).optional(),
  seoTitle: z.string().trim().max(160).optional(),
  seoDescription: z.string().trim().max(400).optional(),
  currency: z.string().trim().min(3).max(8).optional(),
  currencySymbol: z.string().trim().min(1).max(8).optional(),
  currencyRates: z.record(z.string().trim().min(2).max(8), z.number().positive().max(1_000_000)).optional(),
  defaultTheme: z.string().trim().min(2).max(64).optional(),
  displayFont: z.string().trim().max(80).optional(),
  bodyFont: z.string().trim().max(80).optional(),
  customColors: z
    .object({
      enabled: z.boolean(),
      primary: hexColorSchema,
      secondary: hexColorSchema,
      background: hexColorSchema,
      surface: hexColorSchema,
      text: hexColorSchema,
    })
    .optional(),
  announcement: z.string().trim().max(500).optional(),
  globalMarginPercent: z.number().min(0).max(10000).optional(),
  minDeposit: z.number().min(0).max(100_000).optional(),
  supportEmail: z.string().trim().email().max(200).optional(),
  whatsappNumber: z.string().trim().max(40).optional(),
  maintenanceMode: z.boolean().optional(),
  maintenanceMessage: z.string().trim().max(600).optional(),
  adminSessionDuration: z.enum(['12h', '7d']).optional(),
  autoDisableOnLowBalance: z.boolean().optional(),
  autoDisableLossRisk: z.boolean().optional(),
  autoAdjustPriceOnRateIncrease: z.boolean().optional(),
  providerBalanceCacheSeconds: z.number().int().min(30).max(60).optional(),
  paymentMethods: z
    .object({
      manualJazzCash: z.boolean(),
      manualEasyPaisa: z.boolean(),
      manualBinance: z.boolean(),
    })
    .optional(),
  manualPaymentInstructions: z
    .object({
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
      generalNote: z.string().trim().max(400),
    })
    .optional(),
});

export const adminPermissionsObjectSchema = z.object({
  manageServices: z.boolean().optional().default(false),
  manageProviders: z.boolean().optional().default(false),
  manageUsers: z.boolean().optional().default(false),
  manageOrders: z.boolean().optional().default(false),
  managePayments: z.boolean().optional().default(false),
  manageTickets: z.boolean().optional().default(false),
  manageSettings: z.boolean().optional().default(false),
  manageAdmins: z.boolean().optional().default(false),
});

export const adminInviteCreateSchema = z.object({
  email: z.string().trim().email().max(200),
  permissions: adminPermissionsObjectSchema.optional(),
});

export const adminUpdatePermissionsSchema = z.object({
  permissions: adminPermissionsObjectSchema,
});

export const adminSuspendSchema = z.object({
  status: z.enum(['Active', 'Suspended']),
});

export const cmsUpdateSchema = z.object({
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
    stats: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(64),
          label: z.string().trim().min(1).max(80),
          value: z.number().min(0).max(1_000_000_000),
          suffix: z.string().trim().max(16),
          prefix: z.string().trim().max(16).optional(),
        })
      )
      .min(1)
      .max(6),
    featuresEyebrow: z.string().trim().max(80),
    featuresHeadline: z.string().trim().min(1).max(180),
    features: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(64),
          title: z.string().trim().min(1).max(120),
          description: z.string().trim().min(1).max(400),
          icon: z.string().trim().min(1).max(40),
        })
      )
      .max(12),
    howItWorksEyebrow: z.string().trim().max(80),
    howItWorksHeadline: z.string().trim().min(1).max(180),
    howItWorksSubtext: z.string().trim().max(300),
    steps: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(64),
          step: z.string().trim().min(1).max(16),
          title: z.string().trim().min(1).max(120),
          description: z.string().trim().min(1).max(400),
        })
      )
      .max(8),
    testimonialsHeadline: z.string().trim().min(1).max(160),
    testimonials: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(64),
          name: z.string().trim().min(1).max(100),
          role: z.string().trim().max(100),
          company: z.string().trim().max(120),
          quote: z.string().trim().min(1).max(600),
          metric: z.string().trim().max(100),
        })
      )
      .max(12),
    faqsHeadline: z.string().trim().min(1).max(160),
    faqs: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(64),
          question: z.string().trim().min(1).max(240),
          answer: z.string().trim().min(1).max(1200),
        })
      )
      .max(20),
    footerTagline: z.string().trim().max(300),
    footerLinks: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(64),
          label: z.string().trim().min(1).max(80),
          href: z.string().trim().min(1).max(300),
        })
      )
      .max(15),
    socialLinks: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(64),
          platform: z.string().trim().min(1).max(60),
          url: z.string().trim().min(1).max(300),
        })
      )
      .max(10),
  }),
});

export const legalPagesUpdateSchema = z.object({
  termsTitle: z.string().trim().min(1).max(120),
  termsContent: z.string().max(30_000),
  privacyTitle: z.string().trim().min(1).max(120),
  privacyContent: z.string().max(30_000),
  refundTitle: z.string().trim().min(1).max(120),
  refundContent: z.string().max(30_000),
});

const emailTplSchema = z.object({
  id: z.enum(['welcome', 'orderReceipt', 'depositApproved', 'adminInvite']),
  name: z.string().trim().min(1).max(100),
  subject: z.string().trim().min(1).max(200),
  body: z.string().max(15_000),
});

export const emailTemplatesUpdateSchema = z.object({
  welcome: emailTplSchema,
  orderReceipt: emailTplSchema,
  depositApproved: emailTplSchema,
  adminInvite: emailTplSchema,
});

export const adminLoginAttemptSchema = z.object({
  email: z.string().trim().max(200),
  reason: z.string().trim().max(200).optional().default('unauthorized_admin_login'),
});

export const publicApiV2Schema = z.object({
  key: z.string().trim().min(8).max(128),
  action: z.enum(['services', 'add', 'status', 'balance', 'refill', 'cancel']),
  service: z.union([z.number(), z.string()]).optional(),
  link: z.string().trim().max(500).optional(),
  quantity: z.union([z.number(), z.string()]).optional(),
  comments: z.string().max(4000).optional(),
  runs: z.union([z.number(), z.string()]).optional(),
  interval: z.union([z.number(), z.string()]).optional(),
  order: z.union([z.number(), z.string()]).optional(),
  orders: z.string().max(1000).optional(),
});

