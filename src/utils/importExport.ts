import { workbooksProblem } from '../data/checkWorkbook';
import { assetCategory, cleanWorkbook } from '../data/periods';
import * as XLSX from 'xlsx';
import type {
  AssetCategory,
  AssetItem,
  BankCashAllocation,
  CurrentHolding,
  EtfTarget,
  HoldingType,
  HouseholdMember,
  HouseholdState,
  LiabilityItem,
  SpendingItem,
  TaxDeductionItem,
} from '../types/finance';
import {
  CHART_PALETTE,
  createBlankHousehold,
  createDefaultRates2026_27,
  DEFAULT_DEDUCTION_CATEGORIES,
  DEFAULT_SPENDING_CATEGORIES,
  MEMBER_PALETTE,
  uid,
} from '../data/presets';
import { computeHouseholdMetrics } from '../engine/calculations';

function parseNum(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || trimmed === '-' || trimmed === '—') return 0;
    const isPercent = trimmed.endsWith('%');
    const cleaned = trimmed.replace(/[$,%\s,]/g, '');
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return 0;
    return isPercent ? parsed / 100 : parsed;
  }
  return 0;
}

function parseExcelDate(val: unknown): string {
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    // Excel serial date (days since 1899-12-30)
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(val) * 86_400_000;
    const d = new Date(utcMs);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
    }
  }
  return '';
}

function strCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

// The server refuses to save anything while one workbook is damaged, so a damaged file is
// refused here instead, with the reason.
function checkImport(state: HouseholdState): HouseholdState {
  let workbook = state;
  try {
    workbook = cleanWorkbook(state);
  } catch {
    // Too damaged to tidy up. The check says why.
  }
  const problem = workbooksProblem([workbook]);
  if (problem) throw new Error(`This file can't be imported. ${problem}`);
  return workbook;
}

/**
 * Exports a HouseholdState as a downloadable JSON file.
 */
