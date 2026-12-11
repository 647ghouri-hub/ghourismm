import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  DollarSign,
  ListOrdered,
  Loader2,
  PlugZap,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { AdminAnalyticsChart } from '../../components/admin/AdminAnalyticsChart';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAppState } from '../../context/AppStateContext';
import { computeProfitReport } from '../../utils/autoPurchase';
import { formatCurrency } from '../../utils/smm';

export function AdminDashboard() {
  const {
    orders,
    users,
    providers,
    paymentProofs,
    auditLogs,
    siteSettings,
    adminRole,
    securityAlerts,
    clearSecurityAlerts,
    syncOrdersNow,
  } = useAppState();
  const [syncing, setSyncing] = useState(false);
  const [clearingAlerts, setClearingAlerts] = useState(false);
  const cs = siteSettings.currencySymbol;

  const profitReport = useMemo(() => computeProfitReport(orders, providers), [orders, providers]);

  const pendingProofs = paymentProofs.filter((p) => p.status === 'Pending');
  const totalProviderBalance = providers.reduce((sum, p) => sum + p.balance, 0);
  const totalUserWalletBalance = users.reduce((sum, u) => sum + (u.balance || 0), 0);
  const balanceCoverageDiff = totalProviderBalance - totalUserWalletBalance;

  const needsReviewCount = orders.filter((o) => o.status === 'Needs Review').length;
  const awaitingStockCount = orders.filter((o) => o.status === 'Pending - Awaiting Stock').length;
  const lowBalanceProviders = providers.filter((p) => p.enabled && p.lowBalanceAlert);

  const handleSyncNow = async () => {
    setSyncing(true);
    await syncOrdersNow();
    setSyncing(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">Platform Overview &amp; Profit</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Real-time margin, provider liquidity vs customer liabilities, and automated order health.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(needsReviewCount > 0 || awaitingStockCount > 0) && (
            <Link
              to="/admin/order-queue"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)]"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                Queue: {needsReviewCount} Review · {awaitingStockCount} Stock Wait
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer disabled:opacity-60"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[var(--primary)]" />
            )}
            <span>{syncing ? 'Syncing Orders...' : 'Sync Orders Now'}</span>
          </button>
        </div>
      </div>

      {/* Owner-Only Security Alerts for /admin/login Attempts */}
      {adminRole === 'owner' && securityAlerts.length > 0 && (
        <div
          role="alert"
          className="p-4 rounded-[var(--radius)] border border-[var(--border)] space-y-2.5 text-xs"
          style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                Security Alert: {securityAlerts.length} unauthorized /admin/login attempt event(s) logged
              </span>
            </div>
            <button
              type="button"
              disabled={clearingAlerts}
              onClick={async () => {
                setClearingAlerts(true);
                await clearSecurityAlerts();
                setClearingAlerts(false);
              }}
              className="px-2.5 py-1 rounded font-semibold underline cursor-pointer disabled:opacity-60"
            >
              {clearingAlerts ? 'Clearing...' : 'Dismiss Alerts'}
            </button>
          </div>
          <div className="space-y-1 text-[11px] font-mono">
            {securityAlerts.slice(0, 4).map((al) => (
              <div key={al.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  [{al.type}] email: {al.emailAttempted} · ip: {al.ip} · attempts: {al.count}
                </span>
                <span>{al.createdAt}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Low Balance / Queue Warnings */}
      {lowBalanceProviders.length > 0 && (
        <div
          role="alert"
          className="p-4 rounded-[var(--radius)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
        >
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{lowBalanceProviders.length} provider(s) below balance threshold:</strong>{' '}
              {lowBalanceProviders
                .map((p) => `${p.name} (${formatCurrency(p.balance, 2, p.currency)})`)
                .join(', ')}
            </span>
          </div>
          <Link to="/admin/providers" className="font-semibold underline">
            Inspect Providers →
          </Link>
        </div>
      )}

      {/* Admin KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {[
          {
            label: 'Total Users',
            value: String(users.length),
            sub: `${users.filter((u) => u.status === 'Active').length} active accounts`,
            icon: Users,
          },
          {
            label: 'Orders Today',
            value: String(profitReport.today.ordersCount),
            sub: `${orders.length} total tracked orders`,
            icon: ListOrdered,
          },
          {
            label: 'All-Time Revenue',
            value: formatCurrency(profitReport.allTime.revenue, 2, siteSettings.currency, cs),
            sub: `${pendingProofs.length} pending proofs (${formatCurrency(pendingProofs.reduce((s, p) => s + p.amount, 0), 2, siteSettings.currency, cs)})`,
            icon: DollarSign,
          },
          {
            label: 'Net Profit',
            value: formatCurrency(profitReport.allTime.profit, 2, siteSettings.currency, cs),
            sub: `Cost: ${formatCurrency(profitReport.allTime.cost, 2, siteSettings.currency, cs)}`,
            icon: TrendingUp,
          },
          {
            label: 'User Wallets vs Providers',
            value: `${formatCurrency(totalUserWalletBalance, 2, siteSettings.currency, cs)} / ${formatCurrency(totalProviderBalance, 2, siteSettings.currency, cs)}`,
            sub:
              balanceCoverageDiff < 0
                ? `Provider shortfall: ${formatCurrency(Math.abs(balanceCoverageDiff), 2, siteSettings.currency, cs)}`
                : `Surplus: ${formatCurrency(balanceCoverageDiff, 2, siteSettings.currency, cs)}`,
            icon: Wallet,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)]"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">{kpi.label}</span>
                <span className="w-8 h-8 rounded-[calc(var(--radius)-4px)] bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 text-xl sm:text-2xl font-display font-bold text-[var(--text)] tabular-nums truncate">
                {kpi.value}
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">{kpi.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Profit Time Windows: Today / Week / Month */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { title: 'Today (UTC)', data: profitReport.today },
          { title: 'Last 7 Days', data: profitReport.week },
          { title: 'Last 30 Days', data: profitReport.month },
        ].map((win) => (
          <div
            key={win.title}
            className="p-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-2"
            style={{ boxShadow: 'var(--shadow)' }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-muted)]">{win.title}</span>
              <span className="text-xs font-mono text-[var(--text-muted)]">{win.data.ordersCount} orders</span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
              <div>
                <span className="block text-[11px] text-[var(--text-muted)]">Revenue</span>
                <span className="font-mono font-bold text-[var(--text)] tabular-nums">
                  {formatCurrency(win.data.revenue, 2, siteSettings.currency, cs)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-[var(--text-muted)]">Cost</span>
                <span className="font-mono font-semibold text-[var(--text-muted)] tabular-nums">
                  {formatCurrency(win.data.cost, 2, siteSettings.currency, cs)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-[var(--text-muted)]">Profit</span>
                <span
                  className="font-mono font-bold tabular-nums"
                  style={{ color: win.data.profit >= 0 ? 'var(--success-text)' : 'var(--danger-text)' }}
                >
                  {formatCurrency(win.data.profit, 2, siteSettings.currency, cs)}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Recharts Revenue & Order Volume Analytics */}
      <AdminAnalyticsChart
        orders={orders}
        currency={siteSettings.currency}
        currencySymbol={siteSettings.currencySymbol}
      />

      {/* Profit Per Provider & Top Services */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div
          className="lg:col-span-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">Profit by Provider</h2>
              <p className="text-xs text-[var(--text-muted)]">Revenue, wholesale cost, and margin per upstream</p>
            </div>
            <PlugZap className="w-4 h-4 text-[var(--primary)]" />
          </div>
          <div className="divide-y divide-[var(--border)]">
            {profitReport.byProvider.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">No order financials yet.</div>
            ) : (
              profitReport.byProvider.map((row) => (
                <div key={row.providerId} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--text)] truncate">{row.providerName}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{row.ordersCount} orders</div>
                  </div>
                  <div className="flex items-center gap-4 font-mono tabular-nums shrink-0">
                    <span className="text-[var(--text-muted)]">
                      Rev {formatCurrency(row.revenue, 2, siteSettings.currency, cs)}
                    </span>
                    <span className="text-[var(--text-muted)]">
                      Cost {formatCurrency(row.cost, 2, siteSettings.currency, cs)}
                    </span>
                    <span
                      className="font-bold"
                      style={{ color: row.profit >= 0 ? 'var(--success-text)' : 'var(--danger-text)' }}
                    >
                      +{formatCurrency(row.profit, 2, siteSettings.currency, cs)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div
          className="lg:col-span-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">Top Profitable Services</h2>
              <p className="text-xs text-[var(--text-muted)]">Highest net-margin services across recent orders</p>
            </div>
            <TrendingUp className="w-4 h-4 text-[var(--primary)]" />
          </div>
          <div className="divide-y divide-[var(--border)]">
            {profitReport.topServices.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">No service sales recorded yet.</div>
            ) : (
              profitReport.topServices.map((svc) => (
                <div key={`${svc.serviceId}-${svc.serviceName}`} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--text)] truncate">
                      #{svc.serviceId} · {svc.serviceName}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">{svc.ordersCount} orders</div>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                    <span className="text-[var(--text-muted)]">
                      {formatCurrency(svc.revenue, 2, siteSettings.currency, cs)}
                    </span>
                    <span
                      className="font-bold"
                      style={{ color: svc.profit >= 0 ? 'var(--success-text)' : 'var(--danger-text)' }}
                    >
                      {formatCurrency(svc.profit, 2, siteSettings.currency, cs)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Pending Proofs + Provider Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div
          className="lg:col-span-7 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">Manual Deposit Queue</h2>
              <p className="text-xs text-[var(--text-muted)]">Receipts waiting for administrator approval</p>
            </div>
            <Link to="/admin/payments" className="text-xs font-semibold text-[var(--primary)] hover:underline">
              Review Queue →
            </Link>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {paymentProofs.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
                No payment proofs submitted yet.
              </div>
            ) : (
              paymentProofs.slice(0, 5).map((p) => (
                <div key={p.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text)] truncate">
                      {p.userEmail} · <span className="font-mono">{formatCurrency(p.amount, 2, siteSettings.currency, cs)}</span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] font-mono truncate">
                      {p.id} · {p.method} · {p.referenceId}
                    </div>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
              ))
            )}
          </div>
        </div>

        <div
          className="lg:col-span-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">Provider API Health</h2>
              <p className="text-xs text-[var(--text-muted)]">Upstream balances and low-balance thresholds</p>
            </div>
            <Link to="/admin/providers" className="text-xs font-semibold text-[var(--primary)] hover:underline">
              Manage →
            </Link>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {providers.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
                No providers connected yet. Add one under Providers.
              </div>
            ) : (
              providers.map((prov) => (
                <div key={prov.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text)] truncate">{prov.name}</div>
                    <div className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                      Bal: {formatCurrency(prov.balance, 2, prov.currency)} (min {formatCurrency(prov.lowBalanceThreshold, 2, prov.currency)}) · {prov.latencyMs}ms
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {prov.lowBalanceAlert && <StatusBadge status="Low Balance" />}
                    <StatusBadge status={prov.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Audit Activity */}
      <div
        className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">Recent Audit Events</h2>
            <p className="text-xs text-[var(--text-muted)]">Latest configuration, balance, and provider actions</p>
          </div>
          <Link to="/admin/audit-log" className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline">
            <span>Full Log</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {auditLogs.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
              Audit events will appear here as administrative actions occur.
            </div>
          ) : (
            auditLogs.slice(0, 5).map((log) => (
              <div key={log.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <span className="font-semibold text-[var(--text)]">{log.action}</span>
                  <span className="text-[var(--text-muted)]"> on {log.target} — {log.detail}</span>
                </div>
                <span className="font-mono text-xs text-[var(--text-muted)]">{log.timestamp}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
