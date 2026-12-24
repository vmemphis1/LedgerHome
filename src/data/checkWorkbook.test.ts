import { describe, expect, it } from 'vitest';
import type { HouseholdState } from '../types/finance';
import { workbooksProblem } from './checkWorkbook';
import { cleanWorkbook, selectTaxYear } from './periods';
import { createBlankHousehold, createDefaultRates2026_27 } from './presets';

// Has every field, including the optional ones, so a field added to the types has to be added
// here too. The tests below then try to break it.
type Complete<T> = T extends object ? { [K in keyof T]-?: Complete<NonNullable<T[K]>> } : T;

const rates: Complete<HouseholdState['rates']> = {
  ...createDefaultRates2026_27(),
  taxBrackets: [{ id: 'tb_1', threshold: 0, rate: 0, source: 'ATO' }, { id: 'tb_2', threshold: 18200, rate: 0.15, source: 'ATO' }],
  sources: {
    incomeTax: 'a', medicareLevy: 'b', superGuarantee: 'c', concessionalCap: 'd', superTax: 'e', unusedCapLimit: 'f', mls: 'g',
  },
};
const complete: Complete<HouseholdState> = {
  id: 'hh', name: 'Home', createdAt: '2026-12-24T00:00:00.000Z', updatedAt: '2026-12-24T00:00:00.000Z',
  rates,
  savedRates: [{ ...structuredClone(rates), financialYear: '2025–26' }],
  members: [{
    id: 'kim', name: 'Kim', color: '#0F766E', salaryYearly: 90000, savingsInterestSharePct: 100, otherDeductions: 50,
    extraSuperMode: 'custom', customExtraSuper: 0, hasPrivateHospitalCover: true, hospitalCoverPremiumYearly: 1800,
  }],
  customIncomes: [{ id: 'in', name: 'Rent', category: 'Other income', monthlyAmount: 400, ownerId: 'joint', taxable: true, notes: '' }],
  spendingItems: [{ id: 'sp', category: 'Housing', item: 'Mortgage', monthlyAmount: 2500, taxDeductible: false, notes: '' }],
  spendingCategories: ['Housing'],
  taxDeductions: [{
    id: 'de', date: '2026-08-10', financialYear: '2026–27', personId: 'kim', supplier: 'Union', description: 'Fees',
    category: 'Union fees', amount: 600, deductiblePct: 100, receiptSource: '', notes: '', linkedSpendingId: 'sp', isEstimate: true,
  }],
  deductionCategories: ['Union fees'],
  assets: [{ id: 'as', name: 'Savings', category: 'Cash', owner: 'Joint', value: 20000, notes: '' }],
  liabilities: [{ id: 'li', name: 'Home loan', category: 'Mortgage', owner: 'Joint', value: 400000, interestRate: 6, notes: '' }],
  bankAllocations: [{ id: 'ba', bankName: 'Big Bank', owner: 'kim', amount: 20000, interestRate: 5, notes: '' }],
  balanceSheetSettings: { savingsInterestRate: 0.05, emergencyFundMonths: 6 },
  currentHoldings: [{ id: 'ho', name: 'Shares', symbol: 'VAS', type: 'ETF', costBasis: 10000, currentValue: 12000, notes: '' }],
  etfTargets: [{
    id: 'et', holdingId: 'ho', ticker: 'VAS', name: 'Shares', targetSharePct: 100, managementFeePct: 0.07,
    expectedReturnBeforeFeesPct: 7, color: '#0F766E',
  }],
  portfolioPlan: {
    amountInvestedPerYear: 12000, brokeragePerTrade: 5, firstPurchaseDate: '2027-01-10', purchasesPerYear: 12, projectionYears: 10,
  },
};

// Every place in the workbook, such as ['members', '0', 'name'].
function places(value: unknown, at: string[] = []): string[][] {
  if (typeof value !== 'object' || value === null) return [at];
  return [...(at.length ? [at] : []), ...Object.entries(value).flatMap(([key, child]) => places(child, [...at, key]))];
}
// A copy of the workbook as the server would receive it, with one place changed.
function changed(at: string[], change: (parent: Record<string, unknown>, key: string) => void): unknown {
  const copy = structuredClone(complete) as unknown as Record<string, unknown>;
  const parent = at.slice(0, -1).reduce((node, key) => node[key] as Record<string, unknown>, copy);
  change(parent, at[at.length - 1]);
  return copy;
}
const kind = (value: unknown) => (Array.isArray(value) ? 'list' : value === null ? 'null' : typeof value);
const valueAt = (at: string[]) => at.reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], complete);

