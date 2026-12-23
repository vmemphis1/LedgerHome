import type { HouseholdState } from '../types/finance';
import { computeHouseholdMetrics, futureValueAnnuity } from './calculations';

// Label, illustrative default, minimum and maximum. Rates in percentage points.
const amount = 1e12;
export const fields = {
  cash: ['Opening cash', 580000, 0, amount],
  surplus: ['Monthly surplus after rent, excluding interest', 3000, -amount, amount],
  rent: ['Monthly rent avoided after purchase', 2000, 0, amount],
  savings: ['Net savings rate (% p.a.)', 2, 0, 100],
  savingsCut: ['Savings rate fall (points)', 1, 0, 100],
  emergency: ['Emergency reserve', 30000, 0, amount],
  buffer: ['Extra settlement buffer', 10000, 0, amount],
  price: ['Home price today', 600000, 1, amount],
  growth: ['Annual price change (%)', 2, -50, 50],
  duty: ['Estimated transfer duty', 25000, 0, amount],
  closing: ['Legal, inspection and moving costs', 5000, 0, amount],
  bills: ['Annual rates, insurance and strata', 5000, 0, amount],
  repairs: ['Annual maintenance', 6000, 0, amount],
  loan: ['Optional loan amount', 150000, 0, amount],
  rate: ['Loan rate (% p.a.)', 6, 0, 100],
  rise: ['Loan rate rise (points)', 3, 0, 100],
  term: ['Loan term (years)', 25, 1, 40],
  allocation: ['Investable cash to ETFs (%)', 40, 0, 100],
  returns: ['Net ETF return (% p.a.)', 4, -100, 100],
  drawdown: ['Final ETF fall (%)', 40, 0, 100],
  years: ['Comparison horizon (years)', 10, 4, 40],
  limit: ['Assumed cap per owner per licence', 0, 0, amount],
} as const;
export type Field = keyof typeof fields;
export type Deposit = { owner: string; licence: string; amount: number };
export type Assumptions = Record<Field, number> & { deposits: Deposit[] };
export interface Scenario {
  id: string;
  name: string;
  symbol: string;
  source: string;
  inputs: Assumptions;
}

export function example(): Assumptions {
  const values = Object.entries(fields).map(([key, [, value]]) => [key, value]);
  return {
    ...Object.fromEntries(values) as Record<Field, number>,
    deposits: [
      { owner: 'Alex', licence: 'Bank A', amount: 290000 },
      { owner: 'Sam', licence: 'Bank A', amount: 290000 },
    ],
  };
}

// Recompute with zero interest so the monthly surplus never includes interest twice.
// Do not infer rent from free text or assume bank brands represent separate licences.
export function fromWorkbook(state: HouseholdState): Assumptions {
  const metrics = computeHouseholdMetrics({
    ...state, balanceSheetSettings: { ...state.balanceSheetSettings, savingsInterestRate: 0 },
  });
  return {
    ...example(), cash: metrics.totalCashInBank, surplus: Number(metrics.surplusPerMonth.toFixed(2)),
    emergency: Math.max(0, metrics.emergencyFundTarget), rent: 0, deposits: [],
  };
}

export function validNumber(key: Field, value: unknown): boolean {
  const [, , min, max] = fields[key];
  return typeof value === 'number' && value >= min && value <= max &&
    (key !== 'years' && key !== 'term' || Number.isInteger(value));
}

export function validInputs(value: unknown): value is Assumptions {
  if (!value || typeof value !== 'object') return false;
  const p = value as Assumptions;
  return (Object.keys(fields) as Field[]).every(key => validNumber(key, p[key])) &&
    Array.isArray(p.deposits) && p.deposits.every(d => d && typeof d.owner === 'string' &&
      typeof d.licence === 'string' && validNumber('cash', d.amount));
}

