import { describe, expect, it } from 'vitest';
import { computeHouseholdMetrics } from '../engine/calculations';
import { parseHouseholdJson } from '../utils/importExport';
import { selectTaxYear, taxPeriod } from './periods';
import { createBlankHousehold, createDefaultRates2026_27 } from './presets';

describe('Ongoing workbook', () => {
  it('uses the local July boundary for the tax year', () => {
    expect(taxPeriod(new Date(2027, 5, 30)).financialYear).toBe('2026–27');
    expect(taxPeriod(new Date(2027, 6, 1))).toEqual({
      financialYear: '2027–28', fyStartDate: '2027-07-01', fyEndDate: '2028-06-30',
    });
  });

  it('preserves yearly rates and estimates alongside a single live budget and plan', () => {
    const original = createBlankHousehold('Home', [{ name: 'Alex' }]);
    original.rates = createDefaultRates2026_27();
    original.spendingItems.push({
      id: 's', category: 'Work', item: 'Tools', monthlyAmount: 90, taxDeductible: true,
    });
    original.taxDeductions.push({
      id: 'd', date: '', financialYear: '2026–27', personId: original.members[0].id,
      supplier: '', description: 'Tools', category: 'Work', amount: 100, deductiblePct: 50,
      receiptSource: '', isEstimate: true, linkedSpendingId: 's',
    });
    const next = selectTaxYear(original, '2027–28');
    expect(next.id).toBe(original.id);
    expect(computeHouseholdMetrics(next).totalClaimableDeductionsHousehold).toBe(0);
    next.rates.medicareLevyRate = 0.03;
    next.rates.currencySymbol = 'A$';
    next.spendingItems[0].monthlyAmount = 125;
    next.portfolioPlan.amountInvestedPerYear = 6000;
    const restored = parseHouseholdJson(JSON.stringify(next));
    const previous = selectTaxYear(restored, '2026–27');
    expect(previous.rates.medicareLevyRate).toBe(0.02);
    expect(previous.rates.currencySymbol).toBe('A$');
    expect(previous.portfolioPlan.amountInvestedPerYear).toBe(6000);
    expect(computeHouseholdMetrics(previous).totalSpendingMonthly).toBe(125);
    expect(computeHouseholdMetrics(previous).totalClaimableDeductionsHousehold).toBe(540);
    expect(selectTaxYear(previous, '2027–28').rates.medicareLevyRate).toBe(0.03);
  });

  it('discards obsolete settings from older backups while keeping bank accounts', () => {
    const data = parseHouseholdJson(JSON.stringify({
      rates: { depositGuaranteeLimitPerPerson: 100, sources: { depositGuarantee: 'legacy' } },
      bankAllocations: [{ id: 'b', bankName: 'Savings', amount: 300000, owner: 'Joint' }],
    }));
    expect(JSON.stringify(data)).not.toContain('depositGuarantee');
    expect(computeHouseholdMetrics(data).totalBankAllocated).toBe(300000);
  });
});
