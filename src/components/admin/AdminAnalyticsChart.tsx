import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SmmOrder } from '../../types/smm';
import { computeDailyAnalyticsSeries, type DailyAnalyticsPoint } from '../../utils/autoPurchase';
import { formatCurrency, resolveCurrencySymbol } from '../../utils/smm';

interface AdminAnalyticsChartProps {
  orders: SmmOrder[];
  currency: string;
  currencySymbol?: string;
}

type RangeOption = 7 | 14 | 30;

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: DailyAnalyticsPoint }>;
  currency: string;
  currencySymbol?: string;
}

function CustomAnalyticsTooltip({ active, payload, currency, currencySymbol }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div
      className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs shadow-lg"
      style={{ boxShadow: 'var(--shadow-lg)' }}
    >
      <div className="mb-1.5 flex items-center justify-between gap-4 border-b border-[var(--border)] pb-1">
        <span className="font-semibold text-[var(--text)]">{point.label}</span>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">{point.dateKey}</span>
      </div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
            <span className="h-2 w-2 rounded-xs bg-[var(--primary)]" />
            Revenue
          </span>
          <span className="font-semibold text-[var(--text)]">
            {formatCurrency(point.revenue, 2, currency, currencySymbol)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
            <span className="h-2 w-2 rounded-xs bg-[var(--success)]" />
            Net Profit
          </span>
          <span
            className="font-semibold"
            style={{ color: point.profit >= 0 ? 'var(--success-text)' : 'var(--danger-text)' }}
          >
            {formatCurrency(point.profit, 2, currency, currencySymbol)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
            <span className="h-2 w-2 rounded-xs bg-[var(--secondary)]" />
            Orders
          </span>
          <span className="font-semibold text-[var(--text)]">{point.ordersCount}</span>
        </div>
      </div>
    </div>
  );
}

export function AdminAnalyticsChart({ orders, currency, currencySymbol }: AdminAnalyticsChartProps) {
  const [rangeDays, setRangeDays] = useState<RangeOption>(14);

  const series = useMemo(() => computeDailyAnalyticsSeries(orders, rangeDays), [orders, rangeDays]);

  const windowSummary = useMemo(
    () =>
      series.reduce(
        (acc, pt) => ({
          revenue: acc.revenue + pt.revenue,
          profit: acc.profit + pt.profit,
          ordersCount: acc.ordersCount + pt.ordersCount,
        }),
        { revenue: 0, profit: 0, ordersCount: 0 }
      ),
    [series]
  );

  const symbol = resolveCurrencySymbol(currency, currencySymbol);

  return (
    <section
      aria-label="Revenue and order volume analytics"
      className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
      style={{ boxShadow: 'var(--shadow)' }}
    >
      <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[var(--primary)] shrink-0" />
            <h2 className="text-base font-semibold text-[var(--text)]">Revenue &amp; Order Volume</h2>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Daily gross revenue, net margin, and order throughput across the last {rangeDays} UTC days
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="hidden sm:flex items-center gap-4 text-xs font-mono tabular-nums border-r border-[var(--border)] pr-4">
            <div>
              <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                {rangeDays}D Revenue
              </span>
              <span className="font-bold text-[var(--text)]">
                {formatCurrency(windowSummary.revenue, 2, currency, currencySymbol)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                {rangeDays}D Profit
              </span>
              <span
                className="font-bold"
                style={{ color: windowSummary.profit >= 0 ? 'var(--success-text)' : 'var(--danger-text)' }}
              >
                {formatCurrency(windowSummary.profit, 2, currency, currencySymbol)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Orders
              </span>
              <span className="font-bold text-[var(--text)]">{windowSummary.ordersCount}</span>
            </div>
          </div>

          <div
            role="group"
            aria-label="Analytics date range"
            className="inline-flex items-center rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] p-0.5 text-xs"
          >
            {([7, 14, 30] as RangeOption[]).map((days) => {
              const active = rangeDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRangeDays(days)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 font-mono font-semibold rounded-[calc(var(--radius)-4px)] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {days}D
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="p-5">
        {orders.length === 0 ? (
          <div className="h-[260px] flex flex-col items-center justify-center text-center px-4 border border-dashed border-[var(--border)] rounded-[var(--radius)] bg-[var(--bg)]">
            <BarChart3 className="w-7 h-7 text-[var(--text-muted)] mb-2" />
            <p className="text-sm font-semibold text-[var(--text)]">No order activity recorded yet</p>
            <p className="text-xs text-[var(--text-muted)] max-w-md mt-1">
              Daily revenue, net profit curves, and order volume bars populate automatically as customer orders arrive.
            </p>
            <Link
              to="/admin/order-queue"
              className="mt-3 inline-flex items-center px-3 py-1.5 text-xs font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)]"
            >
              Inspect Order Queue
            </Link>
          </div>
        ) : (
          <>
            <div className="w-full min-w-0 h-[280px]">
              <ResponsiveContainer width="100%" height={280}>
                <ComposedChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="adminRevenueGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="var(--primary)" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="adminProfitGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--success)" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="var(--success)" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: 'var(--border)' }}
                    minTickGap={18}
                  />
                  <YAxis
                    yAxisId="money"
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={58}
                    tickFormatter={(v: number) => `${symbol}${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
                  />
                  <YAxis
                    yAxisId="orders"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={36}
                  />
                  <Tooltip
                    content={<CustomAnalyticsTooltip currency={currency} currencySymbol={currencySymbol} />}
                    cursor={{ stroke: 'var(--border)', strokeWidth: 1 }}
                  />
                  <Bar
                    yAxisId="orders"
                    dataKey="ordersCount"
                    name="Order Volume"
                    fill="var(--secondary)"
                    fillOpacity={0.25}
                    radius={[4, 4, 0, 0]}
                    barSize={rangeDays === 30 ? 10 : rangeDays === 14 ? 18 : 26}
                  />
                  <Area
                    yAxisId="money"
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="var(--primary)"
                    strokeWidth={2.2}
                    fill="url(#adminRevenueGrad)"
                    activeDot={{ r: 4, strokeWidth: 0, fill: 'var(--primary)' }}
                  />
                  <Area
                    yAxisId="money"
                    type="monotone"
                    dataKey="profit"
                    name="Net Profit"
                    stroke="var(--success)"
                    strokeWidth={2}
                    fill="url(#adminProfitGrad)"
                    activeDot={{ r: 4, strokeWidth: 0, fill: 'var(--success)' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-3 pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
              <div className="flex flex-wrap items-center gap-5">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--primary)]" />
                  Revenue ({currency})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--success)]" />
                  Net Profit ({currency})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--secondary)] opacity-50" />
                  Order Volume (right axis)
                </span>
              </div>
              <span className="font-mono text-[11px] tabular-nums">
                Canceled/refunded orders automatically excluded from net revenue
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
