import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, DollarSign, ListOrdered, PlusCircle, TrendingUp, Wallet } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAppState } from '../../context/AppStateContext';

export function DashboardOverview() {
  const { userBalance, userTier, orders, transactions, displayCurrency, formatPrice } = useAppState();
  const [chartMetric, setChartMetric] = useState<'spend' | 'orders'>('spend');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeOrdersCount = useMemo(
    () => orders.filter((o) => ['Pending', 'Processing', 'In Progress'].includes(o.status)).length,
    [orders]
  );

  const completedOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'Completed').length,
    [orders]
  );

  const totalSpent = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'Order')
        .reduce((acc, t) => acc + Math.abs(t.amount), 0),
    [transactions]
  );

  const chartData = useMemo(() => {
    const days: Array<{ key: string; day: string; spend: number; orders: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const key = `${yyyy}-${mm}-${dd}`;
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      days.push({ key, day: label, spend: 0, orders: 0 });
    }
    for (const o of orders) {
      const datePart = o.createdAt.slice(0, 10);
      const bucket = days.find((b) => b.key === datePart);
      if (bucket) {
        bucket.orders += 1;
        bucket.spend += Number(o.charge || 0);
      }
    }
    return days;
  }, [orders]);

  const maxChartVal = useMemo(() => {
    return Math.max(...chartData.map((d) => d[chartMetric]), 1);
  }, [chartData, chartMetric]);

  const recentOrders = orders.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          {
            label: 'Available Balance',
            value: formatPrice(userBalance, 2),
            sub: 'Ready for instant orders',
            icon: Wallet,
            action: (
              <Link to="/dashboard/add-funds" className="text-xs font-semibold text-[var(--primary)] hover:underline">
                + Add Funds
              </Link>
            ),
          },
          {
            label: 'Total Orders Placed',
            value: orders.length.toLocaleString(),
            sub: `${completedOrdersCount} completed orders`,
            icon: ListOrdered,
          },
          {
            label: 'Active Queue',
            value: String(activeOrdersCount),
            sub: 'Pending, Processing & In Progress',
            icon: TrendingUp,
          },
          {
            label: 'Lifetime Spend',
            value: formatPrice(totalSpent, 2),
            sub: `${userTier} wholesale tier`,
            icon: DollarSign,
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] theme-transition"
              style={{ boxShadow: 'var(--shadow)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">{stat.label}</span>
                <span className="w-8 h-8 rounded-[calc(var(--radius)-4px)] bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 text-2xl font-display font-bold text-[var(--text)] tabular-nums">
                {stat.value}
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <span>{stat.sub}</span>
                {stat.action}
              </div>
            </div>
          );
        })}
      </div>

      {/* Chart + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div
          className="lg:col-span-8 p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] flex flex-col justify-between"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">7-Day Campaign Activity</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Daily {chartMetric === 'spend' ? `wallet spend (${displayCurrency})` : 'orders submitted'}
              </p>
            </div>
            <div className="inline-flex p-1 rounded-[calc(var(--radius)-2px)] bg-[var(--surface)] border border-[var(--border)]">
              <button
                type="button"
                onClick={() => setChartMetric('spend')}
                className={`px-3 py-1 text-xs font-medium rounded-[calc(var(--radius)-4px)] cursor-pointer transition-colors ${
                  chartMetric === 'spend'
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                Spend ({displayCurrency})
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('orders')}
                className={`px-3 py-1 text-xs font-medium rounded-[calc(var(--radius)-4px)] cursor-pointer transition-colors ${
                  chartMetric === 'orders'
                    ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                Orders
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end h-48 pt-6">
            {chartData.map((d, idx) => {
              const pct = d[chartMetric] === 0 ? 8 : Math.max(12, Math.round((d[chartMetric] / maxChartVal) * 100));
              const isHovered = hoveredIdx === idx;
              return (
                <div
                  key={d.key}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="flex flex-col items-center justify-end h-full relative group"
                >
                  {isHovered && (
                    <div
                      className="absolute -top-7 px-2 py-1 rounded text-[11px] font-mono font-semibold bg-[var(--text)] text-[var(--bg)] whitespace-nowrap z-10 tabular-nums"
                    >
                      {chartMetric === 'spend' ? formatPrice(d.spend, 2) : `${d.orders} ord`}
                    </div>
                  )}
                  <div className="w-full max-w-[44px] flex-1 flex items-end">
                    <div
                      className="w-full rounded-t-md transition-all duration-200"
                      style={{
                        height: `${pct}%`,
                        background: isHovered ? 'var(--gradient)' : 'var(--primary)',
                        opacity: isHovered ? 1 : d[chartMetric] === 0 ? 0.25 : 0.85,
                      }}
                    />
                  </div>
                  <span className="mt-2 text-xs text-[var(--text-muted)] font-medium">{d.day}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Quick Launch Card */}
        <div
          className="lg:col-span-4 p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] flex flex-col justify-between"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">Quick Campaign Launch</h2>
            <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
              Submit a new social growth order or replenish your wallet balance in seconds.
            </p>
            <div className="mt-5 space-y-2.5">
              <Link
                to="/dashboard/new-order"
                className="w-full inline-flex items-center justify-between px-4 py-3 rounded-[var(--radius)] text-sm font-semibold transition-opacity hover:opacity-95"
                style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
              >
                <span className="inline-flex items-center gap-2">
                  <PlusCircle className="w-4 h-4" />
                  <span>Place New Order</span>
                </span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/dashboard/add-funds"
                className="w-full inline-flex items-center justify-between px-4 py-2.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-sm font-medium text-[var(--text)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-[var(--primary)]" />
                  <span>Add Funds (Manual Proof)</span>
                </span>
                <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" />
              </Link>
              <Link
                to="/dashboard/api"
                className="w-full inline-flex items-center justify-between px-4 py-2.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-sm font-medium text-[var(--text)]"
              >
                <span>View Reseller API Docs</span>
                <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" />
              </Link>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[var(--border)] flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--success-text)' }} />
            <span>Auto-refund protection enabled on all orders.</span>
          </div>
        </div>
      </div>

      {/* Recent Orders */}
      <div
        className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">Recent Orders</h2>
            <p className="text-xs text-[var(--text-muted)]">Latest 5 submissions across your workspace</p>
          </div>
          <Link
            to="/dashboard/orders"
            className="text-xs font-semibold text-[var(--primary)] hover:underline whitespace-nowrap"
          >
            View All Orders →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-[var(--surface)] border-b border-[var(--border)]">
              <tr>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)]">ID</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)]">Service</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)]">Link</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)] text-right">Qty</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)] text-right">Charge</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--text-muted)]">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {recentOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                    No orders placed yet.{' '}
                    <Link to="/dashboard/new-order" className="font-semibold text-[var(--primary)] hover:underline">
                      Launch your first order →
                    </Link>
                  </td>
                </tr>
              ) : (
                recentOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-[var(--card-hover)] transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                      #{order.id}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--text)] max-w-[240px] truncate">
                      {order.serviceName}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)] max-w-[180px] truncate">
                      {order.link}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {order.quantity.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-xs tabular-nums">
                      {formatPrice(order.charge, 2)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={order.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
