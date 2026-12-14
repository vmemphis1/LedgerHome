import { describe, expect, it } from 'vitest';
import {
  addMonthsMinusOneDay,
  calculateIncomeTax,
  computeHouseholdMetrics,
  computeLumpSumForegoneDays,
  computeTaxBrackets,
  futureValueAnnuity,
} from './calculations';
import { createBlankHousehold, createDefaultRates2026_27 } from '../data/presets';
import type { HouseholdState } from '../types/finance';

describe('Financial Calculation Engine', () => {
  it('computes progressive Australian 2026-27 tax brackets accurately', () => {
    const rates = createDefaultRates2026_27();
    const brackets = computeTaxBrackets(rates.taxBrackets);

    expect(brackets.map((b) => Math.round(b.baseTax))).toEqual([0, 0, 4020, 31020, 51370]);

    expect(Math.round(calculateIncomeTax(18200, brackets).tax)).toBe(0);
    expect(Math.round(calculateIncomeTax(45000, brackets).tax)).toBe(4020);
    expect(Math.round(calculateIncomeTax(100000, brackets).tax)).toBe(20520);
    expect(Math.round(calculateIncomeTax(150000, brackets).tax)).toBe(36570);
    expect(Math.round(calculateIncomeTax(200000, brackets).tax)).toBe(55870);
  });

  it('computes lump sum foregone interest days inclusive within financial year', () => {
    // 10 Jan 2027 to 30 Jun 2027 inclusive = 172 days
    expect(computeLumpSumForegoneDays('2027-01-10', '2026-07-01', '2027-06-30')).toBe(172);
    // Purchase after FY end = 0 days
    expect(computeLumpSumForegoneDays('2027-07-15', '2026-07-01', '2027-06-30')).toBe(0);
    // Purchase before FY start clamps to 365 days
    expect(computeLumpSumForegoneDays('2026-01-01', '2026-07-01', '2027-06-30')).toBe(365);
  });

  it('computes EDATE minus 1 day accurately across leap and non-leap years', () => {
    expect(addMonthsMinusOneDay('2027-01-10', 12)).toBe('2028-01-09');
    expect(addMonthsMinusOneDay('2027-01-10', 120)).toBe('2037-01-09');
  });

  it('matches ordinary annuity FV and multi-year compound ETF projection formula', () => {
    const netReturn = 0.06;
    const periodRate = Math.pow(1 + netReturn, 1 / 12) - 1;
    const yr1 = 100000 * (1 + netReturn) + futureValueAnnuity(periodRate, 12, 1000);
    const expectedAnnuity = 1000 * ((Math.pow(1 + periodRate, 12) - 1) / periodRate);
    expect(Math.round(yr1)).toBe(Math.round(100000 * 1.06 + expectedAnnuity));
  });

  it('verifies full end-to-end two-person household calculations', () => {
    const fixture: HouseholdState = {
      ...createBlankHousehold('Test Household'),
      members: [
        {
          id: 'p1',
          name: 'Person A',
          color: '#0F766E',
          salaryYearly: 80000,
          savingsInterestSharePct: 50,
          otherDeductions: 0,
          extraSuperMode: 'auto_cap',
          customExtraSuper: 0,
          hasPrivateHospitalCover: true,
          hospitalCoverPremiumYearly: 0,
        },
        {
          id: 'p2',
          name: 'Person B',
          color: '#4F46E5',
          salaryYearly: 100000,
          savingsInterestSharePct: 50,
          otherDeductions: 0,
          extraSuperMode: 'auto_cap',
          customExtraSuper: 0,
          hasPrivateHospitalCover: true,
          hospitalCoverPremiumYearly: 1200,
        },
      ],
      spendingItems: [
        { id: 's1', category: 'Housing', item: 'Rent', monthlyAmount: 2000, taxDeductible: false },
        { id: 's2', category: 'Groceries and personal', item: 'Food', monthlyAmount: 1000, taxDeductible: false },
        { id: 's3', category: 'Work registrations', item: 'Union', monthlyAmount: 50, taxDeductible: true },
        { id: 's4', category: 'Subscriptions', item: 'Work software', monthlyAmount: 100, taxDeductible: true },
      ],
      taxDeductions: [
        {
          id: 'd1',
          date: '',
          financialYear: '2026–27',
          personId: 'p1',
          supplier: 'Union',
          description: 'Union fee',
          category: 'Union fees',
          amount: 600,
          deductiblePct: 100,
          receiptSource: 'Budget',
          linkedSpendingId: 's3',
          isEstimate: true,
        },
        {
          id: 'd2',
          date: '',
          financialYear: '2026–27',
          personId: 'p1',
          supplier: 'Board',
          description: 'Registration',
          category: 'Professional Registrations',
          amount: 300,
          deductiblePct: 100,
          receiptSource: 'Receipt',
          isEstimate: false,
        },
        {
          id: 'd3',
          date: '',
          financialYear: '2026–27',
          personId: 'p2',
          supplier: 'Software',
          description: 'Work software',
          category: 'Work Software & AI',
          amount: 1200,
          deductiblePct: 100,
          receiptSource: 'Budget',
          linkedSpendingId: 's4',
          isEstimate: true,
        },
      ],
      assets: [
        { id: 'a1', name: 'Cash', category: 'Cash', owner: 'Joint', value: 200000 },
        { id: 'a2', name: 'Super A', category: 'Super', owner: 'p1', value: 40000 },
        { id: 'a3', name: 'Super B', category: 'Super', owner: 'p2', value: 60000 },
        { id: 'a4', name: 'Investments', category: 'Investments', owner: 'Joint', value: 25000 },
      ],
      liabilities: [{ id: 'l1', name: 'Credit Card', category: 'Credit Card', owner: 'Joint', value: 5000 }],
      balanceSheetSettings: {
        savingsInterestRate: 0.05,
        deductLumpSumFromInterest: true,
        emergencyFundMonths: 6,
      },
      etfTargets: [
        { id: 'e1', ticker: 'ETF1', name: 'Equity ETF', targetSharePct: 50, managementFeePct: 0.1, expectedReturnBeforeFeesPct: 6.1 },
        { id: 'e2', ticker: 'ETF2', name: 'Bond ETF', targetSharePct: 50, managementFeePct: 0.1, expectedReturnBeforeFeesPct: 4.1 },
      ],
      portfolioPlan: {
        amountInvestedPerYear: 12000,
        brokeragePerTrade: 0,
        firstPurchaseDate: '2027-01-01',
        purchasesPerYear: 12,
        lumpSumAtStart: 50000,
        projectionYears: 10,
        useHoldingsSumForCurrentValue: false,
      },
    };

    const m = computeHouseholdMetrics(fixture);

    expect(m.lumpSumForegoneDays).toBe(181);
    expect(Math.round(m.savingsInterestYearly)).toBe(8760);
    expect(Math.round(m.totalIncomeYearly)).toBe(188760);
    expect(Math.round(m.totalSpendingYearly)).toBe(37800);
    expect(Math.round(m.spendingPerFortnight)).toBe(1454);

    expect(Math.round(m.memberTax[0].workRelatedDeductions)).toBe(1600);
    expect(Math.round(m.memberTax[1].workRelatedDeductions)).toBe(1200);
    expect(Math.round(m.memberTax[0].extraSuperContributions)).toBe(22900);
    expect(Math.round(m.memberTax[1].extraSuperContributions)).toBe(20500);
    expect(Math.round(m.memberTax[0].taxableIncome)).toBe(59880);
    expect(Math.round(m.memberTax[1].taxableIncome)).toBe(82680);
    expect(Math.round(m.householdTotalPersonalTax)).toBe(26659);
    expect(Math.round(m.householdTaxOnSuper)).toBe(6510);
    expect(Math.round(m.householdNetExtraSuper)).toBe(36890);
    expect(Math.round(m.householdTakeHomeIncome)).toBe(118701);
    expect(Math.round(m.surplusPerYear)).toBe(80901);

    expect(Math.round(m.netWorth)).toBe(320000);
    expect(Math.round(m.emergencyFundTarget)).toBe(18900);
    expect(Math.round(m.cashLeftAboveEmergencyFund)).toBe(131100);
    expect(m.afterTaxInterestRate).toBeCloseTo(0.034, 4);

    expect(m.projection).toHaveLength(11);
    expect(m.projection[10].totalPaidIn).toBe(170000);
    expect(m.projection[10].etfTotal).toBeGreaterThan(170000);
    expect(m.projection[10].growth).toBeGreaterThan(0);
  });

  it('handles a completely blank start-from-scratch household without NaN or errors', () => {
    const blank = createBlankHousehold();
    const m = computeHouseholdMetrics(blank);

    expect(m.netWorth).toBe(0);
    expect(m.totalIncomeYearly).toBe(0);
    expect(m.totalSpendingYearly).toBe(0);
    expect(m.surplusPerYear).toBe(0);
    expect(m.householdTotalPersonalTax).toBe(0);
    expect(m.emergencyFundTarget).toBe(0);
    expect(m.projection[10].etfTotal).toBe(0);
    expect(Number.isFinite(m.cashSavingsRate)).toBe(true);
    expect(Number.isFinite(m.debtToAssetRatio)).toBe(true);
  });

  it('applies single-person Medicare Levy Surcharge tier when 1 member has no hospital cover', () => {
    const solo = createBlankHousehold('Solo', [{ name: 'Sam', salaryYearly: 130000 }]);
    const m = computeHouseholdMetrics(solo);

    // Taxable = 130000 - 1000 = 129000 -> exceeds 123000 single tier (1.25%)
    expect(m.householdSurchargeRate).toBe(0.0125);
    expect(Math.round(m.householdMedicareLevySurcharge)).toBe(Math.round(129000 * 0.0125));
  });
});
