# Security Specification — SocialPulse SMM Platform

## 1. Data Invariants
1. A normal user may read only their own `users/{userId}`, `orders`, `transactions`, `paymentProofs`, and `tickets` documents.
2. A normal user can NEVER modify `balance`, `role`, `tier`, `status`, `totalSpent`, or `ordersCount` on `users/{userId}`, nor write directly to `orders`, `transactions`, `admins`, `providers`, `providerServices`, `services`, `categories`, `settings`, or `auditLogs`.
3. `providers`, `providerServices`, and `auditLogs` are strictly unreadable and unwritable by non-admin users.
4. `settings/site` is readable publicly (to hydrate `defaultTheme`, `siteName`, `logoUrl`, `currency`, `announcement`), and writable ONLY by verified admins.
5. `services` are publicly readable when `enabled == true` (or by admins for all states), and writable ONLY by verified admins.
6. Balance mutations (`users.balance`), ledger entries (`transactions`), and order creation (`orders`) are forbidden on client Firestore writes and occur strictly through server endpoints using the Firebase Admin SDK.
7. Every document creation and update enforces strict `hasAll` / `hasOnly` / `affectedKeys().hasOnly()` checks, string length bounds, ID format checks (`isValidId`), and `request.time` server timestamps.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Balance Escalation**: Authenticated user updates `users/{uid}` with `{ balance: 999999 }`.
2. **Self-Role Escalation**: Authenticated user creates `users/{uid}` with `{ role: 'admin' }` or writes `admins/{uid}`.
3. **Ghost Field Shadow Write**: Authenticated user updates `users/{uid}` with `{ name: 'Alex', isAdmin: true }`.
4. **Cross-User Profile Read (PII Leak)**: User A attempts `getDoc(doc(db, 'users', 'userB'))`.
5. **Blanket User List Scrape**: Non-admin user attempts `getDocs(collection(db, 'users'))`.
6. **Provider API Key Exfiltration**: Non-admin user attempts `getDocs(collection(db, 'providers'))` or `getDoc(doc(db, 'providers', 'prov_01'))`.
7. **Direct Client Order Injection**: User attempts `addDoc(collection(db, 'orders'), { userId: uid, charge: 0, status: 'Completed' })`.
8. **Direct Ledger Forgery**: User attempts `addDoc(collection(db, 'transactions'), { userId: uid, type: 'Deposit', amount: 500 })`.
9. **Payment Proof Self-Approval**: User creates `paymentProofs/{id}` with `{ status: 'Approved' }` or updates their pending proof to `{ status: 'Approved' }`.
10. **Settings Theme Defacement**: Non-admin user updates `settings/site` with `{ defaultTheme: 'sunset', siteName: 'Hacked' }`.
11. **ID Poisoning / Resource Exhaustion**: User creates `tickets/{1500_char_id}` or `paymentProofs/{id}` with a 50KB `note` string.
12. **Unverified Email Admin Spoof**: User signs in with unverified email matching `ADMIN_EMAIL` (`email_verified: false`) and attempts admin read/write on `providers`.
