import { useState } from 'react';
import { uid } from '../../data/presets';
import {
  compare, example, fields, fromWorkbook, protection, validInputs, validNumber,
  type Assumptions, type Deposit, type Field, type Scenario,
} from '../../engine/scenarios';
import type { ComputedHouseholdMetrics, HouseholdState } from '../../types/finance';
import { formatCurrency } from '../../utils/format';
import { Badge, Button, Card, FieldLabel, inputClass, NumberField, PageHeader, SegmentedControl } from '../ui/Primitives';

const sections: [string, Field[]][] = [
  ['Cash & reserves', ['cash', 'surplus', 'rent', 'savings', 'savingsCut', 'emergency', 'buffer']],
  ['Home & costs', ['price', 'growth', 'duty', 'closing', 'bills', 'repairs']],
  ['Loan & repayments', ['loan', 'term', 'rate', 'rise']],
  ['ETFs & horizon', ['allocation', 'returns', 'drawdown', 'years']],
];

type Draft = Omit<Scenario, 'id' | 'name'>;
const money = (symbol: string, value?: number) => value == null ? '—' : formatCurrency(value, { symbol });

function Results({ draft, saved }: { draft: Draft; saved?: Scenario }) {
  const [view, setView] = useState<'purchase' | 'end' | 'loan' | 'etf'>('purchase');
  if (!validInputs(draft.inputs)) {
    return <Card><p role="alert">Check the assumptions and deposit amounts before comparing or saving.</p></Card>;
  }
  const plans = [draft, ...(saved ? [saved] : [])].map(plan => ({
    ...plan, rows: compare(plan.inputs),
  }));
  const headers = {
    purchase: ['Cash needed', 'Spare cash', 'Stress spare', 'Monthly left', 'Stress left'],
    end: ['Cash', 'ETFs', 'Debt', 'Total', 'vs renting', 'Stress total'],
    etf: ['Initial buy', 'End ETFs', 'Fall alone', 'Combined stress'],
    loan: ['Borrowed', 'Payment', 'Stress pay', 'Interest', 'Stress interest'],
  }[view];
  const order = plans.find(plan => plan.inputs.loan > 0)?.rows ?? plans[0].rows;
  return (
    <Card padding={false}>
      <div className="report-heading">
        <h2>Timing & funding</h2>
        <SegmentedControl value={view} onChange={setView} options={[
          { value: 'purchase', label: 'Cash flow' }, { value: 'end', label: 'Outcomes' }, { value: 'loan', label: 'Loans' }, { value: 'etf', label: 'ETFs' },
        ]} />
      </div>
      <div className="report-body caption">
        {view === 'purchase' && <>Spare cash is what remains at purchase after both reserves and costs. Monthly figures exclude interest income and ETF purchases. Negative spare cash means a funding gap.</>}
        {view === 'end' && <>End of year {draft.inputs.years} · Total includes home value less debt. Compare each total with the same plan’s no-purchase case. A dash means reserves cannot be met at the decision date.</>}
        {view === 'etf' && <>ETF values only. The fall alone applies the final drawdown to base holdings. Combined stress also changes savings and loan rates. Only new investments are modelled.</>}
        {view === 'loan' && <>Monthly principal and interest payments. Interest columns show cumulative charges through the horizon. Borrowing is capped at the purchase price. Set the loan amount to zero for cash only.</>}
      </div>
      {saved && (saved.inputs.years !== draft.inputs.years || saved.symbol !== draft.symbol) &&
        <p className="px-5 pb-3 text-sm text-amber-700 dark:text-amber-300">Different horizons or currency symbols. Compare like assumptions before drawing conclusions.</p>}
      <div className="overflow-x-auto">
        <table aria-label="Scenario results" className="ledger positions">
          <thead><tr><th>Decision</th>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>
            {order.filter(o => view !== 'loan' || o.borrow).flatMap(({ delay, borrow }) =>
              plans.map(({ rows, symbol, inputs }, i) => {
                const row = rows.find(r => r.delay === delay && r.borrow === borrow);
                if (!row) return null;
                const { base: b, stress: s } = row;
                const renting = rows.at(-1)?.base.end;
                const label = delay === null ? 'No purchase' : (delay ? '+' + delay + ' yr' : 'Now') + (borrow ? ' · Loan' : ' · Cash');
                const values = view === 'purchase'
                  ? [b.required, b.headroom, s.headroom, b.monthly, s.monthly]
                  : view === 'etf'
                    ? [b.end?.initial, b.end?.etfs, b.end ? b.end.etfs * (1 - inputs.drawdown / 100) : undefined, s.end?.etfs]
                  : view === 'loan'
                    ? [b.principal, b.payment, s.payment, b.end?.interest, s.end?.interest]
                    : [b.end?.cash, b.end?.etfs, b.end?.debt, b.end?.total,
                      b.end && renting ? b.end.total - renting.total : undefined, s.end?.total];
                return (
                  <tr key={label + i} className={i ? 'bg-teal-50 dark:bg-teal-500/10' : ''}>
                    <th scope="row">
                      {label}
                      {saved && <span className="caption block max-w-36 truncate">{i ? saved.name : 'Draft'} · {inputs.years} yr</span>}
                      {[b, s].map((r, j) => r.end && r.end.minimum < -0.005 &&
                        <span key={j} className="block text-rose-600 dark:text-rose-300">{j ? 'Stress' : 'Base'} reserve breach</span>)}
                    </th>
                    {values.map((value, idx) => <td key={idx} className={value != null && value < -0.005 ? 'text-rose-600 dark:text-rose-300' : ''}>
                      {money(symbol, value)}
                    </td>)}
                  </tr>
                );
              }))}
          </tbody>
        </table>
      </div>
      {view === 'loan' && !order.some(r => r.borrow) && <p className="report-body">Enter a loan amount to compare repayments.</p>}
      <div className="report-body caption space-y-2">
        {plans.map(({ inputs: p }, i) => <p key={i}><strong>{i ? saved?.name : 'Draft'} stress</strong> · Net savings {Math.max(0, p.savings - p.savingsCut).toFixed(2)}%, loan {(p.rate + p.rise).toFixed(2)}% throughout and ETFs down {p.drawdown}% at year {p.years}.</p>)}
        <p>A reserve breach means cash falls below the set-aside at some point. Negative balances are unfunded shortfalls. No additional borrowing or ETF sales are assumed.</p>
        <details>
          <summary className="link cursor-pointer">How the projections work</summary>
          <p className="mt-2">While waiting, all surplus stays in cash with monthly interest. Price changes compound annually before and after purchase. Duty and other closing costs are fixed estimates. Buying replaces rent with flat ownership costs and any loan payment.</p>
          <p className="mt-2">Keep emergency cash throughout and an extra buffer from settlement onward. At purchase (today if renting throughout), invest the selected share of excess cash, then the same share of positive monthly cash flow above reserves. ETF growth compounds monthly. No purchase keeps paying rent and releases the settlement buffer.</p>
          <p className="mt-2">Nominal values only. Enter returns net of fees and taxes. Existing investments, other assets, existing debt balances, sale costs, inflation, grants and further tax changes are excluded. Check duty, lending terms and tax assumptions independently.</p>
        </details>
      </div>
    </Card>
  );
}

