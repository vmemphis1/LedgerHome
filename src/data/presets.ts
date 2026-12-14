import type { HouseholdState, RatesConfig } from '../types/finance';

export const MEMBER_PALETTE = [
  '#0F766E', // deep teal
  '#4F46E5', // indigo
  '#D97706', // amber
  '#E11D48', // rose
  '#7C3AED', // violet
  '#0284C7', // sky
];

export const CHART_PALETTE = [
  '#0F766E',
  '#4F46E5',
  '#D97706',
  '#0284C7',
  '#7C3AED',
  '#E11D48',
  '#059669',
  '#EA580C',
  '#6366F1',
  '#0D9488',
];

export const DEFAULT_SPENDING_CATEGORIES = [
  'Housing',
  'Groceries and personal',
  'Transport',
  'Utilities',
  'Phone and internet',
  'Health',
  'Work registrations',
  'Subscriptions',
];

export const DEFAULT_DEDUCTION_CATEGORIES = [
  'Professional Registrations',
  'Union fees',
  'Work Software & AI',
  'Home Office',
  'Tools & Equipment',
  'Self-Education',
  'Work Travel & Uniform',
  'Donations',
  'Other',
];

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function createDefaultRates2026_27(): RatesConfig {
  return {
    financialYear: '2026–27',
    fyStartDate: '2026-07-01',
    fyEndDate: '2027-06-30',
    currency: 'AUD',
    currencySymbol: '$',
    taxBrackets: [
      { id: 'tb_1', threshold: 0, rate: 0, source: 'Moneysmart, Income tax rates 2026–27' },
      { id: 'tb_2', threshold: 18200, rate: 0.15 },
      { id: 'tb_3', threshold: 45000, rate: 0.30 },
      { id: 'tb_4', threshold: 135000, rate: 0.37 },
      { id: 'tb_5', threshold: 190000, rate: 0.45 },
    ],
    medicareLevyRate: 0.02,
    superGuaranteeRate: 0.12,
    concessionalSuperCap: 32500,
    superContributionsTaxRate: 0.15,
    depositGuaranteeLimitPerPerson: 250000,
    superUnusedCapBalanceLimit: 500000,
    standardWorkDeductionFloor: 1000,
    useStandardWorkDeductionFloor: true,
    mlsFamilyTiers: [
      { id: 'mls_f_1', threshold: 0, rate: 0 },
      { id: 'mls_f_2', threshold: 210000, rate: 0.01 },
      { id: 'mls_f_3', threshold: 246000, rate: 0.0125 },
      { id: 'mls_f_4', threshold: 328000, rate: 0.015 },
    ],
    mlsSingleTiers: [
      { id: 'mls_s_1', threshold: 0, rate: 0 },
      { id: 'mls_s_2', threshold: 105000, rate: 0.01 },
      { id: 'mls_s_3', threshold: 123000, rate: 0.0125 },
      { id: 'mls_s_4', threshold: 164000, rate: 0.015 },
    ],
    sources: {
      incomeTax: 'https://moneysmart.gov.au/work-and-tax/income-tax',
      medicareLevy: 'https://moneysmart.gov.au/work-and-tax/income-tax',
      superGuarantee: 'https://www.ato.gov.au/rates/key-superannuation-rates-and-thresholds/?page=7',
      concessionalCap: 'https://www.ato.gov.au/rates/key-superannuation-rates-and-thresholds/?page=2',
      superTax: 'ATO standard rate on concessional contributions (15%).',
      depositGuarantee: 'https://www.apra.gov.au/financial-claims-scheme-fcs',
      unusedCapLimit: 'ATO carry-forward concessional contributions threshold.',
      mls: 'https://www.ato.gov.au/individuals-and-families/medicare-and-private-health-insurance/medicare-levy-surcharge/medicare-levy-surcharge-income-thresholds-and-rates',
    },
  };
}

/**
 * Creates a completely clean, blank household state for starting from scratch.
 */
export function createBlankHousehold(
  name = 'My Household 2026–27',
  initialMembers?: Array<{ name: string; salaryYearly?: number }>
): HouseholdState {
  const now = new Date().toISOString();
  const membersInput = initialMembers && initialMembers.length > 0 ? initialMembers : [];
  const equalShare = membersInput.length > 0 ? Number((100 / membersInput.length).toFixed(2)) : 100;

  return {
    id: uid('hh'),
    name,
    createdAt: now,
    updatedAt: now,
    rates: createDefaultRates2026_27(),
    members: membersInput.map((m, idx) => ({
      id: uid('mem'),
      name: m.name.trim() || `Person ${idx + 1}`,
      color: MEMBER_PALETTE[idx % MEMBER_PALETTE.length],
      salaryYearly: m.salaryYearly ?? 0,
      savingsInterestSharePct: equalShare,
      otherDeductions: 0,
      extraSuperMode: 'custom',
      customExtraSuper: 0,
      hasPrivateHospitalCover: false,
      hospitalCoverPremiumYearly: 0,
    })),
    customIncomes: [],
    spendingItems: [],
    spendingCategories: [...DEFAULT_SPENDING_CATEGORIES],
    taxDeductions: [],
    deductionCategories: [...DEFAULT_DEDUCTION_CATEGORIES],
    assets: [],
    liabilities: [],
    bankAllocations: [],
    balanceSheetSettings: {
      savingsInterestRate: 0.05,
      deductLumpSumFromInterest: true,
      emergencyFundMonths: 6,
    },
    currentHoldings: [],
    etfTargets: [],
    portfolioPlan: {
      amountInvestedPerYear: 0,
      brokeragePerTrade: 0,
      firstPurchaseDate: '2027-01-10',
      purchasesPerYear: 12,
      lumpSumAtStart: 0,
      projectionYears: 10,
      useHoldingsSumForCurrentValue: false,
    },
  };
}