export function protection(p: Assumptions) {
  const groups = new Map<string, Deposit>();
  let assigned = 0;
  for (const d of p.deposits) {
    assigned += d.amount;
    const owner = d.owner.trim();
    const licence = d.licence.trim();
    if (!owner || !licence) continue;
    const key = JSON.stringify([owner.toLowerCase(), licence.toLowerCase()]);
    const amount = (groups.get(key)?.amount ?? 0) + d.amount;
    groups.set(key, { owner, licence, amount });
  }
  const rows = [...groups.values()].map(d => ({ ...d, covered: Math.min(p.limit, d.amount) }));
  const covered = rows.reduce((sum, d) => sum + d.covered, 0);
  return { rows, assigned, covered, exposed: p.cash - covered };
}

export function repayment(principal: number, annualPct: number, years: number) {
  const rate = annualPct / 1200;
  return rate < 1e-12 ? principal / (years * 12)
    : principal * rate / -Math.expm1(-years * 12 * Math.log1p(rate));
}

export type Timing = 0 | 1 | 2 | 3 | null;
export function project(p: Assumptions, delay: Timing, borrow: boolean, stress = false) {
  const buying = delay !== null;
  const wait = (delay ?? 0) * 12;
  const cashRate = Math.max(0, p.savings - (stress ? p.savingsCut : 0)) / 1200;
  const atDecision = p.cash * (1 + cashRate) ** wait + futureValueAnnuity(cashRate, wait, p.surplus);
  const price = buying ? p.price * (1 + p.growth / 100) ** (delay ?? 0) : 0;
  const principal = borrow ? Math.min(price, p.loan) : 0;
  const required = buying ? price - principal + p.duty + p.closing : 0;
  const reserved = p.emergency + (buying ? p.buffer : 0);
  const headroom = atDecision - required - reserved;
  const apr = p.rate + (stress ? p.rise : 0);
  const payment = repayment(principal, apr, p.term);
  const operating = p.surplus + (buying ? p.rent - (p.bills + p.repairs) / 12 : 0);
  const summary = { price, principal, required, atDecision, headroom, payment, monthly: operating - payment };
  // Never show an unfunded purchase as a successful projection.
  if (buying && headroom < -0.005) return { ...summary, end: null };

  const fraction = p.allocation / 100;
  const initial = Math.max(0, headroom) * fraction;
  let etfs = initial;
  let cash = atDecision - required - etfs;
  let debt = principal;
  let interest = 0;
  let minimum = Math.min(p.cash - p.emergency, cash - reserved);
  const monthlyGrowth = (1 + p.returns / 100) ** (1 / 12);
  for (let month = 1; month <= p.years * 12 - wait; month++) {
    const charge = debt * apr / 1200;
    interest += charge;
    const remaining = Math.max(0, p.term * 12 - month);
    const due = month <= p.term * 12 ? payment : 0;
    // Present value of remaining payments avoids accumulating rounding errors
    // on long, high-interest stress paths.
    const rate = apr / 1200;
    debt = rate < 1e-12 ? payment * remaining
      : payment * -Math.expm1(-remaining * Math.log1p(rate)) / rate;
    const flow = operating - due;
    cash += Math.max(0, cash) * cashRate + flow;
    const invest = Math.min(Math.max(0, cash - reserved), Math.max(0, flow) * fraction);
    cash -= invest;
    etfs = etfs * monthlyGrowth + invest;
    minimum = Math.min(minimum, cash - reserved);
  }
  if (stress) etfs *= 1 - p.drawdown / 100;
  const home = buying ? p.price * (1 + p.growth / 100) ** p.years : 0;
  return { ...summary, end: { cash, debt, interest, initial, etfs, minimum, total: cash + etfs + home - debt } };
}

export function compare(p: Assumptions) {
  const timings: Timing[] = [0, 1, 2, 3, null];
  return timings.flatMap(delay => (delay === null || !p.loan ? [false] : [false, true]).map(borrow => ({
    delay, borrow, base: project(p, delay, borrow), stress: project(p, delay, borrow, true),
  })));
}