function Deposits({ inputs, symbol, set }: Draft & { set: (rows: Deposit[]) => void }) {
  const rows = inputs.deposits;
  const result = validInputs(inputs) ? protection(inputs) : null;
  const update = (index: number, patch: Partial<Deposit>) => set(rows.map((d, i) => i === index ? { ...d, ...patch } : d));
  return (
    <>
      <p className="caption">Opening cash only. Enter each owner’s share separately, including joint deposits. Use the same licence label across related brands and the same unique name per owner. Verify eligibility and limits independently. The default assumes zero cover. Blank labels and unassigned cash count as exposed.</p>
      {rows.map((d, i) => (
        <div key={i} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          {(['owner', 'licence'] as const).map(k => <FieldLabel key={k} label={k === 'owner' ? 'Owner' : 'Banking licence'}>
            <input className={inputClass} value={d[k]} onChange={e => update(i, { [k]: e.target.value })} />
          </FieldLabel>)}
          <FieldLabel label="Deposit amount">
            <NumberField className={inputClass} min={0} step="any" value={Number.isFinite(d.amount) ? d.amount : ''}
              onChange={e => update(i, { amount: e.target.valueAsNumber })} />
          </FieldLabel>
          <Button variant="ghost" onClick={() => set(rows.filter((_, j) => i !== j))}>Remove</Button>
        </div>
      ))}
      <Button size="sm" variant="secondary" onClick={() => set([...rows, { owner: '', licence: '', amount: 0 }])}>Add deposit</Button>
      {result && (result.assigned > inputs.cash + 0.005
        ? <p role="alert">Deposits exceed opening cash. Reduce allocations to calculate protection.</p>
        : <>
          <p className="text-sm font-medium">Assumed covered {money(symbol, result.covered)} · Exposed {money(symbol, result.exposed)}</p>
          {result.rows.map((r, i) => <div key={i} className="caption break-words">{r.owner} · {r.licence} — {money(symbol, r.amount)} combined, {money(symbol, r.amount - r.covered)} above cap</div>)}
        </>)}
    </>
  );
}

interface Props {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onChange: (update: (items: Scenario[]) => Scenario[]) => void;
}