export function exportHouseholdJson(state: HouseholdState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = state.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'household-finances';
  a.href = url;
  a.download = `${safeName}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Validates and imports a HouseholdState from JSON text.
 */
export function parseHouseholdJson(jsonText: string): HouseholdState {
  const parsed = JSON.parse(jsonText) as Partial<HouseholdState>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON structure.');
  }
  const base = createBlankHousehold(parsed.name || 'Imported Household');
  if (!Object.keys(base).some((field) => field in parsed)) {
    throw new Error("That file isn't a LedgerHome workbook.");
  }
  const now = new Date().toISOString();

  return checkImport({
    ...base,
    ...parsed,
    id: uid('hh'),
    createdAt: now,
    updatedAt: now,
    rates: {
      ...createDefaultRates2026_27(),
      ...(parsed.rates ?? {}),
    },
    members: Array.isArray(parsed.members) ? parsed.members : [],
    customIncomes: Array.isArray(parsed.customIncomes) ? parsed.customIncomes : [],
    spendingItems: Array.isArray(parsed.spendingItems) ? parsed.spendingItems : [],
    spendingCategories:
      Array.isArray(parsed.spendingCategories) && parsed.spendingCategories.length > 0
        ? parsed.spendingCategories
        : [...DEFAULT_SPENDING_CATEGORIES],
    taxDeductions: Array.isArray(parsed.taxDeductions) ? parsed.taxDeductions : [],
    deductionCategories:
      Array.isArray(parsed.deductionCategories) && parsed.deductionCategories.length > 0
        ? parsed.deductionCategories
        : [...DEFAULT_DEDUCTION_CATEGORIES],
    assets: Array.isArray(parsed.assets) ? parsed.assets : [],
    liabilities: Array.isArray(parsed.liabilities) ? parsed.liabilities : [],
    bankAllocations: Array.isArray(parsed.bankAllocations) ? parsed.bankAllocations : [],
    balanceSheetSettings: {
      ...base.balanceSheetSettings,
      ...(parsed.balanceSheetSettings ?? {}),
    },
    currentHoldings: Array.isArray(parsed.currentHoldings) ? parsed.currentHoldings : [],
    etfTargets: Array.isArray(parsed.etfTargets) ? parsed.etfTargets : [],
    portfolioPlan: {
      ...base.portfolioPlan,
      ...(parsed.portfolioPlan ?? {}),
    },
  });
}

/**
 * Builds an Excel workbook (.xlsx) mirroring the 7-sheet Household Finances layout.
 */
export function buildHouseholdWorkbook(state: HouseholdState): XLSX.WorkBook {
  const m = computeHouseholdMetrics(state);
  const wb = XLSX.utils.book_new();

  // 1. Summary
  const summaryRows: unknown[][] = [
    [`Financial summary, ${state.rates.financialYear}`],
    [],
    ['Cash flow per year', 'Value'],
    ['Income before tax', Math.round(m.totalIncomeYearly)],
    ['Total personal tax', Math.round(m.householdTotalPersonalTax)],
    ['Extra money into super after tax', Math.round(m.householdNetExtraSuper)],
    ['Spending', Math.round(m.totalSpendingYearly)],
    ['Surplus per year', Math.round(m.surplusPerYear)],
    ['Surplus per month', Math.round(m.surplusPerMonth)],
    [],
    ['Position', 'Value'],
    ['Net worth', Math.round(m.netWorth)],
    ['Cash in bank', Math.round(m.totalCashInBank)],
    ['Super, total', Math.round(m.totalSuper)],
    ['Emergency fund', Math.round(m.emergencyFundTarget)],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary');

  // 2. Budget
  const budgetRows: unknown[][] = [
    [`Household budget, ${state.rates.financialYear}`],
    [],
    ['Category', 'Item', 'Monthly', 'Yearly', 'Tax deductible', 'Notes'],
    ['Income'],
    ...state.members.map((mem) => ['Income', `${mem.name}'s salary`, Number((mem.salaryYearly / 12).toFixed(2)), mem.salaryYearly, '', '']),
    ['Income', 'Interest from savings', Number(m.savingsInterestMonthly.toFixed(2)), Number(m.savingsInterestYearly.toFixed(2)), '', 'Calculated from cash & savings rate'],
    ...state.customIncomes.map((inc) => ['Income', inc.name, inc.monthlyAmount, inc.monthlyAmount * 12, '', inc.notes ?? '']),
    ['Total income', '', Number(m.totalIncomeMonthly.toFixed(2)), Number(m.totalIncomeYearly.toFixed(2))],
    [],
    ['Spending'],
    ...state.spendingItems.map((sp) => [
      sp.category,
      sp.item,
      sp.monthlyAmount,
      Number((sp.monthlyAmount * 12).toFixed(2)),
      sp.taxDeductible ? 'Yes' : '',
      sp.notes ?? '',
    ]),
    ['Total spending', '', Number(m.totalSpendingMonthly.toFixed(2)), Number(m.totalSpendingYearly.toFixed(2))],
    ['Spending per fortnight', '', '', Number(m.spendingPerFortnight.toFixed(2))],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(budgetRows), 'Budget');

  // 3. Tax
  const taxHeader = ['Item', ...state.members.map((mem) => mem.name), 'Household'];
  const taxRows: unknown[][] = [
    [`Income tax and take-home pay, ${state.rates.financialYear}`],
    [],
    taxHeader,
    ['Inputs'],
    ['Salary', ...m.memberTax.map((mt) => mt.salary), m.totalSalariesYearly],
    ['Share of savings interest', ...m.memberTax.map((mt) => mt.savingsInterestShare), 1],
    ['Interest from savings', ...m.memberTax.map((mt) => Math.round(mt.savingsInterest)), Math.round(m.savingsInterestYearly)],
    ['Deductions', ...m.memberTax.map(mt => mt.workRelatedDeductions), m.householdDeductions],
    ['Extra super contributions', ...m.memberTax.map((mt) => Math.round(mt.extraSuperContributions)), Math.round(m.householdExtraSuper)],
    ['Private hospital cover', ...m.memberTax.map((mt) => (mt.hasPrivateHospitalCover ? 'Yes' : 'No')), ''],
    ['Hospital cover premium per year', ...m.memberTax.map((mt) => Math.round(mt.hospitalCoverPremium)), Math.round(m.memberTax.reduce((s, x) => s + x.hospitalCoverPremium, 0))],
    [],
    ['Tax'],
    ['Taxable income', ...m.memberTax.map((mt) => Math.round(mt.taxableIncome)), Math.round(m.householdTaxableIncome)],
    ['Income tax', ...m.memberTax.map((mt) => Math.round(mt.incomeTax)), Math.round(m.householdIncomeTax)],
    ['Medicare levy', ...m.memberTax.map((mt) => Math.round(mt.medicareLevy)), Math.round(m.householdMedicareLevy)],
    ['Income for surcharge test', ...m.memberTax.map((mt) => Math.round(mt.incomeForSurchargeTest)), Math.round(m.householdIncomeForSurchargeTest)],
    ['Surcharge rate', ...m.memberTax.map((mt) => mt.surchargeRate), m.householdSurchargeRate],
    ['Medicare levy surcharge', ...m.memberTax.map((mt) => Math.round(mt.medicareLevySurcharge)), Math.round(m.householdMedicareLevySurcharge)],
    ['Total personal tax', ...m.memberTax.map((mt) => Math.round(mt.totalPersonalTax)), Math.round(m.householdTotalPersonalTax)],
    ['Tax on super contributions', ...m.memberTax.map((mt) => Math.round(mt.taxOnSuperContributions)), Math.round(m.householdTaxOnSuper)],
    [],
    ['Cash flow'],
    ['Take-home income', ...m.memberTax.map((mt) => Math.round(mt.takeHomeIncome)), Math.round(m.householdTakeHomeIncome)],
    ['Spending', ...state.members.map(() => ''), -Math.round(m.totalSpendingYearly)],
    ['Surplus per year', ...state.members.map(() => ''), Math.round(m.surplusPerYear)],
    ['Surplus per month', ...state.members.map(() => ''), Math.round(m.surplusPerMonth)],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(taxRows), 'Tax');

  // 4. Tax Deductions
  const memberNameMap = new Map(state.members.map((mem) => [mem.id, mem.name]));
  const spending = new Map(state.spendingItems.map(item => [item.id, item.monthlyAmount * 12]));
  const dedRows: unknown[][] = [
    ['Date', 'Financial Year', 'Person', 'Supplier', 'Description', 'Category', `Amount (${state.rates.currency})`, 'Deductible %', 'Claimable Amount', 'Receipt / Source', 'Notes'],
    ...state.taxDeductions.map((d) => {
      const amount = d.isEstimate && d.linkedSpendingId ? spending.get(d.linkedSpendingId) ?? d.amount : d.amount;
      return [
        d.date,
        d.financialYear,
        memberNameMap.get(d.personId) ?? '',
        d.supplier,
        d.description,
        d.category,
        amount,
        d.deductiblePct / 100,
        Number(((amount * d.deductiblePct) / 100).toFixed(2)),
        d.receiptSource,
        d.notes ?? '',
      ];
    }),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dedRows), 'Tax Deductions');

  // 5. Balance Sheet
  const bsRows: unknown[][] = [
    ['Balance sheet'],
    [],
    ['Item', 'Owner', 'Value', 'Category'],
    ['Assets'],
    ...state.assets.map((a) => [a.name, memberNameMap.get(a.owner) ?? a.owner, a.value, a.category]),
    ...(m.portfolioValue > m.totalInvestmentsAsset ? [['Portfolio adjustment', '', m.portfolioValue - m.totalInvestmentsAsset, 'Linked holdings']] : []),
    ['Total assets', '', m.totalAssets],
    [],
    ['Liabilities'],
    ...state.liabilities.map((l) => [l.name, memberNameMap.get(l.owner) ?? l.owner, l.value, l.category]),
    ['Total liabilities', '', m.totalLiabilities],
    [],
    ['Net worth', '', m.netWorth],
    [],
    ['Cash and super'],
    ['Interest per year', '', Math.round(m.savingsInterestYearly)],
    ['Interest rate on savings', '', state.balanceSheetSettings.savingsInterestRate],
    ['Interest rate after tax', '', Number(m.afterTaxInterestRate.toFixed(5))],
    ['Months of spending kept as an emergency fund', '', state.balanceSheetSettings.emergencyFundMonths],
    ['Emergency fund', '', Math.round(m.emergencyFundTarget)],
    [],
    ['Cash by bank'],
    ['Bank', 'Owner', 'Amount'],
    ...m.bankAllocations.map((b) => [b.bankName, memberNameMap.get(b.owner) ?? b.owner, b.amount]),
    ['Total', '', m.totalBankAllocated],
    ['Cash not yet split by bank', '', m.cashNotYetSplitByBank],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(bsRows), 'Balance Sheet');

  // 6. Portfolio
  const portRows: unknown[][] = [
    ['Investment plan and holdings'],
    [],
    ['Plan inputs'],
    ['Projection years', state.portfolioPlan.projectionYears],
    ['Input', 'Value'],
    ['Total value of current holdings', m.currentHoldingsValue],
    ['Amount invested per year', state.portfolioPlan.amountInvestedPerYear],
    ['Brokerage per trade', state.portfolioPlan.brokeragePerTrade],
    ['First purchase date', state.portfolioPlan.firstPurchaseDate],
    ['Purchases per year', state.portfolioPlan.purchasesPerYear],
    [],
    ['Current holdings'],
    ['Holding', 'Symbol', 'Type', 'Share of amount paid', 'Cost basis', 'Current value'],
    ...m.computedHoldings.map((h) => [h.name, h.symbol, h.type, h.shareOfCostBasis, h.costBasis, h.currentValue ?? '']),
    ['Total', '', '', 1, m.currentHoldingsCostBasis, m.currentHoldingsValue],
    [],
    ['Planned investments'],
    ['Symbol', 'Name', 'Target share', 'Amount per purchase', 'Brokerage', 'Invested after brokerage', 'Management fee', 'Expected return before fees', 'Expected return after fees', 'Growth rate per purchase period', 'Holding number'],
    ...m.computedEtfs.map((e) => [
      e.ticker,
      e.name,
      e.targetShareDecimal,
      e.amountPerPurchase,
      e.brokerage,
      e.investedAfterBrokerage,
      e.managementFeeDecimal,
      e.expectedReturnBeforeFeesDecimal,
      e.expectedReturnAfterFeesDecimal,
      e.growthRatePerPurchasePeriod,
      e.holdingId ? state.currentHoldings.findIndex(h => h.id === e.holdingId) + 1 : '',
    ]),
    [],
    ['Investment projection'],
    ['Year', 'Year ending', 'Paid in during year', ...m.computedEtfs.map((e) => e.ticker || e.name), 'Other holdings', 'Portfolio value', 'Contributions', 'Growth'],
    ...m.projection.map((row) => [
      row.year,
      row.yearEnding,
      Math.round(row.paidInDuringYear),
      ...m.computedEtfs.map((e) => Math.round(row.etfValues[e.id] ?? 0)),
      m.unplannedValue,
      Math.round(row.etfTotal),
      Math.round(row.totalPaidIn),
      Math.round(row.growth),
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(portRows), 'Portfolio');

  // 7. Rates
  const ratesRows: unknown[][] = [
    [`Tax and super rates, ${state.rates.financialYear}`],
    [],
    ['Income tax for residents'],
    ['Income over', 'Base tax', 'Rate'],
    ...m.taxBrackets.map((b) => [b.threshold, Math.round(b.baseTax), b.rate]),
    [],
    ['Other rates'],
    ['Item', 'Value'],
    ['Medicare levy', state.rates.medicareLevyRate],
    ['Super guarantee', state.rates.superGuaranteeRate],
    ['Concessional super cap', state.rates.concessionalSuperCap],
    ['Tax on super contributions', state.rates.superContributionsTaxRate],
    ['Super balance limit for using unused cap', state.rates.superUnusedCapBalanceLimit],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ratesRows), 'Rates');

  return wb;
}

