import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ToastContainer } from './components/ui/ToastContainer';
import { AppStateProvider, useAppState } from './context/AppStateContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AdminAuditLogPage } from './pages/admin/AdminAuditLogPage';
import { AdminCmsPage } from './pages/admin/AdminCmsPage';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminOrderQueuePage } from './pages/admin/AdminOrderQueuePage';
import { AdminOrdersPage } from './pages/admin/AdminOrdersPage';
import { AdminPaymentsPage } from './pages/admin/AdminPaymentsPage';
import { AdminProvidersPage } from './pages/admin/AdminProvidersPage';
import { AdminServicesPage } from './pages/admin/AdminServicesPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';
import { AdminTeamPage } from './pages/admin/AdminTeamPage';
import { AdminTicketsPage } from './pages/admin/AdminTicketsPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AccountSettingsPage } from './pages/dashboard/AccountSettingsPage';
import { AddFundsPage } from './pages/dashboard/AddFundsPage';
import { ApiPage } from './pages/dashboard/ApiPage';
import { DashboardLayout } from './pages/dashboard/DashboardLayout';
import { DashboardOverview } from './pages/dashboard/DashboardOverview';
import { DashboardServicesPage } from './pages/dashboard/DashboardServicesPage';
import { NewOrderPage } from './pages/dashboard/NewOrderPage';
import { OrdersPage } from './pages/dashboard/OrdersPage';
import { TicketsPage } from './pages/dashboard/TicketsPage';
import { TransactionsPage } from './pages/dashboard/TransactionsPage';
import { ForgotPasswordPage, LoginPage, SignupPage } from './pages/public/AuthPages';
import { LandingPage } from './pages/public/LandingPage';
import { LegalPage } from './pages/public/LegalPage';
import { MaintenancePage } from './pages/public/MaintenancePage';
import { NotFoundPage } from './pages/public/NotFoundPage';
import { PublicLayout } from './pages/public/PublicLayout';
import { PublicServicesPage } from './pages/public/PublicServicesPage';
import { AdminPermissionKey } from './types/smm';
import { hasAdminPermission } from './utils/rbac';

function AuthLoadingScreen() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[var(--bg)] text-[var(--text)]">
      <Loader2 className="w-7 h-7 animate-spin text-[var(--primary)]" />
      <p className="text-xs font-medium text-[var(--text-muted)]">Verifying Firebase session & role...</p>
    </div>
  );
}

function PublicMaintenanceGuard({ children }: { children: React.ReactNode }) {
  const { loading, isAdmin } = useAuth();
  const { siteSettings } = useAppState();
  if (!loading && siteSettings.maintenanceMode && !isAdmin) {
    return <MaintenancePage />;
  }
  return <>{children}</>;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { loading, isAuthenticated, isAdmin } = useAuth();
  const { siteSettings } = useAppState();
  const location = useLocation();
  if (loading) return <AuthLoadingScreen />;
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }
  if (siteSettings.maintenanceMode && !isAdmin) {
    return <MaintenancePage />;
  }
  return <>{children}</>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { loading, isAuthenticated, isAdmin, logout } = useAuth();
  const { adminSessionExpired, sessionDuration } = useAppState();

  if (loading) return <AuthLoadingScreen />;
  if (!isAuthenticated || !isAdmin) {
    // Keep /admin strictly hidden from non-admins and logged-out visitors
    return <NotFoundPage />;
  }
  if (adminSessionExpired) {
    const limitLabel = sessionDuration === '7d' ? '7 days' : '12 hours';
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--text)]">
        <div
          className="max-w-md w-full p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4 text-center"
          style={{ boxShadow: 'var(--shadow-lg)' }}
        >
          <div
            className="w-12 h-12 rounded-full mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' }}
          >
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-display font-bold text-[var(--text)]">
            Admin Session Expired ({sessionDuration === '7d' ? '7d' : '12h'} Limit)
          </h1>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            For security, administrator sessions expire automatically after {limitLabel}. Sign out and authenticate again to resume administrative actions.
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => logout()}
              className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              Re-authenticate
            </button>
          </div>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

