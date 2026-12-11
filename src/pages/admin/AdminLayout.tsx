import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Crown,
  FileSearch,
  LayoutGrid,
  LayoutTemplate,
  Layers,
  ListOrdered,
  LogOut,
  Menu,
  MessageSquare,
  PlugZap,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ThemeSwitcher } from '../../components/ui/ThemeSwitcher';
import { useAppState } from '../../context/AppStateContext';
import type { AdminPermissionKey } from '../../types/smm';
import { hasAdminPermission } from '../../utils/rbac';

interface AdminNavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  requiredPerm?: AdminPermissionKey;
  ownerOnly?: boolean;
}

const ADMIN_NAV: AdminNavItem[] = [
  { to: '/admin/dashboard', label: 'Overview', icon: LayoutGrid },
  { to: '/admin/providers', label: 'Providers', icon: PlugZap, requiredPerm: 'manageProviders' },
  { to: '/admin/services', label: 'Services & Margin', icon: Layers, requiredPerm: 'manageServices' },
  { to: '/admin/users', label: 'Users', icon: Users, requiredPerm: 'manageUsers' },
  { to: '/admin/orders', label: 'Orders', icon: ListOrdered, requiredPerm: 'manageOrders' },
  { to: '/admin/order-queue', label: 'Order Queue', icon: AlertOctagon, requiredPerm: 'manageOrders' },
  { to: '/admin/payments', label: 'Payments', icon: CreditCard, requiredPerm: 'managePayments' },
  { to: '/admin/tickets', label: 'Tickets', icon: MessageSquare, requiredPerm: 'manageTickets' },
  { to: '/admin/cms', label: 'CMS & Legal', icon: LayoutTemplate, requiredPerm: 'manageSettings' },
  { to: '/admin/settings', label: 'Settings', icon: Settings, requiredPerm: 'manageSettings' },
  { to: '/admin/team', label: 'Team (Owner)', icon: Crown, ownerOnly: true },
  { to: '/admin/audit-log', label: 'Audit Log', icon: FileSearch },
];

