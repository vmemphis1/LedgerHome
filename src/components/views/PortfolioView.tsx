import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ComputedHouseholdMetrics, CurrentHolding, EtfTarget, HoldingType, HouseholdState } from '../../types/finance';
import { CHART_PALETTE, uid } from '../../data/presets';
import { formatCurrency, formatPercent } from '../../utils/format';
import { Button, Card, FieldLabel, inputClass, Modal, NumberField, PageHeader } from '../ui/Primitives';
import { ProjectionChart } from '../ui/ProjectionChart';

interface PortfolioViewProps {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onUpdateState: (updater: (prev: HouseholdState) => HouseholdState) => void;
}

const types: HoldingType[] = ['ETF', 'AU share', 'US share', 'Crypto', 'Fixed Interest', 'Other'];
const frequencies = new Map([
  [52, 'Weekly'], [26, 'Fortnightly'], [12, 'Monthly'], [4, 'Quarterly'], [2, 'Twice a year'], [1, 'Annually'],
]);

type Position = { holding?: CurrentHolding; target?: EtfTarget };

export function PortfolioView({ state, metrics: m, onUpdateState }: PortfolioViewProps) {
  const { portfolioPlan: plan, currentHoldings, etfTargets } = state;
  const symbol = state.rates.currencySymbol;
  const fmt = (n: number, decimals = 0) => formatCurrency(n, { symbol, decimals });
  const [editing, setEditing] = useState<Position | null>(null);
  const [custom, setCustom] = useState(!frequencies.has(plan.purchasesPerYear));
  const contribution = plan.amountInvestedPerYear / Math.max(1, plan.purchasesPerYear);
  const last = m.projection[m.projection.length - 1];
  const update = (patch: Partial<typeof plan>) => onUpdateState(prev => ({
    ...prev, portfolioPlan: { ...prev.portfolioPlan, ...patch },
  }));
  const setFrequency = (count: number) => update({
    purchasesPerYear: count, amountInvestedPerYear: Number((contribution * count).toFixed(2)),
  });
  const positions: Position[] = [
    ...currentHoldings.map(holding => ({ holding, target: etfTargets.find(t => t.holdingId === holding.id) })),
    ...etfTargets.filter(t => !currentHoldings.some(h => h.id === t.holdingId)).map(target => ({ target })),
  ];
  const mismatch = contribution > 0 && etfTargets.length > 0 && Math.abs(m.etfTotalTargetSharePct - 100) > 0.005;
  const normalise = () => {
    let cumulative = 0;
    let allocated = 0;
    const targets = etfTargets.map(t => {
      cumulative += m.etfTotalTargetSharePct ? t.targetSharePct / m.etfTotalTargetSharePct : 1 / etfTargets.length;
      const end = Math.round(cumulative * 10000);
      const targetSharePct = (end - allocated) / 100;
      allocated = end;
      return { ...t, targetSharePct };
    });
    onUpdateState(prev => ({ ...prev, etfTargets: targets }));
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) return;
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const name = field('name');
    const ticker = field('symbol').toUpperCase();
    const { holding, target } = editing;
    const hasHolding = field('cost') !== '' || field('value') !== '';
    const holdingId = hasHolding ? holding?.id ?? uid('hd') : undefined;
    const nextHolding: CurrentHolding | undefined = holdingId ? {
      ...holding, id: holdingId, name, symbol: ticker, type: field('type') as HoldingType,
      costBasis: Number(field('cost') || field('value')), currentValue: field('value') ? Number(field('value')) : undefined,
    } : undefined;
    const nextTarget: EtfTarget = {
      ...target, id: target?.id ?? uid('mix'), name, ticker, holdingId: holdingId ?? '',
      targetSharePct: Number(field('weight')), managementFeePct: Number(field('fee')),
      expectedReturnBeforeFeesPct: Number(field('return')),
      color: target?.color ?? CHART_PALETTE[etfTargets.length % CHART_PALETTE.length],
    };
    onUpdateState(prev => ({
      ...prev,
      currentHoldings: nextHolding
        ? holding ? prev.currentHoldings.map(h => h.id === holding.id ? nextHolding : h) : [...prev.currentHoldings, nextHolding]
        : prev.currentHoldings.filter(h => h.id !== holding?.id),
      etfTargets: target ? prev.etfTargets.map(t => t.id === target.id ? nextTarget : t) : [...prev.etfTargets, nextTarget],
    }));
    setEditing(null);
  };

  const remove = ({ holding, target }: Position) => {
    if (!window.confirm(`Remove ${holding?.name ?? target?.name} from holdings and the investment mix?`)) return;
    onUpdateState(prev => ({
      ...prev,
      currentHoldings: prev.currentHoldings.filter(h => h.id !== holding?.id),
      etfTargets: prev.etfTargets.filter(t => t.id !== target?.id),
    }));
    setEditing(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Investment plan" actions={
        <Button onClick={() => setEditing({})}><Plus size={16} />Add investment</Button>
      } />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="min-w-0">
          <div className="mb-5 flex flex-wrap justify-between gap-3">
            <div><span className="caption">Portfolio today</span><strong className="figure">{fmt(m.portfolioValue)}</strong></div>
            <div><span className="caption">Growth after fees</span><strong className="figure">{fmt(last.growth)}</strong></div>
            <div><span className="caption">Projected in {last.year} {last.year === 1 ? 'year' : 'years'}</span><strong className="figure text-teal-700 dark:text-teal-300">{fmt(last.etfTotal)}</strong></div>
          </div>
          <ProjectionChart metrics={m} symbol={symbol} height={193} />
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-300">
            <span><i className="mr-2 inline-block w-5 border-t-2 border-sky-600 align-middle" />Portfolio value</span>
          </div>
        </Card>
        <Card>
          <h2 className="mb-4">Contribution schedule</h2>
          <div className="grid grid-cols-2 gap-3">
            <FieldLabel label={`Amount (${symbol})`}>
              <NumberField className={inputClass} min={0} step="0.01" value={Number(contribution.toFixed(2))}
                onChange={e => update({ amountInvestedPerYear: Math.max(0, Number(e.target.value)) * plan.purchasesPerYear })} />
            </FieldLabel>
            <FieldLabel label="Frequency">
              <select className={inputClass} value={custom ? 'custom' : plan.purchasesPerYear}
                onChange={e => {
                  setCustom(e.target.value === 'custom');
                  if (e.target.value !== 'custom') setFrequency(Number(e.target.value));
                }}>
                {Array.from(frequencies, ([n, label]) => <option value={n} key={n}>{label}</option>)}
                <option value="custom">Custom</option>
              </select>
            </FieldLabel>
            {custom && <FieldLabel label="Times per year">
              <NumberField className={inputClass} min={1} max={52} value={plan.purchasesPerYear}
                onChange={e => setFrequency(Math.min(52, Math.max(1, Math.round(Number(e.target.value)))))} />
            </FieldLabel>}
            <FieldLabel label={`Fee per trade (${symbol})`}>
              <NumberField className={inputClass} min={0} step="0.01" value={plan.brokeragePerTrade}
                onChange={e => update({ brokeragePerTrade: Math.max(0, Number(e.target.value)) })} />
            </FieldLabel>
            <FieldLabel label="Projection years">
              <NumberField className={inputClass} min={1} max={40} value={plan.projectionYears}
                onChange={e => update({ projectionYears: Math.min(40, Math.max(1, Math.round(Number(e.target.value)))) })} />
            </FieldLabel>
            <div className="col-span-2">
              <FieldLabel label="Start date">
                <input className={inputClass} type="date" value={plan.firstPurchaseDate}
                  onChange={e => update({ firstPurchaseDate: e.target.value })} />
              </FieldLabel>
            </div>
          </div>
          <div className="mt-4 flex justify-between border-t border-slate-200 pt-3 text-sm dark:border-slate-700">
            Annual contributions <strong>{fmt(plan.amountInvestedPerYear, 2)}</strong>
          </div>
        </Card>
      </div>

      <Card padding={false}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
          <h2>Holdings and investment mix</h2>
        </div>
        {mismatch && <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 px-5 py-2 text-sm text-amber-900">
          <span>{m.etfTotalTargetSharePct.toFixed(2)}% allocated. The projection uses {fmt(m.etfTotalAmountPerPurchase, 2)} of the scheduled {fmt(contribution, 2)}.</span>
          <Button variant="secondary" size="sm" onClick={normalise}>Adjust to 100%</Button>
        </div>}
        {positions.length ? (
          <div className="overflow-x-auto">
            <table className="ledger positions">
              <thead><tr><th>Investment</th><th>Cost basis</th><th>Today</th><th>Current mix</th><th>New money</th><th>Per contribution</th><th>Net return</th><th>Year {last.year}</th></tr></thead>
              <tbody>
                {positions.map(position => {
                  const { holding: h, target: t } = position;
                  const value = h?.currentValue ?? h?.costBasis ?? 0;
                  const computed = m.computedEtfs.find(e => e.id === t?.id);
                  return <tr key={h?.id ?? t?.id}>
                    <td><button className="link" onClick={() => setEditing(position)}>{h?.name ?? t?.name}</button>
                      <div className="caption">{[h?.symbol ?? t?.ticker, h?.type].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td>{h ? fmt(h.costBasis, 2) : '—'}</td>
                    <td>{fmt(value, 2)}{h && h.currentValue === undefined && <div className="caption">At cost</div>}</td>
                    <td>{formatPercent(m.portfolioValue ? value / m.portfolioValue : 0)}</td>
                    <td>
                      {t ? <label className="inline-flex items-center gap-1">
                        <NumberField aria-label={`New money for ${t.name} (%)`} min={0} max={100} step="0.01"
                          className="w-16 rounded border bg-white px-1.5 py-1 text-right dark:bg-slate-800"
                          value={t.targetSharePct}
                          onChange={event => {
                            const targetSharePct = Math.min(100, Math.max(0, Number(event.target.value)));
                            onUpdateState(prev => ({
                              ...prev,
                              etfTargets: prev.etfTargets.map(item => item.id === t.id ? { ...item, targetSharePct } : item),
                            }));
                          }} />%
                      </label> : <button className="link" onClick={() => setEditing(position)}>Set share</button>}
                    </td>
                    <td>{fmt(computed?.amountPerPurchase ?? 0, 2)}</td>
                    <td>{formatPercent(computed?.expectedReturnAfterFeesDecimal ?? 0, 2)}</td>
                    <td>{fmt(t ? last.etfValues[t.id] : value)}</td>
                  </tr>;
                })}
                {m.unitemisedInvestments > 0 && <tr>
                  <td>Other balance sheet investments</td><td>—</td><td>{fmt(m.unitemisedInvestments, 2)}</td>
                  <td>{formatPercent(m.unitemisedInvestments / m.portfolioValue)}</td><td>0%</td><td>—</td><td>0%</td><td>{fmt(m.unitemisedInvestments)}</td>
                </tr>}
              </tbody>
              <tfoot><tr><td>Total</td><td>{fmt(m.currentHoldingsCostBasis, 2)}</td><td>{fmt(m.portfolioValue, 2)}</td>
                <td>{m.portfolioValue > 0 ? '100%' : '—'}</td><td>{Number(m.etfTotalTargetSharePct.toFixed(2))}%</td>
                <td>{fmt(m.etfTotalAmountPerPurchase, 2)}</td><td>—</td><td>{fmt(last.etfTotal)}</td></tr></tfoot>
            </table>
          </div>
        ) : <div className="border-y border-slate-200 px-5 py-6 text-sm dark:border-slate-700">
          <button className="link" onClick={() => setEditing({})}>Add your first investment</button>
        </div>}
        {m.totalInvestmentsAsset > 0 && (
          <p className="px-5 py-3 text-xs leading-5 text-slate-500 dark:text-slate-400">
            Balance sheet investments total {fmt(m.totalInvestmentsAsset)}. Listed holdings total {fmt(m.currentHoldingsValue)}. The portfolio uses the higher value to avoid double counting.
          </p>
        )}
      </Card>
      {editing && <Modal open title={editing.holding || editing.target ? 'Edit investment' : 'Add investment'}
        onClose={() => setEditing(null)} maxWidth="max-w-xl">
        <form onSubmit={save} className="space-y-5">
          <FieldLabel label="Investment name">
            <input name="name" required pattern=".*\S.*" className={inputClass} defaultValue={editing.holding?.name ?? editing.target?.name} />
          </FieldLabel>
          <div className="grid grid-cols-2 gap-3">
            <FieldLabel label="Symbol (optional)">
              <input name="symbol" className={inputClass} defaultValue={editing.holding?.symbol ?? editing.target?.ticker} />
            </FieldLabel>
            <FieldLabel label="Type">
              <select name="type" className={inputClass} defaultValue={editing.holding?.type ?? 'Other'}>
                {types.map(type => <option key={type}>{type}</option>)}
              </select>
            </FieldLabel>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Current holding</legend>
            <div className="grid grid-cols-2 gap-3">
              <FieldLabel label={`Cost basis (${symbol})`}><input className={inputClass} type="number" name="cost" min="0" step="0.01" defaultValue={editing.holding?.costBasis} /></FieldLabel>
              <FieldLabel label={`Current value (${symbol})`}><input className={inputClass} type="number" name="value" min="0" step="0.01" defaultValue={editing.holding?.currentValue} /></FieldLabel>
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Investment mix</legend>
            {editing.target && <p className="caption">Edit the new money percentage directly in the table.</p>}
            <div className="grid gap-3 sm:grid-cols-3">
              <FieldLabel label="New money (%)"><input className={inputClass} type="number" name="weight" min="0" max="100" step="0.01"
                readOnly={Boolean(editing.target)} title={editing.target ? "Edit in the investment mix table" : undefined}
                defaultValue={editing.target?.targetSharePct ?? (editing.holding ? 0 : Math.max(0, Number((100 - m.etfTotalTargetSharePct).toFixed(2))))} /></FieldLabel>
              <FieldLabel label="Gross return (% p.a.)"><input className={inputClass} type="number" name="return" min="-90" max="100" step="0.01" defaultValue={editing.target?.expectedReturnBeforeFeesPct ?? 0} /></FieldLabel>
              <FieldLabel label="Annual fee (%)"><input className={inputClass} type="number" name="fee" min="0" max="9" step="0.01" defaultValue={editing.target?.managementFeePct ?? 0} /></FieldLabel>
            </div>
          </fieldset>
          <div className="flex gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
            {(editing.target || editing.holding) && <button type="button" className="text-rose-600" aria-label="Delete investment" onClick={() => remove(editing)}><Trash2 size={17} /></button>}
            <Button type="button" className="ml-auto" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit">Save investment</Button>
          </div>
        </form>
      </Modal>}
    </div>
  );
}
