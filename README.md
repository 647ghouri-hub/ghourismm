# SocialPulse — Multi-Theme SMM Panel

Full-stack Social Media Marketing (SMM) panel built with **React + Vite**, **Express (Node.js)**, **Firebase Authentication**, and **Cloud Firestore**.

## Features
- **6-Theme Token Architecture**: Light Clean, Dark Pro, Midnight Neon, Ocean, Sunset, and Emerald themes powered by CSS custom properties and persisted via `localStorage` and Firestore `settings/site`.
- **Atomic Wallet & Ledger**: All wallet credits, order deductions, admin adjustments, and automatic/manual refunds execute inside Firestore transactions (`runTransaction`), recording immutable ledger entries (`balanceBefore`, `balanceAfter`, `reason`, `actorEmail`).
- **Modular Provider Adapter (`server/adapters/providerAdapter.ts`)**: Supports standard SMM API v2 (`key` + `action`: `balance`, `services`, `add`, `status`, `refill`, `cancel`) with AES-256-GCM encrypted API keys stored exclusively server-side.
- **Order Lifecycle & Background Sync**: Supports `Default`, `Package`, `Custom Comments`, and `Drip-feed` (`runs` + `interval`) orders, automatic failure refunds, a 2-minute sync scheduler, and manual admin **Sync Now**, **Resend**, and **Refund** controls.
- **Public Reseller API v2 (`/api/v2`)**: Standard SMM v2 endpoint with SHA-256 hashed API keys, rate limiting (60 req/min), and per-user custom pricing.
- **Manual Payment Verification**: Built-in JazzCash / Raast, EasyPaisa / SadaPay, and Binance Pay / USDT workflows with QR / account copy and admin deposit approval ledger.

---

## Environment Variables

Configure these environment variables (see `.env.example`):

| Variable | Required | Description |
| --- | --- | --- |
| `OWNER_EMAIL` | Recommended | Email auto-assigned `owner` super-admin role on verified login/signup. |
| `PROVIDER_ENCRYPTION_KEY` | Recommended (Prod) | 32+ character secret used for AES-256-GCM encryption of upstream provider API keys. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | External Hosts | Service account JSON (raw or base64) needed on external hosts like Hostinger for server-side Admin SDK ledger & API v2 calls. |
| `APP_URL` | Runtime | Public base URL of the deployed application. |

---

## Deployment & Firebase Setup

1. **Install dependencies & build both client + standalone `server.js`**:
   ```bash
   npm install
   npm run build
   ```
2. **Start production server**:
   ```bash
   npm start
   ```
   The pure Node.js bundled `server.js` serves `/api/*`, `/api/v2`, and `dist/` static assets on port `3000` (or `process.env.PORT`).
3. **Firebase Authentication & Firestore Rules**:
   - Enable **Google** and **Email/Password** sign-in providers in Firebase Console -> Authentication -> Sign-in method.
   - Deploy `firestore.rules` (`firebase deploy --only firestore:rules`).
4. **Admin SDK Credentials**:
   On Cloud Run, grant `roles/datastore.user` and `roles/firebaseauth.admin` to the runtime service account. On external Node.js hosts (e.g. Hostinger), set `FIREBASE_SERVICE_ACCOUNT_JSON` in environment variables.
