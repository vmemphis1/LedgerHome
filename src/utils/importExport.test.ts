import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { workbooksProblem } from '../data/checkWorkbook';
import { createBlankHousehold } from '../data/presets';
import {
  buildHouseholdWorkbook,
  importHouseholdFile,
  importHouseholdFromWorkbook,
  MAX_IMPORT_BYTES,
  parseHouseholdJson,
} from './importExport';
import { computeHouseholdMetrics } from '../engine/calculations';
import type { HouseholdState } from '../types/finance';

function createSyntheticTestHousehold(): HouseholdState {
  const base = createBlankHousehold('Test Household', [
    { name: 'Person A', salaryYearly: 80000 },
    { name: 'Person B', salaryYearly: 90000 },
  ]);
  const [p1, p2] = base.members;
  return {
    ...base,
    spendingItems: [
      { id: 'sp1', category: 'Housing', item: 'Rent', monthlyAmount: 2000, taxDeductible: false },
      { id: 'sp2', category: 'Groceries and personal', item: 'Food', monthlyAmount: 800, taxDeductible: false },
    ],
    taxDeductions: [
      {
        id: 'ded1',
        date: '2026-08-10',
        financialYear: '2026–27',
        personId: p1.id,
        supplier: 'Association',
        description: 'Annual membership',
        category: 'Professional Registrations',
        amount: 400,
        deductiblePct: 100,
        receiptSource: 'Invoice #1',
      },
    ],
    assets: [
      { id: 'as1', name: 'Savings', category: 'Cash', owner: 'Joint', value: 100000 },
      { id: 'as2', name: 'Super B', category: 'Super', owner: p2.id, value: 50000 },
    ],
    liabilities: [
      { id: 'li1', name: 'Credit card', category: 'Credit Card', owner: 'Joint', value: 2000 },
    ],
    currentHoldings: [
      { id: 'hd1', name: 'Total Market ETF', symbol: 'VTI', type: 'ETF', costBasis: 10000 },
    ],
    etfTargets: [
      { id: 'etf1', ticker: 'ETF1', name: 'Growth ETF', targetSharePct: 60, managementFeePct: 0.08, expectedReturnBeforeFeesPct: 6.5 },
      { id: 'etf2', ticker: 'ETF2', name: 'Bond ETF', targetSharePct: 40, managementFeePct: 0.1, expectedReturnBeforeFeesPct: 4.2 },
    ],
    portfolioPlan: {
      ...base.portfolioPlan,
      amountInvestedPerYear: 12000,
    },
  };
}

