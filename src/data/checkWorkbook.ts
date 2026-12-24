import {
  ASSET_CATEGORIES,
  type AssetItem,
  type BalanceSheetSettings,
  type BankCashAllocation,
  type CurrentHolding,
  type CustomIncomeItem,
  type EtfTarget,
  type HouseholdMember,
  type HouseholdState,
  type LiabilityItem,
  type MlsTier,
  type PortfolioPlanSettings,
  type RatesConfig,
  type SpendingItem,
  type TaxBracket,
  type TaxDeductionItem,
} from '../types/finance';

// Checks that workbooks are complete before they are saved (server/workbookStore.ts) or
// imported (utils/importExport.ts). Both use the same check, so an imported workbook can
// always be saved.
//
// It looks for damage, such as a missing list, text where a number belongs, or two items with
// the same id. It doesn't judge what people type. Blank names and dates, a rate over 100% and
// an owner who has since been removed all happen in normal use. Fields it doesn't know are
// left alone too, because older workbooks still carry settings that have been retired.

// Says what is wrong in a sentence, or returns null. `type` is never set. It makes TypeScript
// refuse a check that doesn't match the type of the field it is used for.
interface Check<T> {
  (value: unknown, owner: string, field: string): string | null;
  type?: (value: T) => T;
}

// Every field has to be listed, so a field added to the types can't be forgotten here.
type Fields<T> = { [K in keyof T]-?: Check<T[K]> };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function must<T>(what: string, ok: (value: unknown) => boolean): Check<T> {
  return (value, owner, field) => (ok(value) ? null : `${owner} needs ${what} for ${field}.`);
}

function optional<T>(check: Check<T>): Check<T | undefined> {
  return (value, owner, field) => (value === undefined ? null : check(value, owner, field));
}

function oneOf<T extends string>(...allowed: readonly T[]): Check<T> {
  return must(`one of ${allowed.join(', ')}`, (value) => (allowed as readonly unknown[]).includes(value));
}

function group<T>(fields: Fields<T>): Check<T> {
  return (value, owner, field) =>
    isObject(value) ? fieldsProblem(value, fields, owner, `${field}.`) : `${owner} needs a group of values for ${field}.`;
}

function list<T>(fields: Fields<T>): Check<T[]> {
  return (value, owner, field) =>
    Array.isArray(value) ? itemsProblem(value, fields, 'Item', ` in ${field} of ${owner}`) : `${owner} needs a list for ${field}.`;
}

function fieldsProblem<T>(item: Record<string, unknown>, fields: Fields<T>, owner: string, prefix = ''): string | null {
  for (const key in fields) {
    const problem = fields[key](item[key], owner, prefix + key);
    if (problem) return problem;
  }
  return null;
}

function itemsProblem<T>(items: unknown[], fields: Fields<T>, kind: string, where: string): string | null {
  const ids = new Set<unknown>();
  for (const [i, item] of items.entries()) {
    const owner = `${nameOf(item) ?? `${kind} ${i + 1}`}${where}`;
    if (!isObject(item)) return `${owner} is empty or damaged.`;
    const problem = fieldsProblem(item, fields, owner);
    if (problem) return problem;
    if (!('id' in fields)) continue;
    // Items are edited and removed by id, so a shared one would change both.
    if (ids.has(item.id)) return `${owner} has the same id as another one.`;
    ids.add(item.id);
  }
  return null;
}

// What someone would call an item, so they can find the one that needs fixing.
function nameOf(item: unknown): string | null {
  if (!isObject(item)) return null;
  const { name, item: spending, bankName, description, supplier, financialYear } = item;
  const found = [name, spending, bankName, description, supplier, financialYear]
    .find((text) => typeof text === 'string' && text.trim() !== '');
  return found === undefined ? null : `"${found as string}"`;
}

const text = must<string>('text', (value) => typeof value === 'string');
const number = must<number>('a number', Number.isFinite);
const flag = must<boolean>('true or false', (value) => typeof value === 'boolean');
const names = must<string[]>('a list of names',
  (value) => Array.isArray(value) && value.every((name) => typeof name === 'string'));
// Blank until a date is chosen. A year can have extra digits while someone is typing it.
const date = must<string>('a date such as 2026-07-01',
  (value) => typeof value === 'string' && /^(\d{4,6}-\d\d-\d\d)?$/.test(value));