function PermissionGuard({
  perm,
  ownerOnly,
  children,
}: {
  perm?: AdminPermissionKey;
  ownerOnly?: boolean;
  children: React.ReactNode;
}) {
  const { role, permissions } = useAuth();
  if (ownerOnly && role !== 'owner') {
    return <NotFoundPage />;
  }
  if (perm && !hasAdminPermission(role, permissions, perm)) {
    return <NotFoundPage />;
  }
  return <>{children}</>;
}

function AppRouterContent() {
  return (
    <>
      <Routes>
              {/* Public Website Routes */}
              <Route
                element={
                  <PublicMaintenanceGuard>
                    <PublicLayout />
                  </PublicMaintenanceGuard>
                }
              >
                <Route path="/" element={<LandingPage />} />
                <Route path="/services" element={<PublicServicesPage />} />
                <Route path="/terms" element={<LegalPage type="terms" />} />
                <Route path="/privacy" element={<LegalPage type="privacy" />} />
                <Route path="/refund-policy" element={<LegalPage type="refund" />} />
              </Route>

              {/* Auth Split-Screen Routes */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/admin/login" element={<AdminLoginPage />} />

              {/* User Dashboard Routes */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<DashboardOverview />} />
                <Route path="new-order" element={<NewOrderPage />} />
                <Route path="orders" element={<OrdersPage />} />
                <Route path="services" element={<DashboardServicesPage />} />
                <Route path="add-funds" element={<AddFundsPage />} />
                <Route path="transactions" element={<TransactionsPage />} />
                <Route path="tickets" element={<TicketsPage />} />
                <Route path="api" element={<ApiPage />} />
                <Route path="settings" element={<AccountSettingsPage />} />
              </Route>

              {/* Admin Panel Routes */}
              <Route
                path="/admin"
                element={
                  <AdminRoute>
                    <AdminLayout />
                  </AdminRoute>
                }
              >
                <Route index element={<AdminDashboard />} />
                <Route path="dashboard" element={<AdminDashboard />} />
                <Route
                  path="team"
                  element={
                    <PermissionGuard ownerOnly>
                      <AdminTeamPage />
                    </PermissionGuard>
                  }
                />
                <Route
                  path="cms"
                  element={
                    <PermissionGuard perm="manageSettings">
                      <AdminCmsPage />
                    </PermissionGuard>
                  }
                />
                <Route
                  path="providers"
                  element={
                    <PermissionGuard perm="manageProviders">
                      <AdminProvidersPage />
                    </PermissionGuard>
                  }
                />
                <Route
                  path="services"
                  element={
                    <PermissionGuard perm="manageServices">
                      <AdminServicesPage />
                    </PermissionGuard>
                  }
                />
                <Route
                  path="users"
                  element={
                    <PermissionGuard perm="manageUsers">
                      <AdminUsersPage />
                    </PermissionGuard>
                  }
                />
                <Route
                  path="orders"
                  element={
                    <PermissionGuard perm="manageOrders">
                      <AdminOrdersPage />
                    </PermissionGuard>
                  }
                />
                <Route
                  path="order-queue"
                  element={
                    <PermissionGuard perm="manageOrders">
                      <AdminOrderQueuePage />
                    </PermissionGuard>
                  }
                />
                <Route
                  path="payments"
                  element={
                    <PermissionGuard perm="managePayments">
                      <AdminPaymentsPage />
                    </PermissionGuard>
                  }
                />
                <Route
                  path="tickets"
                  element={
                    <PermissionGuard perm="manageTickets">
                      <AdminTicketsPage />
                    </PermissionGuard>
                  }
                />
                <Route
                  path="settings"
                  element={
                    <PermissionGuard perm="manageSettings">
                      <AdminSettingsPage />
                    </PermissionGuard>
                  }
                />
                <Route path="audit-log" element={<AdminAuditLogPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
      <ToastContainer />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <AppStateProvider>
            <BrowserRouter>
              <AppRouterContent />
            </BrowserRouter>
          </AppStateProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
