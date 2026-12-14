import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Layers,
  Plus,
  Scale,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ComputedHouseholdMetrics,
  CurrentHolding,
  EtfTarget,
  HoldingType,
  HouseholdState,
} from '../../types/finance';
import { CHART_PALETTE, uid } from '../../data/presets';
import { formatCurrency, formatDisplayDate, formatPercent } from '../../utils/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  inputClass,
  Modal,
  PageHeader,
  SegmentedControl,
  StatCard,
} from '../ui/Primitives';

interface PortfolioViewProps {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onUpdateState: (updater: (prev: HouseholdState) => HouseholdState) => void;
}

const HOLDING_TYPES: HoldingType[] = [
  'Crypto',
  'AU share',
  'US share',
  'ETF',
  'Fixed Interest',
  'Other',
];

export function PortfolioView({ state, metrics, onUpdateState }: PortfolioViewProps) {
  const sym = state.rates.currencySymbol;
  const fmt = (v: number, decimals = 0) => formatCurrency(v, { symbol: sym, decimals });

  const [chartMode, setChartMode] = useState<'growth' | 'by_etf'>('growth');

  // Holding Modal
  const [holdingModalOpen, setHoldingModalOpen] = useState(false);
  const [editingHolding, setEditingHolding] = useState<CurrentHolding | null>(null);
  const [hName, setHName] = useState('');
  const [hSymbol, setHSymbol] = useState('');
  const [hType, setHType] = useState<HoldingType>('ETF');
  const [hCost, setHCost] = useState('');
  const [hCurrent, setHCurrent] = useState('');

  // ETF Modal
  const [etfModalOpen, setEtfModalOpen] = useState(false);
  const [editingEtf, setEditingEtf] = useState<EtfTarget | null>(null);
  const [eTicker, setETicker] = useState('');
  const [eName, setEName] = useState('');
  const [eShare, setEShare] = useState('');
  const [eFee, setEFee] = useState('0.08');
  const [eReturn, setEReturn] = useState('6.0');
  const [eColor, setEColor] = useState(CHART_PALETTE[0]);

  const updatePlan = (patch: Partial<HouseholdState['portfolioPlan']>) => {
    onUpdateState((prev) => ({
      ...prev,
      portfolioPlan: { ...prev.portfolioPlan, ...patch },
    }));
  };

  const openAddHolding = () => {
    setEditingHolding(null);
    setHName('');
    setHSymbol('');
    setHType('ETF');
    setHCost('');
    setHCurrent('');
    setHoldingModalOpen(true);
  };

  const openEditHolding = (h: CurrentHolding) => {
    setEditingHolding(h);
    setHName(h.name);
    setHSymbol(h.symbol);
    setHType(h.type);
    setHCost(String(h.costBasis));
    setHCurrent(h.currentValue !== undefined ? String(h.currentValue) : '');
    setHoldingModalOpen(true);
  };

  const handleSaveHolding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hName.trim()) return;
    const costBasis = Math.max(0, Number(hCost) || 0);
    const currentValue = hCurrent.trim() !== '' ? Math.max(0, Number(hCurrent) || 0) : undefined;
    onUpdateState((prev) => ({
      ...prev,
      currentHoldings: editingHolding
        ? prev.currentHoldings.map((h) =>
            h.id === editingHolding.id
              ? { ...h, name: hName.trim(), symbol: hSymbol.trim().toUpperCase(), type: hType, costBasis, currentValue }
              : h
          )
        : [
            ...prev.currentHoldings,
            { id: uid('hd'), name: hName.trim(), symbol: hSymbol.trim().toUpperCase(), type: hType, costBasis, currentValue },
          ],
    }));
    setHoldingModalOpen(false);
  };

  const openAddEtf = () => {
    setEditingEtf(null);
    const remaining = Math.max(0, Math.round((100 - metrics.etfTotalTargetSharePct) * 10) / 10);
    setETicker('');
    setEName('');
    setEShare(String(remaining > 0 ? remaining : 25));
    setEFee('0.08');
    setEReturn('6.0');
    setEColor(CHART_PALETTE[state.etfTargets.length % CHART_PALETTE.length]);
    setEtfModalOpen(true);
  };

  const openEditEtf = (etf: EtfTarget) => {
    setEditingEtf(etf);
    setETicker(etf.ticker);
    setEName(etf.name);
    setEShare(String(etf.targetSharePct));
    setEFee(String(etf.managementFeePct));
    setEReturn(String(etf.expectedReturnBeforeFeesPct));
    setEColor(etf.color || CHART_PALETTE[0]);
    setEtfModalOpen(true);
  };

  const handleSaveEtf = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eTicker.trim()) return;
    const payload: Omit<EtfTarget, 'id'> = {
      ticker: eTicker.trim().toUpperCase(),
      name: eName.trim() || eTicker.trim().toUpperCase(),
      targetSharePct: Math.max(0, Number(eShare) || 0),
      managementFeePct: Math.max(0, Number(eFee) || 0),
      expectedReturnBeforeFeesPct: Number(eReturn) || 0,
      color: eColor,
    };
    onUpdateState((prev) => ({
      ...prev,
      etfTargets: editingEtf
        ? prev.etfTargets.map((x) => (x.id === editingEtf.id ? { ...payload, id: editingEtf.id } : x))
        : [...prev.etfTargets, { ...payload, id: uid('etf') }],
    }));
    setEtfModalOpen(false);
  };

  const normalizeEtfShares = () => {
    const sum = state.etfTargets.reduce((s, e) => s + Math.max(0, e.targetSharePct), 0);
    if (sum <= 0) return;
    onUpdateState((prev) => ({
      ...prev,
      etfTargets: prev.etfTargets.map((e) => ({
        ...e,
        targetSharePct: Number(((e.targetSharePct / sum) * 100).toFixed(2)),
      })),
    }));
  };

  const projectionChartData = useMemo(
    () =>
      metrics.projection.map((row) => {
        const flat: Record<string, string | number> = {
          year: `Y${row.year}`,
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

  const lastRow = metrics.projection[metrics.projection.length - 1];
  const shareMismatch =
    state.etfTargets.length > 0 && Math.abs(metrics.etfTotalTargetSharePct - 100) > 0.05;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Portfolio & ETFs"
        actions={
          <>
            <Button variant="secondary" onClick={openAddHolding}>
              <Plus className="h-4 w-4" />
              Add Holding
            </Button>
            <Button onClick={openAddEtf}>
              <Plus className="h-4 w-4" />
              Add ETF
            </Button>
          </>
        }
      />

      {/* Top KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={`Projected ETFs (Yr ${state.portfolioPlan.projectionYears})`}
          value={fmt(lastRow?.etfTotal ?? 0)}
          subtext={`Growth: ${fmt(lastRow?.growth ?? 0)}`}
          accent="teal"
        />
        <StatCard
          label="Cash Above Emergency Fund"
          value={fmt(metrics.cashLeftAboveEmergencyFund)}
          subtext="Available above emergency fund"
          accent={metrics.cashLeftAboveEmergencyFund >= 0 ? 'indigo' : 'rose'}
        />
        <StatCard
          label="Current Holdings"
          value={fmt(metrics.currentHoldingsValue)}
          subtext={`Cost basis: ${fmt(metrics.currentHoldingsCostBasis)}`}
          accent={metrics.currentHoldingsGainLoss >= 0 ? 'teal' : 'amber'}
        />
        <StatCard
          label="Weighted Net Return"
          value={formatPercent(metrics.etfWeightedReturnAfterFeesDecimal, 2)}
          subtext={`MER: ${formatPercent(metrics.etfWeightedManagementFeeDecimal, 2)}`}
          accent="default"
        />
      </div>

      {/* Plan Inputs */}
      <Card>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">ETF Plan Inputs</h2>
          {metrics.cashLeftAboveEmergencyFund < 0 && (
            <Badge tone="rose">
              <AlertTriangle className="h-3 w-3" />
              Lump sum exceeds cash above emergency fund
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <FieldLabel label={`Lump sum at start (${sym})`}>
            <input
              type="number"
              min="0"
              step="5000"
              value={state.portfolioPlan.lumpSumAtStart}
              onChange={(e) => updatePlan({ lumpSumAtStart: Math.max(0, Number(e.target.value) || 0) })}
              className={`${inputClass} tabular-nums`}
            />
          </FieldLabel>
          <FieldLabel label={`Invested per year (${sym})`}>
            <input
              type="number"
              min="0"
              step="1000"
              value={state.portfolioPlan.amountInvestedPerYear}
              onChange={(e) =>
                updatePlan({ amountInvestedPerYear: Math.max(0, Number(e.target.value) || 0) })
              }
              className={`${inputClass} tabular-nums`}
            />
          </FieldLabel>
          <FieldLabel label="Purchases per year">
            <input
              type="number"
              min="1"
              max="52"
              value={state.portfolioPlan.purchasesPerYear}
              onChange={(e) =>
                updatePlan({ purchasesPerYear: Math.max(1, Math.min(52, Number(e.target.value) || 12)) })
              }
              className={`${inputClass} tabular-nums`}
            />
          </FieldLabel>
          <FieldLabel label={`Brokerage per trade (${sym})`}>
            <input
              type="number"
              min="0"
              step="1"
              value={state.portfolioPlan.brokeragePerTrade}
              onChange={(e) =>
                updatePlan({ brokeragePerTrade: Math.max(0, Number(e.target.value) || 0) })
              }
              className={`${inputClass} tabular-nums`}
            />
          </FieldLabel>
          <FieldLabel label="First purchase date">
            <input
              type="date"
              value={state.portfolioPlan.firstPurchaseDate}
              onChange={(e) => updatePlan({ firstPurchaseDate: e.target.value })}
              className={inputClass}
            />
          </FieldLabel>
          <FieldLabel label="Projection years">
            <input
              type="number"
              min="1"
              max="40"
              value={state.portfolioPlan.projectionYears}
              onChange={(e) =>
                updatePlan({ projectionYears: Math.max(1, Math.min(40, Number(e.target.value) || 10)) })
              }
              className={`${inputClass} tabular-nums`}
            />
          </FieldLabel>
        </div>
      </Card>

      {/* ETF Purchases Table */}
      <Card padding={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            ETF Target Allocation
          </h2>
          <div className="flex items-center gap-2">
            {shareMismatch && (
              <Button size="sm" variant="secondary" onClick={normalizeEtfShares}>
                <Scale className="h-3.5 w-3.5" />
                Normalise ({metrics.etfTotalTargetSharePct.toFixed(1)}% → 100%)
              </Button>
            )}
            <Button size="sm" onClick={openAddEtf}>
              <Plus className="h-3.5 w-3.5" />
              Add ETF
            </Button>
          </div>
        </div>

        {metrics.computedEtfs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-6 py-3">ETF</th>
                  <th className="px-3 py-3 text-right">Target %</th>
                  <th className="px-3 py-3 text-right">Per Purchase</th>
                  <th className="px-3 py-3 text-right">Net Invested</th>
                  <th className="px-3 py-3 text-right">MER</th>
                  <th className="px-3 py-3 text-right">Return (Net)</th>
                  <th className="px-3 py-3 text-right">Lump Sum</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                {metrics.computedEtfs.map((etf, idx) => (
                  <tr key={etf.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="px-6 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: etf.color || CHART_PALETTE[idx % CHART_PALETTE.length] }}
                        />
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white">{etf.ticker}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {etf.name}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold">
                      {etf.targetSharePct.toFixed(1)}%
                    </td>
                    <td className="px-3 py-3 text-right">{fmt(etf.amountPerPurchase, 2)}</td>
                    <td className="px-3 py-3 text-right">{fmt(etf.investedAfterBrokerage, 2)}</td>
                    <td className="px-3 py-3 text-right text-slate-500">
                      {etf.managementFeePct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-3 text-right font-medium text-teal-700 dark:text-teal-400">
                      {formatPercent(etf.expectedReturnAfterFeesDecimal, 2)}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold">{fmt(etf.lumpSumSplit)}</td>
                    <td className="px-6 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditEtf(etf)}
                          aria-label={`Edit ${etf.ticker}`}
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              etfTargets: prev.etfTargets.filter((x) => x.id !== etf.id),
                            }))
                          }
                          aria-label={`Delete ${etf.ticker}`}
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50/80 font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800/40">
                  <td className="px-6 py-3 text-slate-900 dark:text-white">Total</td>
                  <td
                    className={`px-3 py-3 text-right ${
                      shareMismatch ? 'text-amber-600 dark:text-amber-400' : ''
                    }`}
                  >
                    {metrics.etfTotalTargetSharePct.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3 text-right">{fmt(metrics.etfTotalAmountPerPurchase, 2)}</td>
                  <td className="px-3 py-3 text-right">
                    {fmt(metrics.etfTotalInvestedAfterBrokerage, 2)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {formatPercent(metrics.etfWeightedManagementFeeDecimal, 2)}
                  </td>
                  <td className="px-3 py-3 text-right text-teal-700 dark:text-teal-400">
                    {formatPercent(metrics.etfWeightedReturnAfterFeesDecimal, 2)}
                  </td>
                  <td className="px-3 py-3 text-right">{fmt(metrics.etfTotalLumpSum)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="p-6">
            <EmptyState
              icon={<TrendingUp className="h-5 w-5" />}
              title="No ETF targets configured"
              description="Add ETF targets with weights and expected returns to model your investment plan."
              action={
                <Button size="sm" onClick={openAddEtf}>
                  <Plus className="h-3.5 w-3.5" />
                  Add ETF
                </Button>
              }
            />
          </div>
        )}
      </Card>

      {/* Multi-Year Projection Chart + Table */}
      {metrics.computedEtfs.length > 0 && (
        <Card padding={false}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {state.portfolioPlan.projectionYears}-Year Projection
            </h2>
            <SegmentedControl
              size="xs"
              value={chartMode}
              onChange={setChartMode}
              options={[
                { value: 'growth', label: 'Paid In vs Growth' },
                { value: 'by_etf', label: 'By ETF' },
              ]}
            />
          </div>

          <div className="p-6">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                {chartMode === 'growth' ? (
                  <AreaChart data={projectionChartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                    <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                    <YAxis
                      tickFormatter={(v) => formatCurrency(v, { symbol: sym, compact: true })}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip formatter={(val: number, name: string) => [fmt(val), name]} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Area
                      type="monotone"
                      dataKey="totalPaidIn"
                      name="Total Paid In"
                      stackId="1"
                      stroke="#4F46E5"
                      fill="#4F46E5"
                      fillOpacity={0.25}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="growth"
                      name="Compound Growth"
                      stackId="1"
                      stroke="#10B981"
                      fill="#10B981"
                      fillOpacity={0.35}
                      strokeWidth={2}
                    />
                  </AreaChart>
                ) : (
                  <AreaChart data={projectionChartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                    <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                    <YAxis
                      tickFormatter={(v) => formatCurrency(v, { symbol: sym, compact: true })}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip formatter={(val: number, name: string) => [fmt(val), name]} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    {metrics.computedEtfs.map((etf, idx) => {
                      const col = etf.color || CHART_PALETTE[idx % CHART_PALETTE.length];
                      return (
                        <Area
                          key={etf.id}
                          type="monotone"
                          dataKey={etf.ticker || etf.id}
                          name={etf.ticker}
                          stackId="etfs"
                          stroke={col}
                          fill={col}
                          fillOpacity={0.28}
                          strokeWidth={2}
                        />
                      );
                    })}
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-6 py-2.5">Year</th>
                  <th className="px-3 py-2.5">Year Ending</th>
                  <th className="px-3 py-2.5 text-right">Paid In</th>
                  {metrics.computedEtfs.map((etf) => (
                    <th key={etf.id} className="px-3 py-2.5 text-right">
                      {etf.ticker}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right">ETF Total</th>
                  <th className="px-3 py-2.5 text-right">Total Paid In</th>
                  <th className="px-3 py-2.5 text-right">Growth</th>
                  <th className="px-6 py-2.5 text-right">ETF Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                {metrics.projection.map((row) => (
                  <tr
                    key={row.year}
                    className={
                      row.year === state.portfolioPlan.projectionYears
                        ? 'bg-teal-50/40 font-semibold dark:bg-teal-500/10'
                        : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                    }
                  >
                    <td className="px-6 py-2 font-medium">{row.year}</td>
                    <td className="px-3 py-2 text-slate-500">{formatDisplayDate(row.yearEnding)}</td>
                    <td className="px-3 py-2 text-right">{fmt(row.paidInDuringYear)}</td>
                    {metrics.computedEtfs.map((etf) => (
                      <td key={etf.id} className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                        {fmt(row.etfValues[etf.id] ?? 0)}
                      </td>
                    ))}
                    <td className="px-3 py-2 text-right font-bold text-slate-900 dark:text-white">
                      {fmt(row.etfTotal)}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                      {fmt(row.totalPaidIn)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                      {row.growth > 0.5 ? fmt(row.growth) : '—'}
                    </td>
                    <td className="px-6 py-2 text-right text-slate-500">
                      {formatPercent(row.etfShareOfAllInvestments, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Current Holdings Table */}
      <Card padding={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Current Holdings</h2>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={state.portfolioPlan.useHoldingsSumForCurrentValue}
                onChange={(e) =>
                  updatePlan({ useHoldingsSumForCurrentValue: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded accent-teal-700"
              />
              Use individual values
            </label>
            <Button size="sm" variant="secondary" onClick={openAddHolding}>
              <Plus className="h-3.5 w-3.5" />
              Add Holding
            </Button>
          </div>
        </div>

        {metrics.computedHoldings.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-6 py-3">Holding</th>
                  <th className="px-4 py-3">Symbol</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Share of Cost</th>
                  <th className="px-4 py-3 text-right">Cost Basis</th>
                  {state.portfolioPlan.useHoldingsSumForCurrentValue && (
                    <th className="px-4 py-3 text-right">Current Value</th>
                  )}
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                {metrics.computedHoldings.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="px-6 py-3 font-medium text-slate-900 dark:text-white">{h.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{h.symbol || '—'}</td>
                    <td className="px-4 py-3">
                      <Badge tone={h.type === 'Crypto' ? 'amber' : 'indigo'}>{h.type}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-500">
                      {formatPercent(h.shareOfCostBasis, 2)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-white">
                      {fmt(h.costBasis, 2)}
                    </td>
                    {state.portfolioPlan.useHoldingsSumForCurrentValue && (
                      <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-200">
                        {fmt(h.currentValue ?? h.costBasis, 2)}
                      </td>
                    )}
                    <td className="px-6 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditHolding(h)}
                          aria-label={`Edit ${h.name}`}
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              currentHoldings: prev.currentHoldings.filter((x) => x.id !== h.id),
                            }))
                          }
                          aria-label={`Delete ${h.name}`}
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50/80 font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-800/40">
                  <td colSpan={3} className="px-6 py-2.5 text-slate-700 dark:text-slate-200">
                    Total Cost Basis
                  </td>
                  <td className="px-4 py-2.5 text-right">100.00%</td>
                  <td className="px-4 py-2.5 text-right">{fmt(metrics.currentHoldingsCostBasis, 2)}</td>
                  {state.portfolioPlan.useHoldingsSumForCurrentValue && (
                    <td className="px-4 py-2.5 text-right">{fmt(metrics.currentHoldingsValue, 2)}</td>
                  )}
                  <td />
                </tr>
                <tr className="bg-slate-50/40 text-xs tabular-nums dark:bg-slate-800/20">
                  <td colSpan={4} className="px-6 py-2 text-slate-500">
                    Current Value
                  </td>
                  <td className="px-4 py-2 text-right font-semibold text-slate-900 dark:text-white">
                    {fmt(metrics.currentHoldingsValue, 2)}
                  </td>
                  <td colSpan={state.portfolioPlan.useHoldingsSumForCurrentValue ? 2 : 1} />
                </tr>
                <tr className="bg-slate-50/40 text-xs font-bold tabular-nums dark:bg-slate-800/20">
                  <td colSpan={4} className="px-6 py-2.5 text-slate-700 dark:text-slate-200">
                    Unrealised Gain / Loss
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right ${
                      metrics.currentHoldingsGainLoss >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatCurrency(metrics.currentHoldingsGainLoss, {
                      symbol: sym,
                      decimals: 2,
                      showSign: true,
                    })}{' '}
                    ({formatPercent(metrics.currentHoldingsGainLossPct, 1)})
                  </td>
                  <td colSpan={state.portfolioPlan.useHoldingsSumForCurrentValue ? 2 : 1} />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="p-6">
            <EmptyState
              icon={<Layers className="h-5 w-5" />}
              title="No current holdings recorded"
              action={
                <Button size="sm" variant="secondary" onClick={openAddHolding}>
                  <Plus className="h-3.5 w-3.5" />
                  Add holding
                </Button>
              }
            />
          </div>
        )}
      </Card>

      {/* Holding Modal */}
      <Modal
        open={holdingModalOpen}
        onClose={() => setHoldingModalOpen(false)}
        title={editingHolding ? 'Edit Holding' : 'Add Holding'}
      >
        <form onSubmit={handleSaveHolding} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Holding name">
              <input
                type="text"
                value={hName}
                onChange={(e) => setHName(e.target.value)}
                placeholder="e.g. Index ETF, Stock"
                className={inputClass}
                required
              />
            </FieldLabel>
            <FieldLabel label="Ticker / Symbol">
              <input
                type="text"
                value={hSymbol}
                onChange={(e) => setHSymbol(e.target.value)}
                placeholder="e.g. VTI"
                className={inputClass}
              />
            </FieldLabel>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <FieldLabel label="Type">
              <select
                value={hType}
                onChange={(e) => setHType(e.target.value as HoldingType)}
                className={inputClass}
              >
                {HOLDING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label={`Cost Basis (${sym})`}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={hCost}
                onChange={(e) => setHCost(e.target.value)}
                className={`${inputClass} tabular-nums`}
                required
              />
            </FieldLabel>
            <FieldLabel label={`Current Value (${sym})`}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={hCurrent}
                onChange={(e) => setHCurrent(e.target.value)}
                placeholder="Optional"
                className={`${inputClass} tabular-nums`}
              />
            </FieldLabel>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="button" variant="secondary" onClick={() => setHoldingModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingHolding ? 'Save' : 'Add holding'}</Button>
          </div>
        </form>
      </Modal>

      {/* ETF Target Modal */}
      <Modal
        open={etfModalOpen}
        onClose={() => setEtfModalOpen(false)}
        title={editingEtf ? 'Edit ETF' : 'Add Target ETF'}
      >
        <form onSubmit={handleSaveEtf} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <FieldLabel label="Ticker">
              <input
                type="text"
                value={eTicker}
                onChange={(e) => setETicker(e.target.value)}
                placeholder="e.g. VAS"
                className={inputClass}
                required
              />
            </FieldLabel>
            <div className="sm:col-span-2">
              <FieldLabel label="ETF Name">
                <input
                  type="text"
                  value={eName}
                  onChange={(e) => setEName(e.target.value)}
                  placeholder="e.g. Broad Index ETF"
                  className={inputClass}
                  required
                />
              </FieldLabel>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <FieldLabel label="Target Share (%)">
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={eShare}
                onChange={(e) => setEShare(e.target.value)}
                className={`${inputClass} tabular-nums`}
                required
              />
            </FieldLabel>
            <FieldLabel label="Management Fee (%)">
              <input
                type="number"
                min="0"
                max="5"
                step="0.01"
                value={eFee}
                onChange={(e) => setEFee(e.target.value)}
                className={`${inputClass} tabular-nums`}
                required
              />
            </FieldLabel>
            <FieldLabel label="Expected Return (%)">
              <input
                type="number"
                min="-20"
                max="30"
                step="0.1"
                value={eReturn}
                onChange={(e) => setEReturn(e.target.value)}
                className={`${inputClass} tabular-nums`}
                required
              />
            </FieldLabel>
          </div>

          <FieldLabel label="Chart color">
            <div className="flex flex-wrap gap-2">
              {CHART_PALETTE.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setEColor(col)}
                  className={`h-7 w-7 cursor-pointer rounded-full transition-transform ${
                    eColor === col ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white' : ''
                  }`}
                  style={{ backgroundColor: col }}
                  aria-label={`Select color ${col}`}
                />
              ))}
            </div>
          </FieldLabel>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="button" variant="secondary" onClick={() => setEtfModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingEtf ? 'Save' : 'Add ETF'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