describe('workbooksProblem', () => {
  it('accepts complete workbooks, and none at all', () => {
    expect(workbooksProblem([complete])).toBeNull();
    expect(workbooksProblem([complete, { ...complete, id: 'other' }])).toBeNull();
    expect(workbooksProblem([])).toBeNull();
  });

  it('refuses the wrong kind of value in every field', () => {
    const accepted: string[] = [];
    for (const at of places(complete)) {
      const wrong = [null, 'text', 5, true, [], {}].filter((value) => kind(value) !== kind(valueAt(at)));
      if (typeof valueAt(at) === 'number') wrong.push(NaN, Infinity);
      for (const value of wrong) {
        if (workbooksProblem([changed(at, (parent, key) => { parent[key] = value; })]) === null) {
          accepted.push(`${at.join('.')} = ${JSON.stringify(value)}`);
        }
      }
    }
    expect(accepted).toEqual([]);
  });

  it('refuses a workbook with anything missing, except what is optional', () => {
    const optional = places(complete)
      .filter((at) => !/^\d+$/.test(at[at.length - 1]))
      .filter((at) => workbooksProblem([changed(at, (parent, key) => { delete parent[key]; })]) === null)
      .map((at) => at.join('.'));
    const sources = Object.keys(rates.sources);
    expect(optional).toEqual([
      'rates.taxBrackets.0.source', 'rates.taxBrackets.1.source',
      ...sources.map((key) => `rates.sources.${key}`),
      'savedRates',
      'savedRates.0.taxBrackets.0.source', 'savedRates.0.taxBrackets.1.source',
      ...sources.map((key) => `savedRates.0.sources.${key}`),
      'members.0.otherDeductions',
      'customIncomes.0.notes',
      'spendingItems.0.notes',
      'taxDeductions.0.notes', 'taxDeductions.0.linkedSpendingId', 'taxDeductions.0.isEstimate',
      'assets.0.notes',
      'liabilities.0.interestRate', 'liabilities.0.notes',
      'bankAllocations.0.interestRate', 'bankAllocations.0.notes',
      'currentHoldings.0.currentValue', 'currentHoldings.0.notes',
      'etfTargets.0.holdingId', 'etfTargets.0.color',
    ]);
  });

  it('refuses ids that are blank, shared or unusable', () => {
    const lists = places(complete).filter((at) => at[at.length - 1] === 'id' && at.length > 1);
    expect(lists.length).toBeGreaterThan(12);
    for (const at of lists) {
      for (const id of ['', '  ', '__proto__', 'constructor']) {
        expect(workbooksProblem([changed(at, (parent, key) => { parent[key] = id; })])).toContain('needs a usable value for id');
      }
      const list = at.slice(0, -2);
      const twice = changed(list, (parent, key) => { parent[key] = [...(parent[key] as unknown[]), ...(parent[key] as unknown[])]; });
      expect(workbooksProblem([twice])).toContain('has the same id as another one');
    }
    expect(workbooksProblem([complete, complete])).toBe('"Home" has the same id as another one.');
  });

  it('refuses choices the app does not offer', () => {
    for (const at of [['members', '0', 'extraSuperMode'], ['assets', '0', 'category'], ['liabilities', '0', 'category'], ['currentHoldings', '0', 'type']]) {
      expect(workbooksProblem([changed(at, (parent, key) => { parent[key] = 'Something else'; })])).toContain('needs one of');
    }
  });

  it('refuses text that is not a date', () => {
    for (const at of [['rates', 'fyStartDate'], ['rates', 'fyEndDate'], ['taxDeductions', '0', 'date'], ['portfolioPlan', 'firstPurchaseDate']]) {
      const withDate = (value: string) => workbooksProblem([changed(at, (parent, key) => { parent[key] = value; })]);
      for (const value of ['tomorrow', '2026', '1/7/2026', '2026-07-01T00:00:00Z']) expect(withDate(value)).toContain('needs a date');
      for (const value of ['', '2027-06-30', '20270-06-30']) expect(withDate(value)).toBeNull();
    }
  });

  it('says which workbook and which item to fix', () => {
    const problem = (at: string[], value: unknown) => workbooksProblem([changed(at, (parent, key) => { parent[key] = value; })]);
    expect(problem(['assets'], undefined)).toBe('"Home" needs a list for assets.');
    expect(problem(['rates', 'medicareLevyRate'], null)).toBe('"Home" needs a number for rates.medicareLevyRate.');
    expect(problem(['members', '0', 'salaryYearly'], '90000')).toBe('"Kim" in members of "Home" needs a number for salaryYearly.');
    expect(problem(['spendingItems', '0', 'monthlyAmount'], null)).toBe('"Mortgage" in spendingItems of "Home" needs a number for monthlyAmount.');
    expect(problem(['members', '0'], null)).toBe('Item 1 in members of "Home" is empty or damaged.');
    expect(problem(['savedRates', '0', 'taxBrackets', '1', 'rate'], null))
      .toBe('Item 2 in taxBrackets of "2025–26" in savedRates of "Home" needs a number for rate.');
    expect(workbooksProblem([null])).toBe('Workbook 1 is empty or damaged.');
    expect(workbooksProblem({})).toBe('The workbooks need to be in a list.');
  });

  it('accepts what happens in normal use', () => {
    const blank = createBlankHousehold('');
    const people = createBlankHousehold('Two people', [{ name: 'Kim', salaryYearly: 90000 }, { name: '' }]);
    const nextYear = selectTaxYear(selectTaxYear({ ...complete, id: 'years' }, '2027–28'), '2024–25');
    const personRemoved = { ...complete, id: 'removed', members: [] };
    const halfTyped = {
      ...complete, id: 'typing', name: '', rates: { ...rates, currencySymbol: '', medicareLevyRate: 20 },
      members: [{ ...complete.members[0], savingsInterestSharePct: 120, salaryYearly: -5 }],
      portfolioPlan: { ...complete.portfolioPlan, firstPurchaseDate: '', purchasesPerYear: 7.5 },
    };
    // Settings that older versions kept, and one from a feature that was taken out again.
    const older = {
      ...complete, id: 'older', scenarios: [{ id: 's', name: 'Car' }],
      rates: { ...rates, depositGuaranteeLimitPerPerson: 250000, useStandardWorkDeductionFloor: true },
      portfolioPlan: { ...complete.portfolioPlan, lumpSumAtStart: 0, useHoldingsSumForCurrentValue: false },
    };
    const list = [blank, people, nextYear, personRemoved, halfTyped, older];
    for (const workbooks of [list, list.map((w) => cleanWorkbook(w as HouseholdState))]) {
      expect(workbooksProblem(JSON.parse(JSON.stringify(workbooks)))).toBeNull();
    }
  });
});
