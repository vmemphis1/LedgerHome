import { z } from 'zod';
import { validInputs, type Assumptions } from '../engine/scenarios';
import type { HouseholdState } from '../types/finance';

// Validate known fields without rewriting the payload. Legacy workbooks can carry
// retired settings and manual deductions which cleanWorkbook migrates on load.
const text = z.string();
const id = text.trim().min(1).refine(key => !Object.hasOwn(Object.prototype, key));
const number = z.number();
const pct = number.min(0).max(100);
const notes = text.optional();
const flag = z.boolean();
function records<T extends z.ZodRawShape>(shape: T) {
  return z.array(z.object({ ...shape, id })).refine(rows =>
    new Set(rows.map(row => (row as { id: string }).id)).size === rows.length);
}

const tiers = records({ threshold: number, rate: number, source: notes });
const rates = z.object({
  financialYear: text, fyStartDate: text, fyEndDate: text, currency: text, currencySymbol: text,
  taxBrackets: tiers, medicareLevyRate: number, superGuaranteeRate: number, concessionalSuperCap: number,
  superContributionsTaxRate: number, superUnusedCapBalanceLimit: number,
  mlsFamilyTiers: tiers, mlsSingleTiers: tiers, sources: z.record(text, text),
});
const plan = z.object({
  amountInvestedPerYear: number, brokeragePerTrade: number, firstPurchaseDate: text,
  purchasesPerYear: number.positive().int(), projectionYears: number.positive().int(),
});
const balance = z.object({ savingsInterestRate: number, emergencyFundMonths: number });
const position = { name: text, owner: text, value: number, notes };
const workbook = z.object({
  id, name: text, createdAt: text, updatedAt: text, rates, savedRates: z.array(rates).optional(),
  members: records({
    name: text, color: text, salaryYearly: number, savingsInterestSharePct: pct,
    otherDeductions: number.optional(), extraSuperMode: z.enum(['auto_cap', 'custom']),
    customExtraSuper: number, hasPrivateHospitalCover: flag, hospitalCoverPremiumYearly: number,
  }),
  customIncomes: records({ name: text, category: text, monthlyAmount: number, ownerId: text, taxable: flag, notes }),
  spendingItems: records({ category: text, item: text, monthlyAmount: number, taxDeductible: flag, notes }),
  spendingCategories: z.array(text), deductionCategories: z.array(text),
  taxDeductions: records({
    date: text, financialYear: text, personId: text, supplier: text, description: text, category: text,
    amount: number, deductiblePct: pct, receiptSource: text, notes, linkedSpendingId: notes, isEstimate: flag.optional(),
  }),
  assets: records({ ...position, category: z.enum(['Cash', 'Super', 'Investments', 'Property', 'Vehicle', 'Other']) }),
  liabilities: records({
    ...position, category: z.enum(['Credit Card', 'Mortgage', 'Car Loan', 'HECS/HELP', 'Personal Loan', 'Other']),
    interestRate: number.optional(),
  }),
  bankAllocations: records({ bankName: text, owner: text, amount: number, interestRate: number.optional(), notes }),
  balanceSheetSettings: balance,
  currentHoldings: records({
    name: text, symbol: text, type: z.enum(['Crypto', 'AU share', 'US share', 'ETF', 'Fixed Interest', 'Other']),
    costBasis: number, currentValue: number.optional(), notes,
  }),
  etfTargets: records({
    holdingId: notes, ticker: text, name: text, targetSharePct: number, managementFeePct: number,
    expectedReturnBeforeFeesPct: number, color: notes,
  }),
  portfolioPlan: plan,
  scenarios: records({
    name: text.trim().min(1).max(60), source: text, symbol: text, inputs: z.custom<Assumptions>(validInputs),
  }).optional(),
}) satisfies z.ZodType<HouseholdState>;

// Single-workbook JSON imports have always allowed missing top-level collections
// and partial settings. Reject wrong types before filling in missing defaults.
const backup = workbook.partial().extend({
  rates: rates.partial().optional(), balanceSheetSettings: balance.partial().optional(),
  portfolioPlan: plan.partial().optional(), workspaces: z.never().optional(),
});
export function isBackup(value: unknown): value is Partial<HouseholdState> {
  const parsed = backup.safeParse(value);
  return parsed.success && Object.keys(parsed.data).length > 0;
}

export function isWorkspaceList(value: unknown): value is HouseholdState[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<string>();
  return value.every(item => {
    const result = workbook.safeParse(item);
    if (!result.success || seen.has(result.data.id)) return false;
    seen.add(result.data.id);
    return true;
  });
}
