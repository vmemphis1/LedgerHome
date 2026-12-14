import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, PieChart as PieIcon, TrendingUp } from 'lucide-react';
import type { ComputedHouseholdMetrics, HouseholdState } from '../../types/finance';
import { CHART_PALETTE } from '../../data/presets';
import { formatCurrency, formatPercent } from '../../utils/format';
import { Badge, Card, EmptyState, PageHeader, SegmentedControl } from '../ui/Primitives';

interface GraphsViewProps {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onUpdateProjectionYears: (years: number) => void;
}

type PeriodMode = 'yearly' | 'monthly' | 'fortnightly';
type FilterGroup = 'all' | 'cashflow' | 'spending' | 'tax' | 'wealth' | 'portfolio';

export function GraphsView({ state, metrics, onUpdateProjectionYears }: GraphsViewProps) {
  const [period, setPeriod] = useState<PeriodMode>('yearly');
  const [filter, setFilter] = useState<FilterGroup>('all');

  const [cashFlowMode, setCashFlowMode] = useState<'bar' | 'donut'>('bar');
  const [spendingMode, setSpendingMode] = useState<'donut' | 'bar' | 'ranked'>('donut');
  const [taxMemberMode, setTaxMemberMode] = useState<'stacked' | 'grouped'>('stacked');
  const [wealthMode, setWealthMode] = useState<'composition' | 'comparison' | 'banks'>('composition');
  const [projectionMode, setProjectionMode] = useState<'growth' | 'by_etf' | 'lines'>('growth');
  const [holdingsMode, setHoldingsMode] = useState<'cost_basis' | 'etf_target'>('etf_target');

  const sym = state.rates.currencySymbol;
  const divisor = period === 'yearly' ? 1 : period === 'monthly' ? 12 : 26;
  const periodLabel = period === 'yearly' ? 'Year' : period === 'monthly' ? 'Month' : 'Fortnight';
  const fmt = (v: number, compact = false) => formatCurrency(v, { symbol: sym, compact });
  const scale = (v: number) => v / divisor;

  const cashFlowData = useMemo(
    () => [
      { name: 'Income', value: scale(metrics.totalIncomeYearly), fill: '#0284C7' },
      { name: 'Personal Tax', value: scale(metrics.householdTotalPersonalTax), fill: '#E11D48' },
      { name: 'Extra Super', value: scale(metrics.householdExtraSuper), fill: '#D97706' },
      { name: 'Spending', value: scale(metrics.totalSpendingYearly), fill: '#4F46E5' },
      {
        name: metrics.surplusPerYear >= 0 ? 'Surplus' : 'Deficit',
        value: Math.abs(scale(metrics.surplusPerYear)),
        fill: metrics.surplusPerYear >= 0 ? '#0F766E' : '#BE123C',
      },
    ],
    [metrics, divisor]
  );

  const cashFlowAllocationPie = useMemo(
    () =>
      [
        { name: 'Personal Tax', value: Math.max(0, scale(metrics.householdTotalPersonalTax)), fill: '#E11D48' },
        { name: 'Extra Super (After Tax)', value: Math.max(0, scale(metrics.householdNetExtraSuper)), fill: '#D97706' },
        { name: 'Tax on Super', value: Math.max(0, scale(metrics.householdTaxOnSuper)), fill: '#F59E0B' },
        { name: 'Spending', value: Math.max(0, scale(metrics.totalSpendingYearly)), fill: '#4F46E5' },
        { name: 'Cash Surplus', value: Math.max(0, scale(metrics.surplusPerYear)), fill: '#0F766E' },
      ].filter((d) => d.value > 0),
    [metrics, divisor]
  );

  const spendingData = useMemo(
    () =>
      metrics.spendingByCategory
        .filter((c) => c.yearly > 0)
        .sort((a, b) => b.yearly - a.yearly)
        .map((c, idx) => ({
          category: c.category,
          amount: scale(c.yearly),
          share: c.shareOfSpending,
          fill: CHART_PALETTE[idx % CHART_PALETTE.length],
        })),
    [metrics.spendingByCategory, divisor]
  );

  const memberTaxData = useMemo(
    () =>
      metrics.memberTax.map((m) => ({
        name: m.name,
        takeHome: scale(m.takeHomeIncome),
        incomeTax: scale(m.incomeTax),
        medicare: scale(m.medicareLevy + m.medicareLevySurcharge),
        extraSuper: scale(m.extraSuperContributions),
        gross: scale(m.grossIncome),
        taxable: scale(m.taxableIncome),
      })),
    [metrics.memberTax, divisor]
  );

  const taxCurveData = useMemo(() => {
    const maxTaxable = Math.max(
      240000,
      ...metrics.memberTax.map((m) => m.taxableIncome * 1.2),
      ...metrics.taxBrackets.map((b) => b.threshold + 30000)
    );
    const pts: Array<{ income: number; marginalPct: number; effectivePct: number }> = [];
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const inc = Math.round((maxTaxable / steps) * i);
      let matched = metrics.taxBrackets[0];
      for (const b of metrics.taxBrackets) {
        if (inc >= b.threshold) matched = b;
      }
      const tax = matched ? matched.baseTax + (inc - matched.threshold) * matched.rate : 0;
      const totalWithMedicare = tax + inc * state.rates.medicareLevyRate;
      pts.push({
        income: inc,
        marginalPct: Number((((matched?.rate ?? 0) + state.rates.medicareLevyRate) * 100).toFixed(1)),
        effectivePct: inc > 0 ? Number(((totalWithMedicare / inc) * 100).toFixed(1)) : 0,
      });
    }
    return pts;
  }, [metrics.taxBrackets, metrics.memberTax, state.rates.medicareLevyRate]);

  const assetCategoryData = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of state.assets) {
      if (a.value <= 0) continue;
      map.set(a.category, (map.get(a.category) ?? 0) + a.value);
    }
    return Array.from(map.entries())
      .map(([name, value], i) => ({
        name,
        value,
        fill: CHART_PALETTE[i % CHART_PALETTE.length],
      }))
      .sort((a, b) => b.value - a.value);
  }, [state.assets]);

  const assetsVsLiabilitiesData = [
    { name: 'Total Assets', value: metrics.totalAssets, fill: '#0F766E' },
    { name: 'Total Liabilities', value: metrics.totalLiabilities, fill: '#E11D48' },
    { name: 'Net Worth', value: metrics.netWorth, fill: '#4F46E5' },
  ];

  const bankCoverageData = useMemo(() => {
    const rows = metrics.bankAllocations.map((b) => ({
      name: b.bankName || 'Unnamed',
      guaranteed: b.guaranteed,
      notGuaranteed: b.notGuaranteed,
      unallocated: 0,
    }));
    if (metrics.cashNotYetSplitByBank > 0) {
      rows.push({
        name: 'Not yet split',
        guaranteed: 0,
        notGuaranteed: 0,
        unallocated: metrics.cashNotYetSplitByBank,
      });
    }
    return rows;
  }, [metrics.bankAllocations, metrics.cashNotYetSplitByBank]);

  const projectionChartData = useMemo(
    () =>
      metrics.projection.map((row) => {
        const flat: Record<string, number | string> = {
          year: `Y${row.year}`,
          yearNum: row.year,
          yearEnding: row.yearEnding,
          totalPaidIn: Math.round(row.totalPaidIn),
          growth: Math.round(row.growth),
          etfTotal: Math.round(row.etfTotal),
        };
        for (const etf of metrics.computedEtfs) {
          flat[etf.ticker || etf.id] = Math.round(row.etfValues[etf.id] ?? 0);
        }
        return flat;
      }),
    [metrics.projection, metrics.computedEtfs]
  );

  const holdingsData = useMemo(
    () =>
      metrics.computedHoldings
        .filter((h) => h.costBasis > 0)
        .sort((a, b) => b.costBasis - a.costBasis)
        .map((h, i) => ({
          name: h.symbol || h.name,
          fullName: h.name,
          value: h.costBasis,
          fill: CHART_PALETTE[i % CHART_PALETTE.length],
        })),
    [metrics.computedHoldings]
  );

  const etfAllocationData = useMemo(
    () =>
      metrics.computedEtfs
        .filter((e) => e.targetSharePct > 0)
        .map((e, i) => ({
          name: e.ticker || e.name,
          fullName: e.name,
          value: e.targetSharePct,
          lumpSum: e.lumpSumSplit,
          fill: e.color || CHART_PALETTE[i % CHART_PALETTE.length],
        })),
    [metrics.computedEtfs]
  );

  const show = (group: FilterGroup) => filter === 'all' || filter === group;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Graphs"
        actions={
          <SegmentedControl
            value={period}
            onChange={setPeriod}
            options={[
              { value: 'yearly', label: 'Yearly' },
              { value: 'monthly', label: 'Monthly' },
              { value: 'fortnightly', label: 'Fortnightly' },
            ]}
          />
        }
      />

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'All'],
              ['cashflow', 'Cash Flow'],
              ['spending', 'Spending'],
              ['tax', 'Tax & Super'],
              ['wealth', 'Net Worth'],
              ['portfolio', 'Portfolio'],
            ] as Array<[FilterGroup, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilter(val)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                filter === val
                  ? 'bg-teal-700 text-white dark:bg-teal-600'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(filter === 'all' || filter === 'portfolio') && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Horizon</span>
            <input
              type="range"
              min={5}
              max={30}
              value={state.portfolioPlan.projectionYears}
              onChange={(e) => onUpdateProjectionYears(Number(e.target.value))}
              className="h-1.5 w-28 accent-teal-700"
            />
            <span className="w-12 font-semibold text-slate-800 tabular-nums dark:text-slate-200">
              {state.portfolioPlan.projectionYears} yrs
            </span>
          </div>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* CHART 1: Cash Flow */}
        {show('cashflow') && (
          <Card>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Cash Flow ({periodLabel})
              </h2>
              <SegmentedControl
                size="xs"
                value={cashFlowMode}
                onChange={setCashFlowMode}
                options={[
                  { value: 'bar', label: 'Bar', icon: <BarChart3 className="h-3 w-3" /> },
                  { value: 'donut', label: 'Donut', icon: <PieIcon className="h-3 w-3" /> },
                ]}
              />
            </div>
            {metrics.totalIncomeYearly > 0 || metrics.totalSpendingYearly > 0 ? (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  {cashFlowMode === 'bar' ? (
                    <BarChart data={cashFlowData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(v) => fmt(v, true)} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number) => [fmt(val), `Per ${periodLabel}`]} />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={54}>
                        {cashFlowData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  ) : (
                    <PieChart>
                      <Pie
                        data={cashFlowAllocationPie}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={100}
                        paddingAngle={2}
                      >
                        {cashFlowAllocationPie.map((entry, idx) => (
                          <Cell key={idx} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: number) => [fmt(val), `Per ${periodLabel}`]} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                    </PieChart>
                  )}
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" />}
                title="No cash flow data yet"
              />
            )}
          </Card>
        )}

        {/* CHART 2: Spending by Category */}
        {show('spending') && (
          <Card>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Spending by Category ({periodLabel})
              </h2>
              <SegmentedControl
                size="xs"
                value={spendingMode}
                onChange={setSpendingMode}
                options={[
                  { value: 'donut', label: 'Donut' },
                  { value: 'bar', label: 'Bars' },
                  { value: 'ranked', label: 'Ranked' },
                ]}
              />
            </div>

            {spendingData.length > 0 ? (
              spendingMode === 'ranked' ? (
                <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                  {spendingData.map((c) => (
                    <div key={c.category}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {c.category}
                        </span>
                        <span className="tabular-nums text-slate-600 dark:text-slate-300">
                          <strong className="text-slate-900 dark:text-white">{fmt(c.amount)}</strong>{' '}
                          <span className="text-slate-400">({formatPercent(c.share)})</span>
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.max(2, c.share * 100)}%`,
                            backgroundColor: c.fill,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    {spendingMode === 'donut' ? (
                      <PieChart>
                        <Pie
                          data={spendingData}
                          dataKey="amount"
                          nameKey="category"
                          cx="50%"
                          cy="50%"
                          innerRadius={62}
                          outerRadius={100}
                          paddingAngle={2}
                        >
                          {spendingData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.fill} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(val: number) => [fmt(val), `Per ${periodLabel}`]} />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                      </PieChart>
                    ) : (
                      <BarChart
                        data={spendingData}
                        layout="vertical"
                        margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} horizontal={false} />
                        <XAxis type="number" tickFormatter={(v) => fmt(v, true)} tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="category" width={120} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(val: number) => [fmt(val), `Per ${periodLabel}`]} />
                        <Bar dataKey="amount" radius={[0, 6, 6, 0]} maxBarSize={24}>
                          {spendingData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              )
            ) : (
              <EmptyState
                icon={<PieIcon className="h-5 w-5" />}
                title="No spending categories yet"
              />
            )}
          </Card>
        )}

        {/* CHART 3: Member Tax & Take-Home Comparison */}
        {show('tax') && (
          <Card>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Income, Tax &amp; Super by Member ({periodLabel})
              </h2>
              <SegmentedControl
                size="xs"
                value={taxMemberMode}
                onChange={setTaxMemberMode}
                options={[
                  { value: 'stacked', label: 'Stacked' },
                  { value: 'grouped', label: 'Grouped' },
                ]}
              />
            </div>

            {memberTaxData.length > 0 ? (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={memberTaxData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => fmt(v, true)} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: number, name: string) => [fmt(val), name]} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="takeHome"
                      name="Take-Home Pay"
                      stackId={taxMemberMode === 'stacked' ? 'a' : undefined}
                      fill="#0F766E"
                      radius={taxMemberMode === 'grouped' ? [6, 6, 0, 0] : [0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="extraSuper"
                      name="Extra Super"
                      stackId={taxMemberMode === 'stacked' ? 'a' : undefined}
                      fill="#D97706"
                      radius={taxMemberMode === 'grouped' ? [6, 6, 0, 0] : [0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="incomeTax"
                      name="Income Tax"
                      stackId={taxMemberMode === 'stacked' ? 'a' : undefined}
                      fill="#E11D48"
                      radius={taxMemberMode === 'grouped' ? [6, 6, 0, 0] : [0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="medicare"
                      name="Medicare Levy & MLS"
                      stackId={taxMemberMode === 'stacked' ? 'a' : undefined}
                      fill="#FB7185"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" />}
                title="No household members"
              />
            )}
          </Card>
        )}

        {/* CHART 4: Marginal vs Effective Tax Curve */}
        {show('tax') && (
          <Card>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Tax Bracket Curve (incl. Medicare)
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {metrics.memberTax.map((m) => (
                  <Badge key={m.memberId} tone="slate">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: m.color }}
                    />
                    {m.name}: {fmt(m.taxableIncome, true)}
                  </Badge>
                ))}
              </div>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={taxCurveData} margin={{ top: 10, right: 16, left: -8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                  <XAxis
                    dataKey="income"
                    type="number"
                    domain={[0, 'dataMax']}
                    tickFormatter={(v) => fmt(v, true)}
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis tickFormatter={(v) => `${v}%`} domain={[0, 50]} tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val: number, name: string) => [`${val}%`, name]}
                    labelFormatter={(inc) => `Taxable income: ${fmt(Number(inc))}`}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Area
                    type="stepAfter"
                    dataKey="marginalPct"
                    name="Marginal Rate + Medicare"
                    stroke="#E11D48"
                    fill="#E11D48"
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                  <Line
                    type="monotone"
                    dataKey="effectivePct"
                    name="Effective Rate"
                    stroke="#4F46E5"
                    strokeWidth={2.2}
                    dot={false}
                  />
                  {metrics.memberTax.map((m, idx) =>
                    m.taxableIncome > 0 ? (
                      <ReferenceLine
                        key={m.memberId}
                        x={Math.round(m.taxableIncome)}
                        stroke={m.color}
                        strokeDasharray="4 4"
                        strokeWidth={2}
                        label={{
                          value: m.name,
                          position: idx % 2 === 0 ? 'insideTopLeft' : 'insideTopRight',
                          dy: idx * 18,
                          fill: m.color,
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      />
                    ) : null
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        {/* CHART 5: Net Worth & Bank Guarantee Coverage */}
        {show('wealth') && (
          <Card>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Net Worth &amp; Cash Protection
              </h2>
              <SegmentedControl
                size="xs"
                value={wealthMode}
                onChange={setWealthMode}
                options={[
                  { value: 'composition', label: 'Assets' },
                  { value: 'comparison', label: 'Net Worth' },
                  { value: 'banks', label: 'Bank FCS' },
                ]}
              />
            </div>

            {metrics.totalAssets > 0 || metrics.totalLiabilities > 0 ? (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  {wealthMode === 'composition' ? (
                    <PieChart>
                      <Pie
                        data={assetCategoryData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={100}
                        paddingAngle={2}
                      >
                        {assetCategoryData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: number) => [fmt(val), 'Asset Value']} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                    </PieChart>
                  ) : wealthMode === 'comparison' ? (
                    <BarChart
                      data={assetsVsLiabilitiesData}
                      margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis tickFormatter={(v) => fmt(v, true)} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number) => [fmt(val), 'Value']} />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={68}>
                        {assetsVsLiabilitiesData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  ) : bankCoverageData.length > 0 ? (
                    <BarChart
                      data={bankCoverageData}
                      margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(v) => fmt(v, true)} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number, name: string) => [fmt(val), name]} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="guaranteed" name="FCS Guaranteed" stackId="a" fill="#10B981" />
                      <Bar dataKey="notGuaranteed" name="Not Guaranteed" stackId="a" fill="#E11D48" />
                      <Bar dataKey="unallocated" name="Not Yet Split" stackId="a" fill="#94A3B8" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  ) : (
                    <BarChart data={[]}>
                      <XAxis />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={<PieIcon className="h-5 w-5" />}
                title="No assets recorded yet"
              />
            )}
          </Card>
        )}

        {/* CHART 6: Holdings & Target ETF Allocation */}
        {show('portfolio') && (
          <Card>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Portfolio Allocation
              </h2>
              <SegmentedControl
                size="xs"
                value={holdingsMode}
                onChange={setHoldingsMode}
                options={[
                  { value: 'etf_target', label: 'Target ETFs' },
                  { value: 'cost_basis', label: 'Holdings' },
                ]}
              />
            </div>

            {holdingsMode === 'etf_target' ? (
              etfAllocationData.length > 0 ? (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={etfAllocationData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={100}
                        paddingAngle={3}
                      >
                        {etfAllocationData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: number, name: string) => [`${val.toFixed(1)}%`, name]} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  icon={<PieIcon className="h-5 w-5" />}
                  title="No target ETFs configured"
                  description="Add ETF targets in Portfolio to view allocation."
                />
              )
            ) : holdingsData.length > 0 ? (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={holdingsData}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 6, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} horizontal={false} />
                    <XAxis type="number" tickFormatter={(v) => fmt(v, true)} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={92} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: number) => [fmt(val), 'Cost Basis']} />
                    <Bar dataKey="value" radius={[0, 6, 6, 0]} maxBarSize={22}>
                      {holdingsData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" />}
                title="No current holdings logged"
              />
            )}
          </Card>
        )}

        {/* CHART 7: Full-width Multi-Year ETF Projection */}
        {show('portfolio') && (
          <Card className="xl:col-span-2">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {state.portfolioPlan.projectionYears}-Year ETF Projection
              </h2>
              <SegmentedControl
                size="xs"
                value={projectionMode}
                onChange={setProjectionMode}
                options={[
                  { value: 'growth', label: 'Paid In vs Growth' },
                  { value: 'by_etf', label: 'Stacked by ETF' },
                  { value: 'lines', label: 'ETF Lines' },
                ]}
              />
            </div>

            {metrics.computedEtfs.length > 0 &&
            (metrics.etfTotalLumpSum > 0 || state.portfolioPlan.amountInvestedPerYear > 0) ? (
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  {projectionMode === 'growth' ? (
                    <AreaChart data={projectionChartData} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                      <defs>
                        <linearGradient id="paidGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.05} />
                        </linearGradient>
                        <linearGradient id="growthGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10B981" stopOpacity={0.45} />
                          <stop offset="95%" stopColor="#10B981" stopOpacity={0.08} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                      <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(v) => fmt(v, true)} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number, name: string) => [fmt(val), name]} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Area
                        type="monotone"
                        dataKey="totalPaidIn"
                        name="Total Paid In"
                        stackId="1"
                        stroke="#4F46E5"
                        fill="url(#paidGrad)"
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="growth"
                        name="Compound Growth"
                        stackId="1"
                        stroke="#10B981"
                        fill="url(#growthGrad)"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  ) : projectionMode === 'by_etf' ? (
                    <AreaChart data={projectionChartData} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                      <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(v) => fmt(v, true)} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number, name: string) => [fmt(val), name]} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      {metrics.computedEtfs.map((etf, idx) => {
                        const color = etf.color || CHART_PALETTE[idx % CHART_PALETTE.length];
                        return (
                          <Area
                            key={etf.id}
                            type="monotone"
                            dataKey={etf.ticker || etf.id}
                            name={`${etf.ticker} (${etf.targetSharePct}%)`}
                            stackId="etf"
                            stroke={color}
                            fill={color}
                            fillOpacity={0.28}
                            strokeWidth={2}
                          />
                        );
                      })}
                    </AreaChart>
                  ) : (
                    <LineChart data={projectionChartData} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                      <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(v) => fmt(v, true)} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number, name: string) => [fmt(val), name]} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Line
                        type="monotone"
                        dataKey="etfTotal"
                        name="Combined ETF Total"
                        stroke="#64748B"
                        strokeWidth={2.5}
                        strokeDasharray="5 5"
                        dot={false}
                      />
                      {metrics.computedEtfs.map((etf, idx) => {
                        const color = etf.color || CHART_PALETTE[idx % CHART_PALETTE.length];
                        return (
                          <Line
                            key={etf.id}
                            type="monotone"
                            dataKey={etf.ticker || etf.id}
                            name={etf.ticker || etf.name}
                            stroke={color}
                            strokeWidth={2.2}
                            dot={{ r: 3 }}
                          />
                        );
                      })}
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={<TrendingUp className="h-5 w-5" />}
                title="No ETF projection yet"
              />
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