export function AdminLayout() {
  const {
    orders,
    providers,
    paymentProofs,
    tickets,
    iamErrorBanner,
    dismissIamBanner,
    userEmail,
    adminRole,
    adminPermissions,
    sessionDuration,
    siteSettings,
    logoutUser,
  } = useAppState();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await logoutUser();
    navigate('/login', { replace: true });
  };

  const visibleNav = ADMIN_NAV.filter((item) => {
    if (item.ownerOnly) return adminRole === 'owner';
    if (item.requiredPerm) return hasAdminPermission(adminRole, adminPermissions, item.requiredPerm);
    return true;
  });

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const queueAttentionCount = orders.filter((o) =>
    ['Pending', 'Pending - Awaiting Stock', 'Failed', 'Needs Review'].includes(o.status)
  ).length;
  const lowBalanceProviders = providers.filter((p) => p.enabled && p.lowBalanceAlert);
  const pendingPaymentsCount = paymentProofs.filter((p) => p.status === 'Pending').length;
  const openTicketsCount = tickets.filter((t) => t.status === 'Open').length;

  const currentNav =
    visibleNav.find((n) =>
      n.to === '/admin/dashboard'
        ? location.pathname === '/admin' || location.pathname === '/admin/dashboard'
        : location.pathname.startsWith(n.to)
    ) ?? visibleNav[0];

  const renderLinks = (isCollapsed: boolean) => (
    <nav className="flex-1 min-h-0 px-2.5 py-3 space-y-1 overflow-y-auto overscroll-contain" aria-label="Admin navigation">
      {visibleNav.map((item) => {
        const Icon = item.icon;
        const badgeCount =
          item.to === '/admin/order-queue'
            ? queueAttentionCount
            : item.to === '/admin/payments'
              ? pendingPaymentsCount
              : item.to === '/admin/tickets'
                ? openTicketsCount
                : 0;
        const forceActive = item.to === '/admin/dashboard' && location.pathname === '/admin';
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            title={isCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              `flex items-center justify-between gap-2.5 px-3 py-2 rounded-[calc(var(--radius)-2px)] text-sm font-medium transition-colors whitespace-nowrap ${
                isActive || forceActive
                  ? 'bg-[var(--primary)] text-[var(--primary-fg)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)]'
              } ${isCollapsed ? 'justify-center px-2' : ''}`
            }
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <Icon className="w-4 h-4 shrink-0" />
              {!isCollapsed && <span className="truncate">{item.label}</span>}
            </span>
            {!isCollapsed && badgeCount > 0 && (
              <span className="text-[11px] font-mono font-bold tabular-nums opacity-90">
                {badgeCount}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="h-dvh overflow-hidden flex bg-[var(--bg)] text-[var(--text)] theme-transition">
      {/* Admin Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 h-full overflow-hidden border-r border-[var(--border)] bg-[var(--card)] theme-transition transition-[width] duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[256px]'
        }`}
      >
        <div
          className={`h-16 shrink-0 flex items-center px-4 border-b border-[var(--border)] ${
            collapsed ? 'justify-center' : 'justify-between'
          }`}
          style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
        >
          <Link to="/admin" className="inline-flex items-center gap-2.5 font-bold whitespace-nowrap overflow-hidden">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            {!collapsed && <span className="font-display text-base truncate">{siteSettings.siteName} Admin</span>}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse admin sidebar"
              className="p-1 rounded-md hover:bg-white/15 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="px-2.5 pt-2.5 flex justify-center">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand admin sidebar"
              className="p-2 rounded-md text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {renderLinks(collapsed)}

        <div className="shrink-0 p-3 border-t border-[var(--border)] space-y-1">
          <Link
            to="/dashboard"
            title={collapsed ? 'User Dashboard' : undefined}
            className={`flex items-center gap-2.5 px-3 py-2 rounded-[calc(var(--radius)-2px)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] whitespace-nowrap ${
              collapsed ? 'justify-center px-2' : ''
            }`}
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Exit to User Panel</span>}
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            title={collapsed ? 'Sign Out' : undefined}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[calc(var(--radius)-2px)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--card-hover)] whitespace-nowrap cursor-pointer ${
              collapsed ? 'justify-center px-2' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-[60] lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/55"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2 }}
              className="relative z-10 w-72 max-w-[82vw] flex flex-col bg-[var(--card)] border-r border-[var(--border)] h-full overflow-hidden"
            >
              <div
                className="h-16 shrink-0 px-4 flex items-center justify-between"
                style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
              >
                <span className="inline-flex items-center gap-2 font-display font-bold truncate">
                  <ShieldCheck className="w-5 h-5 shrink-0" />
                  <span className="truncate">{siteSettings.siteName} Admin</span>
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close admin sidebar"
                  className="p-1.5 rounded-md hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {renderLinks(false)}
              <div className="p-3 border-t border-[var(--border)] space-y-1">
                <Link
                  to="/dashboard"
                  className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Exit to User Panel</span>
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--danger-text)] cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto overscroll-contain">
        <header className="sticky top-0 z-30 shrink-0 h-16 px-4 sm:px-6 border-b border-[var(--border)] bg-[var(--surface)]/92 backdrop-blur-md flex items-center justify-between gap-4 theme-transition">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden p-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-xs font-medium text-[var(--primary)] hidden sm:flex items-center gap-2 truncate">
                <span>{userEmail || 'Verified Admin'}</span>
                <span>·</span>
                <span>{sessionDuration === '7d' ? '7d' : '12h'} Session</span>
              </div>
              <h1 className="text-base sm:text-lg font-display font-bold text-[var(--text)] truncate">
                {currentNav?.label || 'Overview'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span
              data-testid="admin-role-badge"
              className={
                adminRole === 'owner'
                  ? 'inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider rounded-md border border-amber-500/40 bg-amber-500/15 text-amber-500'
                  : 'inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider rounded-md border border-purple-500/40 bg-purple-500/15 text-purple-400'
              }
            >
              {adminRole === 'owner' ? (
                <>
                  <Crown className="w-3.5 h-3.5" />
                  <span>OWNER</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>ADMIN</span>
                </>
              )}
            </span>
            <Link
              to="/dashboard"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>User Panel</span>
            </Link>
            <ThemeSwitcher compact />
          </div>
        </header>

        {iamErrorBanner && (
          <div
            role="alert"
            className="px-4 sm:px-6 py-2.5 border-b border-[var(--border)] flex items-start justify-between gap-2.5 text-xs"
            style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' }}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{iamErrorBanner}</span>
            </div>
            <button
              type="button"
              onClick={dismissIamBanner}
              aria-label="Dismiss diagnostic notice"
              className="p-0.5 rounded hover:bg-black/10 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {lowBalanceProviders.length > 0 && (
          <div
            role="alert"
            className="px-4 sm:px-6 py-2.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs font-medium"
            style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Low Provider Balance Alert:{' '}
                {lowBalanceProviders
                  .map((p) => `${p.name} ($${p.balance.toFixed(2)} < $${p.lowBalanceThreshold.toFixed(2)})`)
                  .join(' · ')}
              </span>
            </div>
            <Link to="/admin/providers" className="underline font-semibold whitespace-nowrap">
              Top Up / Check Providers →
            </Link>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
