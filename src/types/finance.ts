export interface TaxBracket {
  id: string;
  threshold: number;
  rate: number; // decimal e.g. 0.30 for 30%
  source?: string;
}

export interface MlsTier {
  id: string;
  threshold: number;
  rate: number; // decimal e.g. 0.01 for 1.0%
}

export interface RatesConfig {
  financialYear: string; // e.g. "2026–27"
  fyStartDate: string; // ISO YYYY-MM-DD, e.g. "2026-07-01"
  fyEndDate: string; // ISO YYYY-MM-DD, e.g. "2027-06-30"
  currency: string; // e.g. "AUD"
  currencySymbol: string; // e.g. "$"
  taxBrackets: TaxBracket[];
  medicareLevyRate: number; // e.g. 0.02
  superGuaranteeRate: number; // e.g. 0.12
  concessionalSuperCap: number; // e.g. 32500
  superContributionsTaxRate: number; // e.g. 0.15
  depositGuaranteeLimitPerPerson: number; // e.g. 250000
  superUnusedCapBalanceLimit: number; // e.g. 500000
  standardWorkDeductionFloor: number; // e.g. 1000
  useStandardWorkDeductionFloor: boolean;
  mlsFamilyTiers: MlsTier[];
  mlsSingleTiers: MlsTier[];
  sources: {
    incomeTax?: string;
    medicareLevy?: string;
    superGuarantee?: string;
    concessionalCap?: string;
    superTax?: string;
    depositGuarantee?: string;
    unusedCapLimit?: string;
    mls?: string;
  };
}

export type ExtraSuperMode = 'auto_cap' | 'custom';

export interface HouseholdMember {
  id: string;
  name: string;
  color: string;
  salaryYearly: number;
  savingsInterestSharePct: number; // 0 to 100
  otherDeductions: number;
  extraSuperMode: ExtraSuperMode;
  customExtraSuper: number;
  hasPrivateHospitalCover: boolean;
  hospitalCoverPremiumYearly: number;
}

export type IncomeType = 'other';

export interface CustomIncomeItem {
  id: string;
  name: string;
  category: string;
  monthlyAmount: number;
  ownerId: string | 'joint'; // 'joint' splits by savingsInterestSharePct, or specific memberId
  taxable: boolean;
  notes?: string;
}

export interface SpendingItem {
  id: string;
  category: string;
  item: string;
  monthlyAmount: number;
  taxDeductible: boolean;
  notes?: string;
}

export interface TaxDeductionItem {
  id: string;
  date: string; // YYYY-MM-DD or ''
  financialYear: string;
  personId: string; // member id or '' for unallocated
  supplier: string;
  description: string;
  category: string;
  amount: number;
  deductiblePct: number; // 0 to 100
  receiptSource: string;
  notes?: string;
  linkedSpendingId?: string; // optional link to a Budget spending item
  isEstimate?: boolean;
}

export type AssetCategory = 'Cash' | 'Super' | 'Investments' | 'Property' | 'Vehicle' | 'Other';
export type LiabilityCategory = 'Credit Card' | 'Mortgage' | 'Car Loan' | 'HECS/HELP' | 'Personal Loan' | 'Other';

export interface AssetItem {
  id: string;
  name: string;
  category: AssetCategory;
  owner: string; // 'Joint' or member id
  value: number;
  notes?: string;
}

export interface LiabilityItem {
  id: string;
  name: string;
  category: LiabilityCategory;
  owner: string; // 'Joint' or member id
  value: number;
  interestRate?: number;
  notes?: string;
}

export interface BankCashAllocation {
  id: string;
  bankName: string;
  owner: string; // 'Joint' or member id
  amount: number;
  interestRate?: number;
  notes?: string;
}

export interface BalanceSheetSettings {
  savingsInterestRate: number; // decimal e.g. 0.05
  deductLumpSumFromInterest: boolean;
  emergencyFundMonths: number; // e.g. 6
}

export type HoldingType = 'Crypto' | 'AU share' | 'US share' | 'ETF' | 'Fixed Interest' | 'Other';

export interface CurrentHolding {
  id: string;
  name: string;
  symbol: string;
  type: HoldingType;
  costBasis: number;
  currentValue?: number; // optional individual current value
  notes?: string;
}

export interface EtfTarget {
  id: string;
  ticker: string;
  name: string;
  targetSharePct: number; // e.g. 28 for 28%
  managementFeePct: number; // e.g. 0.04 for 0.04%
  expectedReturnBeforeFeesPct: number; // e.g. 5.8 for 5.80%
  color?: string;
}

export interface PortfolioPlanSettings {
  amountInvestedPerYear: number;
  brokeragePerTrade: number;
  firstPurchaseDate: string; // YYYY-MM-DD
  purchasesPerYear: number; // e.g. 12
  lumpSumAtStart: number;
  projectionYears: number; // default 10
  useHoldingsSumForCurrentValue: boolean; // false = sync from Balance Sheet Investments category
}

export interface HouseholdState {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  rates: RatesConfig;
  members: HouseholdMember[];
  customIncomes: CustomIncomeItem[];
  spendingItems: SpendingItem[];
  spendingCategories: string[];
  taxDeductions: TaxDeductionItem[];
  deductionCategories: string[];
  assets: AssetItem[];
  liabilities: LiabilityItem[];
  bankAllocations: BankCashAllocation[];
  balanceSheetSettings: BalanceSheetSettings;
  currentHoldings: CurrentHolding[];
  etfTargets: EtfTarget[];
  portfolioPlan: PortfolioPlanSettings;
}

// --- Computed output types ---

export interface ComputedTaxBracket extends TaxBracket {
  baseTax: number;
}