export function exportHouseholdXlsx(state: HouseholdState): void {
  const wb = buildHouseholdWorkbook(state);
  const safeName = state.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'household-finances';
  XLSX.writeFile(wb, `${safeName}.xlsx`);
}

/**
 * Imports a Household Finances .xlsx workbook matching the 7-tab structure
 * (Summary, Budget, Tax, Tax Deductions, Balance Sheet, Portfolio, Rates).
 */
export function importHouseholdFromWorkbook(wb: XLSX.WorkBook, fileName = 'Imported Workbook'): HouseholdState {
  const state = createBlankHousehold(fileName.replace(/\.xlsx?$/i, ''));

  const getRows = (name: string): unknown[][] => {
    const matchedName = wb.SheetNames.find((n) => n.toLowerCase() === name.toLowerCase());
    if (!matchedName) return [];
    const sheet = wb.Sheets[matchedName];
    return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' });
  };

  // --- 1. Parse Rates ---
  const ratesRows = getRows('Rates');
  if (ratesRows.length > 0) {
    const title = strCell(ratesRows[0]?.[0]);
    const fyMatch = title.match(/20\d{2}[–-]\d{2}/);
    if (fyMatch) {
      state.rates.financialYear = fyMatch[0].replace('-', '–');
      const startYear = Number(fyMatch[0].slice(0, 4));
      if (Number.isFinite(startYear)) {
        state.rates.fyStartDate = `${startYear}-07-01`;
        state.rates.fyEndDate = `${startYear + 1}-06-30`;
      }
    }

    const parsedBrackets: { id: string; threshold: number; rate: number }[] = [];
    const parsedMlsFamily: { id: string; threshold: number; rate: number }[] = [];
    let section: 'none' | 'tax' | 'other' | 'mls' = 'none';

    for (const row of ratesRows) {
      const c0 = strCell(row[0]).toLowerCase();
      if (c0.includes('income tax for residents')) {
        section = 'tax';
        continue;
      }
      if (c0.includes('other rates')) {
        section = 'other';
        continue;
      }
      if (c0.includes('medicare levy surcharge')) {
        section = 'mls';
        continue;
      }
      if (!c0 && row[1] === '' && row[2] === '') continue;
      if (c0 === 'income over' || c0 === 'item') continue;

      if (section === 'tax' && (row[0] !== '' || row[2] !== '')) {
        parsedBrackets.push({
          id: uid('tb'),
          threshold: parseNum(row[0]),
          rate: parseNum(row[2]),
        });
      } else if (section === 'other') {
        const val = parseNum(row[1]);
        if (c0.includes('medicare levy') && !c0.includes('surcharge')) state.rates.medicareLevyRate = val;
        else if (c0.includes('super guarantee')) state.rates.superGuaranteeRate = val;
        else if (c0.includes('concessional super cap')) state.rates.concessionalSuperCap = val;
        else if (c0.includes('tax on super')) state.rates.superContributionsTaxRate = val;
        else if (c0.includes('unused cap')) state.rates.superUnusedCapBalanceLimit = val;
      } else if (section === 'mls' && (row[0] !== '' || row[1] !== '')) {
        parsedMlsFamily.push({
          id: uid('mls'),
          threshold: parseNum(row[0]),
          rate: parseNum(row[1]),
        });
      }
    }

    if (parsedBrackets.length >= 2) state.rates.taxBrackets = parsedBrackets;
    if (parsedMlsFamily.length >= 2) state.rates.mlsFamilyTiers = parsedMlsFamily;
  }

  // --- 2. Parse Tax tab (for members, salaries, interest splits, hospital cover, extra super) ---
  const taxRows = getRows('Tax');
  const memberByName = new Map<string, HouseholdMember>();

  if (taxRows.length > 0) {
    // Find header row starting with "Item"
    const headerIdx = taxRows.findIndex((r) => strCell(r[0]).toLowerCase() === 'item');
    if (headerIdx >= 0) {
      const headerRow = taxRows[headerIdx];
      const memberCols: { col: number; member: HouseholdMember }[] = [];

      for (let c = 1; c < headerRow.length; c++) {
        const colName = strCell(headerRow[c]);
        if (!colName || colName.toLowerCase() === 'household' || colName.toLowerCase() === 'total') break;
        const member: HouseholdMember = {
          id: uid('mem'),
          name: colName,
          color: MEMBER_PALETTE[memberCols.length % MEMBER_PALETTE.length],
          salaryYearly: 0,
          savingsInterestSharePct: 50,
          extraSuperMode: 'auto_cap',
          customExtraSuper: 0,
          hasPrivateHospitalCover: false,
          hospitalCoverPremiumYearly: 0,
        };
        memberCols.push({ col: c, member });
        memberByName.set(colName.toLowerCase(), member);
      }

      for (let r = headerIdx + 1; r < taxRows.length; r++) {
        const label = strCell(taxRows[r]?.[0]).toLowerCase();
        if (!label) continue;
        for (const { col, member } of memberCols) {
          const rawVal = taxRows[r]?.[col];
          if (label === 'salary') {
            member.salaryYearly = parseNum(rawVal);
          } else if (label.includes('share of savings interest')) {
            const share = parseNum(rawVal);
            member.savingsInterestSharePct = share <= 1 ? share * 100 : share;
          } else if (label.includes('other deductions')) {
            member.otherDeductions = parseNum(rawVal);
          } else if (label.includes('extra super contributions')) {
            const val = parseNum(rawVal);
            const expectedAuto = Math.max(
              0,
              state.rates.concessionalSuperCap - member.salaryYearly * state.rates.superGuaranteeRate
            );
            if (Math.abs(val - expectedAuto) < 2) {
              member.extraSuperMode = 'auto_cap';
            } else {
              member.extraSuperMode = 'custom';
              member.customExtraSuper = val;
            }
          } else if (label.includes('private hospital cover')) {
            const s = strCell(rawVal).toLowerCase();
            member.hasPrivateHospitalCover = s === 'yes' || s === 'true' || s === '1';
          } else if (label.includes('hospital cover premium')) {
            member.hospitalCoverPremiumYearly = parseNum(rawVal);
          }
        }
      }

      state.members = memberCols.map((x) => x.member);
    }
  }

  // --- 3. Parse Budget tab ---
  const budgetRows = getRows('Budget');
  if (budgetRows.length > 0) {
    let section: 'none' | 'income' | 'spending' | 'summary' = 'none';
    const categoriesSet = new Set<string>(DEFAULT_SPENDING_CATEGORIES);
    const spendingItems: SpendingItem[] = [];

    for (const row of budgetRows) {
      const c0 = strCell(row[0]);
      const c0Lower = c0.toLowerCase();
      const c1 = strCell(row[1]);
      if (c0Lower === 'income' && !c1) {
        section = 'income';
        continue;
      }
      if (c0Lower === 'spending' && !c1) {
        section = 'spending';
        continue;
      }
      if (c0Lower.includes('spending by category')) {
        section = 'summary';
        continue;
      }
      if (c0Lower.startsWith('total') || c0Lower.startsWith('spending per fortnight') || !c0) {
        continue;
      }

      if (section === 'income' && c1) {
        const lowerItem = c1.toLowerCase();
        if (lowerItem.includes('interest from savings')) continue;
        // Match member salary if not already set
        const matchedMem = state.members.find((m) => lowerItem.includes(m.name.toLowerCase()) && lowerItem.includes('salary'));
        if (matchedMem) {
          if (matchedMem.salaryYearly === 0) {
            const yearly = parseNum(row[3]) || parseNum(row[2]) * 12;
            matchedMem.salaryYearly = yearly;
          }
        } else if (!lowerItem.includes('salary')) {
          const monthly = parseNum(row[2]) || parseNum(row[3]) / 12;
          if (monthly > 0) {
            state.customIncomes.push({
              id: uid('inc'),
              name: c1,
              category: c0,
              monthlyAmount: monthly,
              ownerId: 'joint',
              taxable: true,
              notes: strCell(row[5]),
            });
          }
        }
      } else if (section === 'spending' && c1) {
        const monthly = parseNum(row[2]) || parseNum(row[3]) / 12;
        categoriesSet.add(c0);
        spendingItems.push({
          id: uid('sp'),
          category: c0,
          item: c1,
          monthlyAmount: monthly,
          taxDeductible: strCell(row[4]).toLowerCase() === 'yes',
          notes: strCell(row[5]),
        });
      }
    }

    state.spendingItems = spendingItems;
    state.spendingCategories = Array.from(categoriesSet);
  }

  // --- 4. Parse Tax Deductions tab ---
  const dedRows = getRows('Tax Deductions');
  if (dedRows.length > 1) {
    const dedCats = new Set<string>(DEFAULT_DEDUCTION_CATEGORIES);
    const deductions: TaxDeductionItem[] = [];
    for (let r = 1; r < dedRows.length; r++) {
      const row = dedRows[r];
      const fy = strCell(row[1]).replace(/^(\d{4})-(\d{2})$/, '$1–$2');
      const supplier = strCell(row[3]);
      const desc = strCell(row[4]);
      const amt = parseNum(row[6]);
      if (!fy && !supplier && !desc && amt === 0) continue;

      const personName = strCell(row[2]).toLowerCase();
      const matchedMember = memberByName.get(personName);
      const category = strCell(row[5]) || 'Other';
      dedCats.add(category);
      const rawPct = parseNum(row[7]);
      const deductiblePct = strCell(row[7]) === '' ? 100 : rawPct <= 1 ? rawPct * 100 : rawPct;

      deductions.push({
        id: uid('ded'),
        date: parseExcelDate(row[0]),
        financialYear: fy || state.rates.financialYear,
        personId: matchedMember?.id ?? '',
        supplier,
        description: desc,
        category,
        amount: amt,
        deductiblePct,
        receiptSource: strCell(row[9]),
        notes: strCell(row[10]),
        isEstimate: strCell(row[10]).toLowerCase().includes('estimate'),
      });
    }
    state.taxDeductions = deductions;
    state.deductionCategories = Array.from(dedCats);
  }

  // --- 5. Parse Balance Sheet tab ---
  const bsRows = getRows('Balance Sheet');
  if (bsRows.length > 0) {
    let section: 'none' | 'assets' | 'liabilities' | 'cash_super' | 'banks' = 'none';
    const assets: AssetItem[] = [];
    const liabilities: LiabilityItem[] = [];
    const banks: BankCashAllocation[] = [];

    for (const row of bsRows) {
      const c0 = strCell(row[0]);
      const c0Lower = c0.toLowerCase();
      if (c0Lower === 'assets') {
        section = 'assets';
        continue;
      }
      if (c0Lower === 'liabilities') {
        section = 'liabilities';
        continue;
      }
      if (c0Lower === 'cash and super') {
        section = 'cash_super';
        continue;
      }
      if (c0Lower === 'cash by bank') {
        section = 'banks';
        continue;
      }
      if (
        !c0 ||
        c0Lower === 'item' ||
        c0Lower === 'bank' ||
        c0Lower.startsWith('total') ||
        strCell(row[3]) === 'Linked holdings' ||
        c0Lower === 'net worth' ||
        c0Lower.includes('not yet split')
      ) {
        continue;
      }

      const ownerStr = strCell(row[1]);
      const matchedMember = memberByName.get(ownerStr.toLowerCase());
      const resolvedOwner = matchedMember ? matchedMember.id : ownerStr || 'Joint';
      const val = parseNum(row[2]);

      if (section === 'assets') {
        const explicitCat = strCell(row[3]);
        let category: AssetCategory = assetCategory(explicitCat);
        if (!explicitCat) {
          if (c0Lower.includes('cash') || c0Lower.includes('bank') || c0Lower.includes('savings')) category = 'Cash';
          else if (c0Lower.includes('super')) category = 'Super';
          else if (c0Lower.includes('invest') || c0Lower.includes('etf') || c0Lower.includes('share') || c0Lower.includes('crypto')) category = 'Investments';
          else if (c0Lower.includes('car') || c0Lower.includes('vehicle')) category = 'Vehicle';
          else if (c0Lower.includes('house') || c0Lower.includes('property') || c0Lower.includes('home')) category = 'Property';
        }
        assets.push({
          id: uid('as'),
          name: c0,
          category,
          owner: resolvedOwner,
          value: val,
        });
      } else if (section === 'liabilities') {
        if (val > 0 || !c0Lower.includes('other debts')) {
          liabilities.push({
            id: uid('li'),
            name: c0,
            category: c0Lower.includes('credit card')
              ? 'Credit Card'
              : c0Lower.includes('mortgage')
                ? 'Mortgage'
                : c0Lower.includes('hecs') || c0Lower.includes('help')
                  ? 'HECS/HELP'
                  : 'Other',
            owner: resolvedOwner,
            value: val,
          });
        }
      } else if (section === 'cash_super') {
        if (c0Lower.includes('interest rate on savings')) {
          state.balanceSheetSettings.savingsInterestRate = val > 1 ? val / 100 : val;
        } else if (c0Lower.includes('months of spending')) {
          state.balanceSheetSettings.emergencyFundMonths = val;
        }
      } else if (section === 'banks') {
        if (val > 0) {
          banks.push({
            id: uid('bk'),
            bankName: c0,
            owner: resolvedOwner,
            amount: val,
          });
        }
      }
    }

    state.assets = assets;
    state.liabilities = liabilities;
    state.bankAllocations = banks;
  }

  // --- 6. Parse Portfolio tab ---
  const portRows = getRows('Portfolio');
  if (portRows.length > 0) {
    let section: 'none' | 'inputs' | 'holdings' | 'etfs' | 'projection' = 'none';
    const holdings: CurrentHolding[] = [];
    const etfs: EtfTarget[] = [];
    const hasLinks = portRows.some(row => row[10] === 'Holding number');

    for (const row of portRows) {
      const c0 = strCell(row[0]);
      const c0Lower = c0.toLowerCase();
      if (c0Lower === 'plan inputs') {
        section = 'inputs';
        continue;
      }
      if (c0Lower === 'current holdings') {
        section = 'holdings';
        continue;
      }
      if (c0Lower === 'etf purchases' || c0Lower === 'planned investments') {
        section = 'etfs';
        continue;
      }
      if (section === 'inputs' && c0Lower === 'projection years') {
        state.portfolioPlan.projectionYears = Math.min(40, Math.max(1, Math.round(parseNum(row[1]))));
        continue;
      }
      if (c0Lower.includes('projection')) {
        section = 'projection';
        continue;
      }
      if (
        (!c0 && !(section === 'etfs' && strCell(row[1]))) ||
        c0Lower === 'input' ||
        c0Lower === 'holding' ||
        (c0Lower === 'etf' || c0Lower === 'symbol') && strCell(row[1]) === 'Name' ||
        c0Lower === 'total' ||
        c0Lower.startsWith('current value') ||
        c0Lower.startsWith('gain or loss')
      ) {
        continue;
      }

      if (section === 'inputs') {
        if (c0Lower.includes('amount invested per year')) state.portfolioPlan.amountInvestedPerYear = parseNum(row[1]);
        else if (c0Lower.includes('brokerage per trade')) state.portfolioPlan.brokeragePerTrade = parseNum(row[1]);
        else if (c0Lower.includes('first purchase date')) {
          const dt = parseExcelDate(row[1]);
          if (dt) state.portfolioPlan.firstPurchaseDate = dt;
        } else if (c0Lower.includes('purchases per year')) state.portfolioPlan.purchasesPerYear = Math.max(1, parseNum(row[1]));
      } else if (section === 'holdings') {
        const typeStr = strCell(row[2]);
        const validTypes: HoldingType[] = ['Crypto', 'AU share', 'US share', 'ETF', 'Fixed Interest', 'Other'];
        const matchedType = validTypes.find((t) => t.toLowerCase() === typeStr.toLowerCase()) ?? 'Other';
        holdings.push({
          id: uid('hd'),
          name: c0,
          symbol: strCell(row[1]),
          type: matchedType,
          costBasis: parseNum(row[4]),
          currentValue: strCell(row[5]) === '' ? undefined : parseNum(row[5]),
        });
      } else if (section === 'etfs') {
        const targetShare = parseNum(row[2]);
        const fee = parseNum(row[6]);
        const retBefore = parseNum(row[7]);
        etfs.push({
          id: uid('etf'),
          ticker: c0,
          holdingId: hasLinks ? holdings[parseNum(row[10]) - 1]?.id ?? '' : undefined,
          name: strCell(row[1]),
          targetSharePct: targetShare <= 1 ? Number((targetShare * 100).toFixed(2)) : targetShare,
          managementFeePct: fee < 1 ? Number((fee * 100).toFixed(4)) : fee,
          expectedReturnBeforeFeesPct: retBefore < 1 ? Number((retBefore * 100).toFixed(2)) : retBefore,
          color: CHART_PALETTE[etfs.length % CHART_PALETTE.length],
        });
      }
    }

    state.currentHoldings = holdings;
    state.etfTargets = etfs;
  }

  return checkImport(state);
}

/** Backups are small; refusing very large files avoids freezing the tab on a hostile or corrupt workbook. */
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

/**
 * Reads a JSON backup or an Excel workbook chosen by the user into a household.
 * Throws an Error with a user-facing message for unsupported or oversized files.
 */
export async function importHouseholdFile(file: File): Promise<HouseholdState> {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error('That file is larger than 20 MB. Please choose a LedgerHome .json backup or .xlsx workbook.');
  }
  if (file.name.toLowerCase().endsWith('.json')) {
    return parseHouseholdJson(await file.text());
  }
  if (/\.xlsx?$/i.test(file.name)) {
    // Read values only: formulas are never evaluated and HTML or VBA content is ignored.
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellFormula: false, cellHTML: false, bookVBA: false });
    return importHouseholdFromWorkbook(wb, file.name);
  }
  throw new Error('Please select a .xlsx Excel workbook or .json backup file.');
}
