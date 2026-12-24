import { ASSET_CATEGORIES, type AssetCategory, type HouseholdState, type RatesConfig } from '../types/finance';

export function taxPeriod(date = new Date()) {
  const year = date.getFullYear() - Number(date.getMonth() < 6);
  return {
    financialYear: `${year}–${String(year + 1).slice(-2)}`,
    fyStartDate: `${year}-07-01`,
    fyEndDate: `${year + 1}-06-30`,
  };
}

export function periodFields({ financialYear, fyStartDate, fyEndDate, currency, currencySymbol }: RatesConfig) {
  return { financialYear, fyStartDate, fyEndDate, currency, currencySymbol };
}

export function yearOptions(state: HouseholdState) {
  const labels = new Set([
    state.rates.financialYear,
    ...(state.savedRates ?? []).map(r => r.financialYear),
    ...state.taxDeductions.map(d => d.financialYear),
  ]);
  for (const start of [taxPeriod().fyStartDate, state.rates.fyStartDate]) {
    const year = Number(start.slice(0, 4));
    if (!year) continue;
    for (let i = -5; i <= 2; i++) labels.add(taxPeriod(new Date(year + i, 6, 1)).financialYear);
  }
  return [...labels].filter(Boolean).sort().reverse();
}

export function selectTaxYear(state: HouseholdState, financialYear: string): HouseholdState {
  const { rates, savedRates = [] } = state;
  if (financialYear === rates.financialYear) return state;
  const saved = savedRates.find(r => r.financialYear === financialYear);
  const year = Number(financialYear.slice(0, 4));
  if (!saved && !year) return state;
  const next = saved ?? { ...rates, ...taxPeriod(new Date(year, 6, 1)), financialYear };
  // Keep the estimate at its last budget value when leaving a tax year.
  const spending = new Map(state.spendingItems.map(item => [item.id, item.monthlyAmount]));
  const taxDeductions = state.taxDeductions.map(d => {
    if (d.financialYear !== rates.financialYear || !d.isEstimate || !d.linkedSpendingId) return d;
    const monthly = spending.get(d.linkedSpendingId);
    return { ...d, amount: monthly === undefined ? d.amount : monthly * 12, linkedSpendingId: undefined };
  });
  return {
    ...state,
    taxDeductions,
    savedRates: [...savedRates.filter(r => r.financialYear !== financialYear), rates],
    rates: { ...next, currency: rates.currency, currencySymbol: rates.currencySymbol },
  };
}

// Excel files can hold any text as an asset's category.
export function assetCategory(text: unknown): AssetCategory {
  const wanted = String(text).trim().toLowerCase();
  return ASSET_CATEGORIES.find(category => category.toLowerCase() === wanted) ?? 'Other';
}

// Older backups and local workbooks may include retired settings.
export function cleanWorkbook(state: HouseholdState): HouseholdState {
  const clean = (rates: RatesConfig) => {
    const copy = { ...rates, sources: { ...rates.sources } };
    Reflect.deleteProperty(copy, 'standardWorkDeductionFloor');
    Reflect.deleteProperty(copy, 'useStandardWorkDeductionFloor');
    Reflect.deleteProperty(copy, 'depositGuaranteeLimitPerPerson');
    Reflect.deleteProperty(copy.sources, 'depositGuarantee');
    return copy;
  };
  // Move legacy manual amounts once, so the ledger is the only source of deductions.
  const taxDeductions = [...state.taxDeductions];
  const members = state.members.map(({ otherDeductions, ...member }) => {
    if (otherDeductions && otherDeductions > 0) {
      taxDeductions.push({
        id: `legacy_ded_${member.id}`, financialYear: state.rates.financialYear,
        personId: member.id, amount: otherDeductions, deductiblePct: 100,
        description: 'Other deductions', category: 'Other', date: '', supplier: '',
        receiptSource: 'Imported from Tax & Super', isEstimate: true,
      });
    }
    return member;
  });
  const portfolioPlan = { ...state.portfolioPlan };
  const balanceSheetSettings = { ...state.balanceSheetSettings };
  Reflect.deleteProperty(portfolioPlan, 'lumpSumAtStart');
  Reflect.deleteProperty(portfolioPlan, 'useHoldingsSumForCurrentValue');
  Reflect.deleteProperty(balanceSheetSettings, 'deductLumpSumFromInterest');
  return {
    ...state,
    members,
    taxDeductions,
    // Excel imports used to keep whatever text they found.
    assets: state.assets.map(asset => ({ ...asset, category: assetCategory(asset.category) })),
    portfolioPlan,
    balanceSheetSettings,
    etfTargets: linkHoldings(state),
    rates: clean(state.rates),
    savedRates: Array.isArray(state.savedRates) ? state.savedRates.map(clean) : [],
  };
}

// Link older records only when the symbol or name identifies exactly one holding.
function linkHoldings({ currentHoldings, etfTargets }: HouseholdState) {
  const used = new Set(etfTargets.map(t => t.holdingId).filter(Boolean));
  return etfTargets.map(t => {
    if (t.holdingId !== undefined) return t;
    const matches = currentHoldings.filter(h =>
      t.ticker && h.symbol
        ? t.ticker.trim().toUpperCase() === h.symbol.trim().toUpperCase()
        : t.name.trim().toLowerCase() === h.name.trim().toLowerCase()
    );
    if (matches.length !== 1 || used.has(matches[0].id)) return { ...t, holdingId: '' };
    used.add(matches[0].id);
    return { ...t, holdingId: matches[0].id };
  });
}