describe('Import / Export Utilities', () => {
  it('round-trips HouseholdState losslessly via JSON', () => {
    const synthetic = createSyntheticTestHousehold();
    const json = JSON.stringify(synthetic);
    const restored = parseHouseholdJson(json);

    expect(restored.name).toBe(synthetic.name);
    expect(restored.members).toHaveLength(synthetic.members.length);
    expect(restored.spendingItems).toHaveLength(synthetic.spendingItems.length);
    expect(restored.etfTargets).toHaveLength(synthetic.etfTargets.length);
    expect(Math.round(computeHouseholdMetrics(restored).netWorth)).toBe(
      Math.round(computeHouseholdMetrics(synthetic).netWorth)
    );
  });

  it('preserves a named, symbol-free plan and its schedule in Excel', () => {
    const state = createSyntheticTestHousehold();
    state.portfolioPlan.projectionYears = 7;
    state.portfolioPlan.purchasesPerYear = 26;
    state.etfTargets = state.etfTargets.map((item, i) => ({
      ...item, ticker: '', name: i ? 'International shares' : 'Bonds',
    }));
    const wb = buildHouseholdWorkbook(state);
    expect(JSON.stringify(wb.Sheets)).not.toMatch(/deposit guarantee|not guaranteed/i);
    const result = importHouseholdFromWorkbook(wb);
    expect(result.etfTargets.map(item => item.name)).toEqual(['Bonds', 'International shares']);
    expect(result.portfolioPlan).toEqual(state.portfolioPlan);
    expect(computeHouseholdMetrics(result).projection[7].etfTotal)
      .toBeCloseTo(computeHouseholdMetrics(state).projection[7].etfTotal);
  });

  it('round-trips HouseholdState through 7-tab Excel workbook (.xlsx)', () => {
    const synthetic = createSyntheticTestHousehold();
    const wb = buildHouseholdWorkbook(synthetic);

    expect(wb.SheetNames).toEqual([
      'Summary',
      'Budget',
      'Tax',
      'Tax Deductions',
      'Balance Sheet',
      'Portfolio',
      'Rates',
    ]);

    const imported = importHouseholdFromWorkbook(wb, 'Round Trip.xlsx');
    const origMetrics = computeHouseholdMetrics(synthetic);
    const impMetrics = computeHouseholdMetrics(imported);

    expect(imported.members).toHaveLength(synthetic.members.length);
    expect(imported.spendingItems).toHaveLength(synthetic.spendingItems.length);
    expect(imported.assets).toHaveLength(synthetic.assets.length);
    expect(imported.etfTargets).toHaveLength(synthetic.etfTargets.length);
    expect(Math.round(impMetrics.totalSpendingYearly)).toBe(Math.round(origMetrics.totalSpendingYearly));
    expect(Math.round(impMetrics.netWorth)).toBe(Math.round(origMetrics.netWorth));
    expect(Math.round(impMetrics.projection[10].etfTotal)).toBe(Math.round(origMetrics.projection[10].etfTotal));
  });
});

