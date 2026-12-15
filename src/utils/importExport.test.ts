import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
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
      lumpSumAtStart: 20000,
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