export interface MemberTaxBreakdown {
  memberId: string;
  name: string;
  color: string;
  salary: number;
  savingsInterestShare: number; // decimal 0..1
  savingsInterest: number;
  otherTaxableIncome: number;
  grossIncome: number;
  itemisedNonUnionDeductions: number;
  itemisedUnionFees: number;
  appliedStandardFloor: boolean;
  workRelatedDeductions: number;
  otherDeductions: number;
  employerSuperGuarantee: number;
  maxExtraConcessionalSuper: number;
  extraSuperContributions: number;
  superBalance: number;
  eligibleForCarryForward: boolean;
  hasPrivateHospitalCover: boolean;
  hospitalCoverPremium: number;
  taxableIncome: number;
  marginalTaxRate: number;
  incomeTax: number;
  medicareLevy: number;
  incomeForSurchargeTest: number;
  surchargeRate: number;
  medicareLevySurcharge: number;
  totalPersonalTax: number;
  effectiveTaxRate: number;
  taxOnSuperContributions: number;
  netExtraSuperAfterTax: number;
  takeHomeIncome: number;
}

export interface SpendingCategorySummary {
  category: string;
  monthly: number;
  yearly: number;
  shareOfSpending: number; // 0..1
  itemCount: number;
}

export interface BankAllocationComputed extends BankCashAllocation {
  guaranteeLimit: number;
  guaranteed: number;
  notGuaranteed: number;
}

export interface BankAggregateComputed {
  bankName: string;
  totalAmount: number;
  totalGuaranteed: number;
  totalNotGuaranteed: number;
  accountCount: number;
  exceedsSingleBankLimit: boolean;
}

export interface ComputedHolding extends CurrentHolding {
  shareOfCostBasis: number; // 0..1
}

export interface ComputedEtfTarget extends EtfTarget {
  targetShareDecimal: number;
  amountPerPurchase: number;
  brokerage: number;
  investedAfterBrokerage: number;
  managementFeeDecimal: number;
  expectedReturnBeforeFeesDecimal: number;
  expectedReturnAfterFeesDecimal: number;
  growthRatePerPurchasePeriod: number;
  lumpSumSplit: number;
}

export interface ProjectionYearRow {
  year: number;
  yearEnding: string; // ISO date
  paidInDuringYear: number;
  etfValues: Record<string, number>; // keyed by etf id
  etfTotal: number;
  totalPaidIn: number;
  growth: number;
  etfShareOfAllInvestments: number; // 0..1
}

export interface OptimizationComparison {
  taxWithoutExtraSuper: number;
  netTaxSavedByExtraSuper: number; // personal tax saved minus 15% super tax
  mlsWithoutHospitalCover: number;
  netSavedByHospitalCover: number; // MLS avoided minus hospital premium
}

export interface ComputedHouseholdMetrics {
  taxBrackets: ComputedTaxBracket[];
  // Balance sheet
  totalCashInBank: number;
  totalSuper: number;
  totalInvestmentsAsset: number;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  debtToAssetRatio: number;
  bankAllocations: BankAllocationComputed[];
  bankAggregates: BankAggregateComputed[];
  totalBankAllocated: number;
  totalGuaranteedCash: number;
  totalNotGuaranteedCash: number;
  cashNotYetSplitByBank: number;

  // Budget & Cash flow
  totalSalariesYearly: number;
  savingsInterestYearly: number;
  savingsInterestMonthly: number;
  lumpSumForegoneDays: number;
  lumpSumForegoneInterest: number;
  customIncomesYearly: number;
  totalIncomeYearly: number;
  totalIncomeMonthly: number;
  totalSpendingMonthly: number;
  totalSpendingYearly: number;
  spendingPerFortnight: number;
  spendingPerWeek: number;
  spendingByCategory: SpendingCategorySummary[];
  emergencyFundTarget: number;
  afterTaxInterestRate: number;
  applicableMarginalRate: number;

  // Tax Deductions (active FY)
  deductionsByPerson: Record<string, { total: number; unionFees: number; nonUnion: number }>;
  totalClaimableDeductionsHousehold: number;
  unallocatedDeductions: number;

  // Tax & Super
  memberTax: MemberTaxBreakdown[];
  householdGrossIncome: number;
  householdTaxableIncome: number;
  householdIncomeTax: number;
  householdMedicareLevy: number;
  householdIncomeForSurchargeTest: number;
  householdSurchargeRate: number;
  householdMedicareLevySurcharge: number;
  householdTotalPersonalTax: number;
  householdExtraSuper: number;
  householdTaxOnSuper: number;
  householdNetExtraSuper: number;
  householdTakeHomeIncome: number;
  surplusPerYear: number;
  surplusPerMonth: number;
  cashSavingsRate: number; // surplus / takeHome
  totalWealthSavingsRate: number; // (surplus + netExtraSuper) / grossIncome
  optimization: OptimizationComparison;

  // Portfolio
  currentHoldingsValue: number;
  currentHoldingsCostBasis: number;
  currentHoldingsGainLoss: number;
  currentHoldingsGainLossPct: number;
  computedHoldings: ComputedHolding[];
  cashLeftAboveEmergencyFund: number;
  computedEtfs: ComputedEtfTarget[];
  etfTotalTargetSharePct: number;
  etfTotalAmountPerPurchase: number;
  etfTotalBrokeragePerPurchase: number;
  etfTotalInvestedAfterBrokerage: number;
  etfWeightedManagementFeeDecimal: number;
  etfWeightedReturnBeforeFeesDecimal: number;
  etfWeightedReturnAfterFeesDecimal: number;
  etfTotalLumpSum: number;
  projection: ProjectionYearRow[];
}