// Ids are also used to look values up, where a word such as "constructor" means something else.
const id = must<string>('a usable value',
  (value) => typeof value === 'string' && value.trim() !== '' && !(value in {}));
const note = optional(text);

const tier: Fields<MlsTier> = { id, threshold: number, rate: number };

const rates: Fields<RatesConfig> = {
  financialYear: text,
  fyStartDate: date,
  fyEndDate: date,
  currency: text,
  currencySymbol: text,
  taxBrackets: list<TaxBracket>({ ...tier, source: note }),
  medicareLevyRate: number,
  superGuaranteeRate: number,
  concessionalSuperCap: number,
  superContributionsTaxRate: number,
  superUnusedCapBalanceLimit: number,
  mlsFamilyTiers: list(tier),
  mlsSingleTiers: list(tier),
  sources: group<RatesConfig['sources']>({
    incomeTax: note,
    medicareLevy: note,
    superGuarantee: note,
    concessionalCap: note,
    superTax: note,
    unusedCapLimit: note,
    mls: note,
  }),
};

const workbook: Fields<HouseholdState> = {
  id,
  name: text,
  createdAt: text,
  updatedAt: text,
  rates: group(rates),
  savedRates: optional(list(rates)),
  members: list<HouseholdMember>({
    id,
    name: text,
    color: text,
    salaryYearly: number,
    savingsInterestSharePct: number,
    otherDeductions: optional(number),
    extraSuperMode: oneOf('auto_cap', 'custom'),
    customExtraSuper: number,
    hasPrivateHospitalCover: flag,
    hospitalCoverPremiumYearly: number,
  }),
  customIncomes: list<CustomIncomeItem>({
    id,
    name: text,
    category: text,
    monthlyAmount: number,
    ownerId: text,
    taxable: flag,
    notes: note,
  }),
  spendingItems: list<SpendingItem>({
    id,
    category: text,
    item: text,
    monthlyAmount: number,
    taxDeductible: flag,
    notes: note,
  }),
  spendingCategories: names,
  taxDeductions: list<TaxDeductionItem>({
    id,
    date,
    financialYear: text,
    personId: text,
    supplier: text,
    description: text,
    category: text,
    amount: number,
    deductiblePct: number,
    receiptSource: text,
    notes: note,
    linkedSpendingId: note,
    isEstimate: optional(flag),
  }),
  deductionCategories: names,
  assets: list<AssetItem>({
    id,
    name: text,
    category: oneOf(...ASSET_CATEGORIES),
    owner: text,
    value: number,
    notes: note,
  }),
  liabilities: list<LiabilityItem>({
    id,
    name: text,
    category: oneOf('Credit Card', 'Mortgage', 'Car Loan', 'HECS/HELP', 'Personal Loan', 'Other'),
    owner: text,
    value: number,
    interestRate: optional(number),
    notes: note,
  }),
  bankAllocations: list<BankCashAllocation>({
    id,
    bankName: text,
    owner: text,
    amount: number,
    interestRate: optional(number),
    notes: note,
  }),
  balanceSheetSettings: group<BalanceSheetSettings>({
    savingsInterestRate: number,
    emergencyFundMonths: number,
  }),
  currentHoldings: list<CurrentHolding>({
    id,
    name: text,
    symbol: text,
    type: oneOf('Crypto', 'AU share', 'US share', 'ETF', 'Fixed Interest', 'Other'),
    costBasis: number,
    currentValue: optional(number),
    notes: note,
  }),
  etfTargets: list<EtfTarget>({
    id,
    holdingId: note,
    ticker: text,
    name: text,
    targetSharePct: number,
    managementFeePct: number,
    expectedReturnBeforeFeesPct: number,
    color: note,
  }),
  portfolioPlan: group<PortfolioPlanSettings>({
    amountInvestedPerYear: number,
    brokeragePerTrade: number,
    firstPurchaseDate: date,
    purchasesPerYear: number,
    projectionYears: number,
  }),
};

/** Says what stops a list of workbooks from being saved, or returns null if they're all complete. */
export function workbooksProblem(workbooks: unknown): string | null {
  if (!Array.isArray(workbooks)) return 'The workbooks need to be in a list.';
  return itemsProblem(workbooks, workbook, 'Workbook', '');
}
