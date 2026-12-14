import { AlertTriangle, ArrowRight, BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ComputedHouseholdMetrics, HouseholdState } from '../../types/finance';
import { CHART_PALETTE } from '../../data/presets';
import { formatCurrency, formatPercent } from '../../utils/format';
import { Badge, Button, Card, PageHeader, StatCard } from '../ui/Primitives';

export type NavTab =
  | 'overview'
  | 'graphs'
  | 'budget'
  | 'tax'
  | 'deductions'
  | 'balance_sheet'
  | 'portfolio'
  | 'rates';

interface OverviewViewProps {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onNavigate: (tab: NavTab) => void;
}

export function OverviewView({ state, metrics, onNavigate }: OverviewViewProps) {
  const sym = state.rates.currencySymbol;
  const fmt = (v: number, compact = false) => formatCurrency(v, { symbol: sym, compact });
  const isEmpty =
    state.members.length === 0 &&
    state.spendingItems.length === 0 &&
    state.assets.length === 0 &&
    state.etfTargets.length === 0;

  const totalGross = Math.max(metrics.totalIncomeYearly, 1);
  const flowSegments = [
    {
      label: 'Personal Tax',
      value: metrics.householdTotalPersonalTax,
      color: '#E11D48',
      pct: metrics.totalIncomeYearly > 0 ? metrics.householdTotalPersonalTax / totalGross : 0,
    },
    {
      label: 'Extra Super',
      value: metrics.householdExtraSuper,
      color: '#D97706',
      pct: metrics.totalIncomeYearly > 0 ? metrics.householdExtraSuper / totalGross : 0,
    },
    {
      label: 'Spending',
      value: metrics.totalSpendingYearly,
      color: '#4F46E5',
      pct: metrics.totalIncomeYearly > 0 ? metrics.totalSpendingYearly / totalGross : 0,
    },
    {
      label: 'Cash Surplus',
      value: Math.max(0, metrics.surplusPerYear),
      color: '#0F766E',
      pct: metrics.totalIncomeYearly > 0 ? Math.max(0, metrics.surplusPerYear) / totalGross : 0,
    },
  ];

  const spendingChartData = metrics.spendingByCategory
    .filter((c) => c.yearly > 0)
    .sort((a, b) => b.yearly - a.yearly);

  const projectionLast = metrics.projection[metrics.projection.length - 1];
  const hasSpendingChart = spendingChartData.length > 0;
  const hasEtfChart = Boolean(projectionLast && projectionLast.etfTotal > 0);

  const cashFlowSummaryRows = [
    { label: 'Income before tax', value: metrics.totalIncomeYearly, highlight: false, nav: 'budget' as NavTab },
    { label: 'Total personal tax', value: metrics.householdTotalPersonalTax, highlight: false, nav: 'tax' as NavTab },
    { label: 'Extra super after tax', value: metrics.householdNetExtraSuper, highlight: false, nav: 'tax' as NavTab },
    { label: 'Spending', value: metrics.totalSpendingYearly, highlight: false, nav: 'budget' as NavTab },
    { label: 'Surplus per year', value: metrics.surplusPerYear, highlight: true, nav: 'tax' as NavTab },
    { label: 'Surplus per month', value: metrics.surplusPerMonth, highlight: true, nav: 'tax' as NavTab },
  ];

  const positionRows = [
    { label: 'Net worth', value: metrics.netWorth, highlight: true, nav: 'balance_sheet' as NavTab },
    { label: 'Cash in bank', value: metrics.totalCashInBank, highlight: false, nav: 'balance_sheet' as NavTab },
    { label: 'Combined super', value: metrics.totalSuper, highlight: false, nav: 'balance_sheet' as NavTab },
    {
      label: `Emergency fund (${state.balanceSheetSettings.emergencyFundMonths} mo)`,
      value: metrics.emergencyFundTarget,
      highlight: false,
      nav: 'balance_sheet' as NavTab,
    },
    {
      label: `Projected ETFs (${state.portfolioPlan.projectionYears} yrs)`,
      value: projectionLast?.etfTotal ?? 0,
      highlight: false,
      nav: 'portfolio' as NavTab,
    },
  ];

  const needsAttention =
    metrics.unallocatedDeductions > 0 || metrics.totalNotGuaranteedCash > 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Financial Summary"
        actions={
          <>
            <Badge tone="teal">FY {state.rates.financialYear}</Badge>
            <Button variant="secondary" onClick={() => onNavigate('graphs')}>
              <BarChart3 className="h-4 w-4" />
              Graphs
            </Button>
          </>
        }
      />

      {needsAttention && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/60 px-5 py-3.5 text-xs dark:border-amber-800/50 dark:bg-amber-950/30">
          <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {metrics.unallocatedDeductions > 0 && (
                <span>
                  <strong className="tabular-nums">{fmt(metrics.unallocatedDeductions)}</strong> in
                  unallocated tax deductions
                </span>
              )}
              {metrics.totalNotGuaranteedCash > 0 && (
                <span>
                  <strong className="tabular-nums">
                    {fmt(metrics.totalNotGuaranteedCash, true)}
                  </strong>{' '}
                  above bank deposit guarantee limits
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3">
            {metrics.unallocatedDeductions > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('deductions')}
                className="cursor-pointer font-semibold text-amber-900 underline-offset-2 hover:underline dark:text-amber-200"
              >
                Review deductions →
              </button>
            )}
            {metrics.totalNotGuaranteedCash > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('balance_sheet')}
                className="cursor-pointer font-semibold text-amber-900 underline-offset-2 hover:underline dark:text-amber-200"
              >
                Review banks →
              </button>
            )}
          </div>
        </div>
      )}

      {isEmpty && (
        <Card className="border-teal-200/80 bg-teal-50/40 dark:border-teal-800/50 dark:bg-teal-950/20">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Get started</h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Add your household details below to populate cash flow, tax, and net worth.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => onNavigate('rates')}>
                Add Members
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onNavigate('budget')}>
                Add Budget
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onNavigate('balance_sheet')}>
                Add Assets
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onNavigate('portfolio')}>
                ETF Plan
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Hero KPI strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Net Worth"
          value={fmt(metrics.netWorth)}
          subtext={
            metrics.totalAssets > 0 || metrics.totalLiabilities > 0
              ? `Assets ${fmt(metrics.totalAssets, true)} · Debt ${fmt(metrics.totalLiabilities, true)}`
              : undefined
          }
          accent="teal"
          onClick={() => onNavigate('balance_sheet')}
        />
        <StatCard
          label="Annual Surplus"
          value={fmt(metrics.surplusPerYear)}
          subtext={`${fmt(metrics.surplusPerMonth)} / month`}
          accent={metrics.surplusPerYear >= 0 ? 'teal' : 'rose'}
          onClick={() => onNavigate('tax')}
        />
        <StatCard
          label="Annual Income"
          value={fmt(metrics.totalIncomeYearly)}
          subtext={`${fmt(metrics.totalIncomeMonthly)} / month`}
          accent="indigo"
          onClick={() => onNavigate('budget')}
        />
        <StatCard
          label="Personal Tax"
          value={fmt(metrics.householdTotalPersonalTax)}
          subtext={
            metrics.householdGrossIncome > 0
              ? `${formatPercent(metrics.householdTotalPersonalTax / metrics.householdGrossIncome)} effective`
              : undefined
          }
          accent="rose"
          onClick={() => onNavigate('tax')}
        />
      </div>

      {/* Cash Flow Allocation Bar */}
      {metrics.totalIncomeYearly > 0 && (
        <Card>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Cash Flow Allocation
            </h2>
            <Button size="sm" variant="ghost" onClick={() => onNavigate('graphs')}>
              Full charts <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            {flowSegments.map((seg) =>
              seg.pct > 0.002 ? (
                <div
                  key={seg.label}
                  style={{ width: `${Math.min(100, seg.pct * 100)}%`, backgroundColor: seg.color }}
                  title={`${seg.label}: ${fmt(seg.value)} (${formatPercent(seg.pct)})`}
                  className="h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full"
                />
              ) : null
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs tabular-nums">
            {flowSegments.map((seg) => (
              <div key={seg.label} className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="text-slate-500 dark:text-slate-400">{seg.label}</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {fmt(seg.value)}
                </span>
                <span className="text-slate-400">{formatPercent(seg.pct)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 2-Column Summary Tables */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card padding={false}>
          <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Cash Flow</h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {cashFlowSummaryRows.map((row) => (
              <button
                key={row.label}
                type="button"
                onClick={() => onNavigate(row.nav)}
                className={`flex w-full cursor-pointer items-center justify-between px-6 py-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                  row.highlight ? 'bg-teal-50/40 dark:bg-teal-500/5' : ''
                }`}
              >
                <span
                  className={`text-sm ${
                    row.highlight
                      ? 'font-semibold text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {row.label}
                </span>
                <span
                  className={`text-sm tabular-nums ${
                    row.highlight
                      ? row.value >= 0
                        ? 'font-bold text-teal-700 dark:text-teal-400'
                        : 'font-bold text-rose-600 dark:text-rose-400'
                      : 'font-medium text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {fmt(row.value)}
                </span>
              </button>
            ))}
          </div>
        </Card>

        <Card padding={false}>
          <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Position</h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {positionRows.map((row) => (
              <button
                key={row.label}
                type="button"
                onClick={() => onNavigate(row.nav)}
                className={`flex w-full cursor-pointer items-center justify-between px-6 py-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                  row.highlight ? 'bg-indigo-50/40 dark:bg-indigo-500/5' : ''
                }`}
              >
                <span
                  className={`text-sm ${
                    row.highlight
                      ? 'font-semibold text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {row.label}
                </span>
                <span
                  className={`text-sm tabular-nums ${
                    row.highlight
                      ? 'font-bold text-indigo-700 dark:text-indigo-400'
                      : 'font-medium text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {fmt(row.value)}
                </span>
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* Mini Charts Row (only rendered when chart data exists) */}
      {(hasSpendingChart || hasEtfChart) && (
        <div className="grid gap-6 lg:grid-cols-2">
          {hasSpendingChart && (
            <Card>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Spending by Category
                </h2>
                <Button size="sm" variant="ghost" onClick={() => onNavigate('budget')}>
                  Manage <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="grid items-center gap-4 sm:grid-cols-5">
                <div className="h-52 sm:col-span-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={spendingChartData}
                        dataKey="yearly"
                        nameKey="category"
                        innerRadius={48}
                        outerRadius={78}
                        paddingAngle={2}
                      >
                        {spendingChartData.map((_, i) => (
                          <Cell key={i} fill={CHART_PALETTE[i % CHART_PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: number) => [fmt(val), 'Yearly']} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 sm:col-span-3">
                  {spendingChartData.slice(0, 6).map((cat, i) => (
                    <div key={cat.category} className="flex items-center justify-between text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: CHART_PALETTE[i % CHART_PALETTE.length] }}
                        />
                        <span className="truncate text-slate-700 dark:text-slate-300">
                          {cat.category}
                        </span>
                      </div>
                      <div className="ml-3 flex shrink-0 items-center gap-2 tabular-nums">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {fmt(cat.monthly)}/mo
                        </span>
                        <span className="w-11 text-right text-slate-400">
                          {formatPercent(cat.shareOfSpending)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {hasEtfChart && (
            <Card>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {state.portfolioPlan.projectionYears}-Year ETF Growth Outlook
                </h2>
                <Button size="sm" variant="ghost" onClick={() => onNavigate('portfolio')}>
                  Edit plan <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.projection} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                    <XAxis dataKey="year" tickFormatter={(v) => `Y${v}`} tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => fmt(v, true)} tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: number, name: string) => [
                        fmt(val),
                        name === 'totalPaidIn' ? 'Paid In' : 'Compound Growth',
                      ]}
                      labelFormatter={(yr) => `Year ${yr}`}
                    />
                    <Bar dataKey="totalPaidIn" stackId="a" fill="#4F46E5" radius={[0, 0, 4, 4]} />
                    <Bar dataKey="growth" stackId="a" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
