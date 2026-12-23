import { describe, expect, it } from 'vitest';
import { createBlankHousehold } from '../data/presets';
import { selectTaxYear } from '../data/periods';
import { parseHouseholdJson } from '../utils/importExport';
import { compare, example, fromWorkbook, project, protection, repayment, validInputs } from './scenarios';

const flat = {
  ...example(), cash: 150000, price: 100000, growth: 0, savings: 0, surplus: 1000, rent: 500,
  bills: 1200, repairs: 1200, duty: 2000, closing: 3000, emergency: 10000, buffer: 5000,
  allocation: 0, loan: 60000, term: 5, rate: 0, years: 5, deposits: [],
};

describe('Household decisions', () => {
  it('compares all dates at a common horizon and replaces rent only after settlement', () => {
    expect(compare(flat)).toHaveLength(9);
    const cash = compare({ ...flat, loan: 0 }).map(r => r.base);
    expect(cash.map(b => b.headroom)).toEqual([30000, 42000, 54000, 66000, 140000]);
    expect(cash.map(b => b.end?.total)).toEqual([223000, 219400, 215800, 212200, 210000]);
    expect(cash.at(-1)?.required).toBe(0);
  });

  it('compounds waiting cash and price, and flags a gap when savings rates fall', () => {
    const p = { ...flat, cash: 125000, surplus: 0, savings: 12, savingsCut: 12, growth: 10 };
    const result = project(p, 1, false);
    expect(result.price).toBeCloseTo(110000);
    expect(result.headroom).toBeCloseTo(125000 * 1.01 ** 12 - 130000);
    expect(project(p, 1, false, true).end).toBeNull();
    expect(project({ ...p, cash: 119999 }, 0, false).end).toBeNull();
  });

  it('amortises the loan, stops after payoff and reports stress interest and reserve risk', () => {
    expect(repayment(100000, 6, 30)).toBeCloseTo(599.55);
    const loan = project(flat, 0, true);
    expect(loan.payment).toBe(1000);
    expect(loan.monthly).toBe(300);
    expect(loan.end).toMatchObject({ debt: 0, interest: 0, total: 223000 });
    const longer = project({ ...flat, years: 10 }, 0, true);
    expect(longer.end?.total).toBe(301000);
    const shocked = project(flat, 0, true, true);
    expect(shocked.payment).toBeGreaterThan(1000);
    expect(shocked.end?.interest).toBeCloseTo(shocked.payment * 60 - flat.loan);
    expect(project({ ...flat, term: 10, years: 5 }, 0, true).end?.debt).toBeCloseTo(30000);
    expect(project({ ...flat, surplus: -1000 }, 0, false).end?.minimum).toBeLessThan(0);
  });

  it('invests only excess money after settlement and stresses ETF value separately', () => {
    const p = { ...flat, allocation: 100, returns: 0, drawdown: 50 };
    expect(project(p, 1, false).end).toMatchObject({ cash: 15000, etfs: 42000 + 48 * 1300 });
    expect(project(p, 1, false, true).end?.etfs).toBeCloseTo((42000 + 48 * 1300) / 2);
    expect(project({ ...p, returns: 5, surplus: 0 }, null, false).end?.etfs).toBeCloseTo(140000 * 1.05 ** 5);
  });

  it('aggregates owner shares across brands and excludes incomplete or unallocated cash', () => {
    const deposits = [
      { owner: ' Kim ', licence: 'A', amount: 80 }, { owner: 'kim', licence: 'a', amount: 60 },
      { owner: 'Lee', licence: 'A', amount: 110 }, { owner: 'Kim', licence: 'B', amount: 80 },
      { owner: 'Kim', licence: '', amount: 30 },
    ];
    expect(protection({ ...flat, cash: 400, limit: 100, deposits })).toMatchObject({ covered: 280, exposed: 120 });
    expect(protection(example()).covered).toBe(0);
  });

  it('keeps scenarios independent through edits, backups and year changes', () => {
    const ws = createBlankHousehold('Example', [{ name: 'Alex', salaryYearly: 80000 }]);
    ws.assets.push({ id: 'a', name: 'Bank', category: 'Cash', value: 50000, owner: 'Joint' });
    const next = selectTaxYear(ws, '2040–41');
    const before = structuredClone(next);
    const draft = fromWorkbook(next);
    expect(draft.cash).toBe(50000);
    expect(draft.surplus).toBe(fromWorkbook(ws).surplus);
    draft.cash = 1;
    compare(draft);
    expect(next).toEqual(before);
    const item = { id: 's', name: 'Example', inputs: draft, symbol: '$', source: 'Snapshot' };
    const restored = parseHouseholdJson(JSON.stringify({ ...next, scenarios: [item] }));
    expect(restored.id).not.toBe(next.id);
    expect(restored.scenarios).toEqual([item]);
    expect(selectTaxYear(restored, ws.rates.financialYear).assets).toEqual(ws.assets);
    expect(restored.savedRates).toEqual(before.savedRates);
    expect(restored.taxDeductions).toEqual(before.taxDeductions);
    expect(() => parseHouseholdJson(JSON.stringify({ ...next, scenarios: [{ ...item, inputs: { ...draft, allocation: 110 } }] }))).toThrow();
    expect(() => parseHouseholdJson(JSON.stringify({ revision: 1, workspaces: [next] }))).toThrow();
    expect(validInputs({ ...flat, years: 1e20 })).toBe(false);
    expect(validInputs({ ...flat, deposits: [null] })).toBe(false);
  });
});