export function ScenarioView({ state, metrics, onChange }: Props) {
  const scenarios = state.scenarios ?? [];
  const symbol = state.rates.currencySymbol;
  const fresh = () => ({ inputs: example(), source: 'Fictional example', symbol });
  const [draft, setDraft] = useState<Draft>(fresh);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const saved = scenarios.find(s => s.id === selected);
  const p = draft.inputs;
  const patch = (changes: Partial<Assumptions>) => setDraft({ ...draft, inputs: { ...p, ...changes } });
  const valid = validInputs(p);
  const overallocated = valid && protection(p).assigned > p.cash + 0.005;
  const duplicate = scenarios.some(s => s.name.toLowerCase() === name.trim().toLowerCase());
  const save = () => {
    const item = { ...structuredClone(draft), id: uid('scenario'), name: name.trim() };
    onChange(items => [...items, item]);
    setSelected(item.id);
    setName('');
  };
  const field = (key: Field) => {
    const [label, , min, max] = fields[key];
    const integer = key === 'years' || key === 'term';
    return <FieldLabel key={key} label={label}>
      <NumberField className={inputClass} min={min} max={max} step={integer ? 1 : 'any'}
        value={Number.isFinite(p[key]) ? p[key] : ''} aria-invalid={!validNumber(key, p[key])}
        onChange={e => patch({ [key]: e.target.valueAsNumber })} />
      {!validNumber(key, p[key]) && <span className="text-xs text-rose-600">Enter {integer ? 'a whole number' : 'a value'} from {min} to {max}.</span>}
    </FieldLabel>;
  };
  return (
    <>
      <PageHeader title="Scenario planner" actions={<Badge tone="amber">Illustrative projections</Badge>} />
      <div className="space-y-4">
        <Card padding={false}>
          <div className="report-heading">
            <div>
              <h2>Draft · {draft.source}</h2>
              <p className="caption">Live workbook · {money(symbol, metrics.totalCashInBank)} cash · {money(symbol, metrics.surplusPerMonth)}/month including interest</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setDraft(fresh())}>Reset example</Button>
              <Button size="sm" variant="secondary" onClick={() => setDraft({
                inputs: fromWorkbook(state), symbol, source: 'Workbook snapshot ' + state.rates.financialYear,
              })}>Start from workbook</Button>
            </div>
          </div>
          <div className="report-body space-y-3">
            <p className="caption">Starting from the workbook replaces the draft with cash, estimated monthly surplus without savings interest and the emergency target. Enter rent and deposits yourself. Other inputs reset to examples. Workbook tax estimates are unverified. Only named copies are saved. Live finances and tax years stay unchanged.</p>
            <div className="flex flex-wrap items-center gap-2">
              <input className={inputClass + ' max-w-52'} aria-label="Scenario name" placeholder="Scenario name" maxLength={60} value={name} onChange={e => setName(e.target.value)} />
              <Button disabled={!valid || !name.trim() || duplicate || overallocated} onClick={save}>Save as new</Button>
              {overallocated && <a className="link text-sm" href="#deposits">Adjust deposits above opening cash to save</a>}
              {duplicate && <span className="caption">Choose a new name.</span>}
              {!!scenarios.length && <select className={inputClass + ' max-w-60'} aria-label="Compare with saved scenario" value={saved?.id ?? ''} onChange={e => setSelected(e.target.value)}>
                <option value="">Compare with saved…</option>
                {scenarios.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>}
              {saved && <>
                <Button variant="secondary" onClick={() => setDraft({ inputs: structuredClone(saved.inputs), source: saved.source, symbol: saved.symbol })}>Load copy</Button>
                <Button variant="ghost" onClick={() => {
                  if (window.confirm('Delete saved scenario “' + saved.name + '”?')) {
                    onChange(items => items.filter(item => item.id !== saved.id));
                    setSelected('');
                  }
                }}>Delete scenario</Button>
              </>}
            </div>
          </div>
        </Card>
        <div className="grid items-start gap-4 lg:grid-cols-[310px_minmax(0,1fr)]">
          <Card padding={false}>
            <div className="report-heading"><h2>Assumptions ({draft.symbol})</h2></div>
            {sections.map(([title, keys], i) => <details key={title} open={i === 0} className="border-b border-slate-200 dark:border-slate-700">
              <summary className="link cursor-pointer px-5 py-3 text-sm">{title}</summary>
              <div className="space-y-3 px-5 pb-5">{keys.map(field)}</div>
            </details>)}
          </Card>
          <div className="min-w-0 space-y-4">
            <Results draft={draft} saved={saved} />
            <Card className="space-y-3">
              <h2 id="deposits">Cash deposit protection</h2>
              {field('limit')}
              <Deposits {...draft} set={deposits => patch({ deposits })} />
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
