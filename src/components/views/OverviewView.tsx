import { useState } from 'react';
import { Cell, Pie, PieChart, Tooltip } from 'recharts';
import type { ComputedHouseholdMetrics, HouseholdState } from '../../types/finance';
import { formatCurrency, formatPercent } from '../../utils/format';
import { Card, PageHeader, Select } from '../ui/Primitives';
import { ProjectionChart } from '../ui/ProjectionChart';

export type NavTab = 'overview' | 'graphs' | 'budget' | 'tax' | 'deductions' | 'balance_sheet' | 'portfolio' | 'scenarios' | 'rates';

interface OverviewViewProps {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onNavigate: (tab: NavTab) => void;
}

export function OverviewView({ state, metrics: m, onNavigate }: OverviewViewProps) {
  const [monthly, setMonthly] = useState(true);
  const symbol = state.rates.currencySymbol;
  const fmt = (n: number) => formatCurrency(n, { symbol, decimals: 2 });
  const period = (n: number) => fmt(monthly ? n / 12 : n);
  const assets = [
    { name: 'Cash', value: m.totalCashInBank, color: '#007ab8' },
    { name: 'Investments', value: m.portfolioValue, color: '#56bce5' },
    { name: 'Super', value: m.totalSuper, color: '#008c80' },
    { name: 'Other assets', value: Math.max(0, m.totalAssets - m.totalCashInBank - m.portfolioValue - m.totalSuper), color: '#8194ac' },
  ];
  const last = m.projection[m.projection.length - 1];
  const expenses = m.spendingByCategory.filter(row => row.yearly > 0).sort((a,b) => b.yearly - a.yearly);
  const cashFlow = [
    { label: 'Take-home income', value: state.members.length ? m.householdTakeHomeIncome : m.totalIncomeYearly, color: '#1794cf' },
    { label: 'Spending', value: m.totalSpendingYearly, color: '#ef9850' },
  ];
  const max = Math.max(...cashFlow.map(row => row.value), 1);
  const link = (tab: NavTab, label: string) => <button className="link" onClick={() => onNavigate(tab)}>{label}</button>;
  return (
    <div className="space-y-5">
      <PageHeader title="Overview" />
      {m.unallocatedDeductions > 0 && <div className="border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        {fmt(m.unallocatedDeductions)} in deductions still need an owner. {link('deductions', 'Review deductions')}
      </div>}
      <div className="dashboard grid grid-cols-1 gap-5 md:grid-cols-2">
        <Card padding={false}>
          <div className="report-heading">
            <h2>Cash flow</h2>
            <Select className="period" aria-label="Cash flow period" value={monthly ? 'month' : 'year'} onChange={e => setMonthly(e.target.value === 'month')}>
              <option value="month">Monthly</option><option value="year">Yearly</option>
            </Select>
          </div>
          <div className="report-body">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span>{monthly ? 'Monthly' : 'Annual'} {m.surplusPerYear < 0 ? 'shortfall' : 'surplus'}</span>
              <strong className={`figure ${m.surplusPerYear < 0 ? 'text-rose-600' : ''}`}>{period(m.surplusPerYear)}</strong>
            </div>
            {cashFlow.map(row => <div key={row.label} className="mt-4">
              <div className="flex justify-between gap-3"><span>{row.label}</span><span>{period(row.value)}</span></div>
              <div className="mt-1.5 h-4 bg-slate-100 dark:bg-slate-800">
                <div className="h-full" style={{ width: `${Math.max(0, row.value) / max * 100}%`, background: row.color }} />
              </div>
            </div>)}
          </div>
          <div className="report-footer">{link('budget', 'Edit budget')}{link('tax', 'View tax and super')}</div>
        </Card>

        <Card padding={false}>
          <div className="report-heading"><h2>Net worth</h2><strong className="figure">{fmt(m.netWorth)}</strong></div>
          <div className="report-body flex flex-wrap items-center justify-center gap-5">
            <PieChart width={150} height={150}>
              <Pie data={m.totalAssets ? assets : [{ name: 'Assets', value: 1 }]} dataKey="value" innerRadius={51} outerRadius={73}
                isAnimationActive={false} stroke="none" paddingAngle={m.totalAssets ? 1 : 0}>
                {m.totalAssets ? assets.map(row => <Cell key={row.name} fill={row.color} />) : <Cell fill="#dfe7ed" />}
              </Pie>
              {m.totalAssets > 0 && <Tooltip formatter={(v: number) => fmt(v)} />}
            </PieChart>
            <div className="min-w-44 flex-1">
              {assets.map(row => (
                <div key={row.name} className="py-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <span><i className="mr-2 inline-block size-2.5" style={{ backgroundColor: row.color }} />{row.name}</span>
                    <span>{fmt(row.value)}</span>
                  </div>
                  {row.name === 'Cash' && (
                    <div className="caption mt-1 flex items-baseline justify-between gap-3 pl-4.5">
                      <span>Emergency fund</span>
                      <span>{fmt(m.emergencyFundTarget)}</span>
                    </div>
                  )}
                </div>
              ))}
              <div className="mt-1 flex justify-between border-t border-slate-200 pt-2 dark:border-slate-700"><b>Assets</b><b>{fmt(m.totalAssets)}</b></div>
              <div className="mt-1 flex justify-between"><span>Liabilities</span><span>{fmt(m.totalLiabilities)}</span></div>
            </div>
          </div>
          <div className="report-footer">{link('balance_sheet', 'View balance sheet')}</div>
        </Card>

        <Card padding={false}>
          <div className="report-heading"><h2>{expenses.length > 6 ? 'Top six monthly expenses by category' : 'Monthly spending'}</h2><strong>{fmt(m.totalSpendingMonthly)}</strong></div>
          <div className="report-body">
            {expenses.length ? expenses.slice(0, 6).map(row => (
              <div key={row.category} className="grid grid-cols-[1fr_25%_auto] items-center gap-3 border-b border-slate-100 py-2.5 dark:border-slate-800">
                <span>{row.category}</span>
                <div className="h-2 bg-slate-100 dark:bg-slate-800" title={formatPercent(row.shareOfSpending)}>
                  <div style={{width: formatPercent(row.shareOfSpending)}} className="h-full bg-sky-600" />
                </div>
                <div className="min-w-20 text-right">{fmt(row.monthly)}</div>
              </div>
            )) : <div className="empty-report">Add expenses in Budget to see where your money goes each month.</div>}
          </div>
          <div className="report-footer">{link('budget', 'View all expenses')}</div>
        </Card>

        <Card padding={false}>
          <div className="report-heading"><h2>Investments</h2><span className="caption">{last.year}-year projection</span></div>
          <div className="report-body">
            <div className="mb-3 flex flex-wrap justify-between gap-3">
              <div><div className="caption">Current value</div><b>{fmt(m.portfolioValue)}</b></div>
              <div className="text-right"><div className="caption">Projected value</div><b>{fmt(last.etfTotal)}</b></div>
            </div>
            {m.portfolioValue || last.etfTotal ? <ProjectionChart metrics={m} symbol={symbol} height={146} /> :
              <div className="empty-report">Enter a holding or plan recurring contributions to see how your portfolio could grow.</div>}
          </div>
          <div className="report-footer">{link('portfolio', 'View investment plan')}</div>
        </Card>
      </div>
    </div>
  );
}