describe('importHouseholdFile', () => {
  it('imports a JSON backup and an Excel workbook', async () => {
    const state = createSyntheticTestHousehold();
    const json = new File([JSON.stringify(state)], 'backup.json');
    expect((await importHouseholdFile(json)).members).toHaveLength(2);

    const bytes = XLSX.write(buildHouseholdWorkbook(state), { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const xlsx = new File([bytes], 'backup.xlsx');
    const imported = await importHouseholdFile(xlsx);
    expect(imported.members.map((m) => m.salaryYearly)).toEqual([80000, 90000]);
  });

  it('refuses oversized and unsupported files', async () => {
    const huge = new File([new Uint8Array(MAX_IMPORT_BYTES + 1)], 'huge.xlsx');
    await expect(importHouseholdFile(huge)).rejects.toThrow('larger than 20 MB');
    await expect(importHouseholdFile(new File(['x'], 'notes.txt'))).rejects.toThrow('.xlsx');
  });

  it('does not let a JSON backup change object prototypes', async () => {
    const hostile = new File(['{"name":"x","__proto__":{"polluted":true},"rates":{"__proto__":{"polluted":true}}}'], 'x.json');
    await importHouseholdFile(hostile);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('Checking imports', () => {
  it('refuses a damaged JSON file and says what is wrong', () => {
    const state = createSyntheticTestHousehold();
    const attempt = (change: object) => () => parseHouseholdJson(JSON.stringify({ ...state, ...change }));
    expect(attempt({})).not.toThrow();
    expect(attempt({ members: [{ ...state.members[0], salaryYearly: 'a lot' }] }))
      .toThrow('This file can\'t be imported. "Person A" in members of "Test Household" needs a number for salaryYearly.');
    expect(attempt({ members: [null] })).toThrow('Item 1 in members of "Test Household" is empty or damaged.');
    expect(attempt({ assets: [state.assets[0], state.assets[0]] })).toThrow('has the same id as another one');
    expect(attempt({ name: 5 })).toThrow('needs text for name');
  });

  it('refuses a JSON file that is not a workbook', () => {
    for (const other of [{}, [], { revision: 3, workspaces: [createSyntheticTestHousehold()] }]) {
      expect(() => parseHouseholdJson(JSON.stringify(other))).toThrow("That file isn't a LedgerHome workbook.");
    }
  });

  it('can save everything it imports', () => {
    const state = createSyntheticTestHousehold();
    const legacy = { ...state, assets: [{ ...state.assets[0], category: 'Term deposits' }] };
    const imports = [
      parseHouseholdJson('{"name":"Only a name"}'),
      parseHouseholdJson(JSON.stringify(state)),
      parseHouseholdJson(JSON.stringify(legacy)),
      importHouseholdFromWorkbook(buildHouseholdWorkbook(state)),
      importHouseholdFromWorkbook(buildHouseholdWorkbook(createBlankHousehold('Blank'))),
    ];
    expect(workbooksProblem(JSON.parse(JSON.stringify(imports)))).toBeNull();
    expect(imports[2].assets[0].category).toBe('Other');
  });

  it('matches asset categories in Excel files to the ones the app uses', () => {
    const wb = buildHouseholdWorkbook(createBlankHousehold('Home'));
    wb.Sheets['Balance Sheet'] = XLSX.utils.aoa_to_sheet([
      ['Assets'], ['Savings', '', 100, 'cash'], ['Coins', '', 200, 'Collectibles'], ['Car', '', 300, ''],
    ]);
    expect(importHouseholdFromWorkbook(wb).assets.map((a) => a.category)).toEqual(['Cash', 'Other', 'Vehicle']);
  });
});

describe('Portfolio compatibility', () => {
  it('links old holdings by symbol and drops retired deposit settings without adjusting cash interest', () => {
    const legacy = createSyntheticTestHousehold();
    legacy.etfTargets[0].ticker = 'vti';
    const restored = parseHouseholdJson(JSON.stringify({
      ...legacy,
      portfolioPlan: { ...legacy.portfolioPlan, useHoldingsSumForCurrentValue: false, lumpSumAtStart: 50000 },
      balanceSheetSettings: { ...legacy.balanceSheetSettings, deductLumpSumFromInterest: true },
    }));
    expect(restored.etfTargets[0].holdingId).toBe('hd1');
    expect(JSON.stringify(restored)).not.toMatch(/lumpSum|useHoldingsSum/i);
    const metrics = computeHouseholdMetrics(restored);
    expect(metrics.savingsInterestYearly).toBe(5000);
    expect(metrics.projection[0].etfValues.etf1).toBe(10000);
    expect(metrics.projection[0].totalPaidIn).toBe(0);
  });

  it('keeps current values and investment links across Excel export and import', () => {
    const state = createSyntheticTestHousehold();
    state.currentHoldings[0].currentValue = 12750;
    state.etfTargets[1].holdingId = state.currentHoldings[0].id;
    const wb = buildHouseholdWorkbook(state);
    expect(JSON.stringify(wb.Sheets)).not.toMatch(/lump sum/i);
    const restored = importHouseholdFromWorkbook(wb);
    expect(restored.currentHoldings[0].currentValue).toBe(12750);
    expect(restored.etfTargets[1].holdingId).toBe(restored.currentHoldings[0].id);
    const m = computeHouseholdMetrics(restored);
    expect(m.netWorth).toBe(computeHouseholdMetrics(state).netWorth);
    expect(m.projection[5].etfTotal).toBeCloseTo(computeHouseholdMetrics(state).projection[5].etfTotal);
  });
});

it('moves old manual deductions into the ledger once and exports the applied amount', () => {
  const state = createSyntheticTestHousehold();
  state.taxDeductions[0].financialYear = state.rates.financialYear;
  state.members[0].otherDeductions = 750;
  const imported = parseHouseholdJson(JSON.stringify(state));
  const reopened = parseHouseholdJson(JSON.stringify(imported));
  expect(reopened.taxDeductions).toHaveLength(2);
  expect(computeHouseholdMetrics(reopened).memberTax[0].workRelatedDeductions).toBe(1150);
  const workbook = buildHouseholdWorkbook(reopened);
  const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Tax, { header: 1 });
  expect(rows.find(row => row[0] === 'Deductions')).toEqual(['Deductions', 1150, 1000, 2150]);
  const restored = importHouseholdFromWorkbook(workbook);
  expect(computeHouseholdMetrics(restored).householdDeductions).toBe(2150);
});
