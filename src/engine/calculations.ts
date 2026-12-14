import type {
  BankAggregateComputed,
  BankAllocationComputed,
  ComputedEtfTarget,
  ComputedHolding,
  ComputedHouseholdMetrics,
  ComputedTaxBracket,
  HouseholdState,
  MemberTaxBreakdown,
  MlsTier,
  OptimizationComparison,
  ProjectionYearRow,
  SpendingCategorySummary,
  TaxBracket,
} from '../types/finance';

/**
 * Computes cumulative base tax for sorted progressive tax brackets.
 * Matches Sheets formula: B6 = B5 + (A6 - A5) * C5
 */
export function computeTaxBrackets(brackets: TaxBracket[]): ComputedTaxBracket[] {
  const sorted = [...brackets].sort((a, b) => a.threshold - b.threshold);
  const result: ComputedTaxBracket[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i];
    if (i === 0) {
      result.push({ ...current, baseTax: 0 });
    } else {
      const prev = result[i - 1];
      const baseTax = prev.baseTax + (current.threshold - prev.threshold) * prev.rate;
      result.push({ ...current, baseTax });
    }
  }
  return result;
}

/**
 * Progressive income tax lookup.
 * Matches VLOOKUP(..., TRUE) progressive tax calculation.
 */
export function calculateIncomeTax(
  taxableIncome: number,
  computedBrackets: ComputedTaxBracket[]
): { tax: number; marginalRate: number } {
  if (taxableIncome <= 0 || computedBrackets.length === 0) {
    return { tax: 0, marginalRate: computedBrackets[0]?.rate ?? 0 };
  }
  let matched = computedBrackets[0];
  for (const bracket of computedBrackets) {
    if (taxableIncome >= bracket.threshold) {
      matched = bracket;
    } else {
      break;
    }
  }
  const tax = matched.baseTax + (taxableIncome - matched.threshold) * matched.rate;
  return { tax: Math.max(0, tax), marginalRate: matched.rate };
}

/**
 * Lookup Medicare Levy Surcharge tier rate.
 */
export function lookupMlsRate(incomeForSurchargeTest: number, tiers: MlsTier[]): number {
  if (incomeForSurchargeTest <= 0 || tiers.length === 0) return 0;
  const sorted = [...tiers].sort((a, b) => a.threshold - b.threshold);
  let rate = 0;
  for (const tier of sorted) {
    if (incomeForSurchargeTest >= tier.threshold) {
      rate = tier.rate;
    } else {
      break;
    }
  }
  return rate;
}

/**
 * Parse ISO YYYY-MM-DD date string safely in UTC (avoids DST/timezone off-by-one bugs).
 */
export function parseIsoDateUTC(iso: string): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatIsoDateUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Matches Excel/Sheets EDATE(start, months) - 1 day
 */
export function addMonthsMinusOneDay(isoStart: string, monthsToAdd: number): string {
  const start = parseIsoDateUTC(isoStart);
  if (!start) return isoStart;
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth();
  const d = start.getUTCDate();

  // Target month
  const targetMonthTotal = m + monthsToAdd;
  const targetYear = y + Math.floor(targetMonthTotal / 12);
  const targetMonth = ((targetMonthTotal % 12) + 12) % 12;

  // Clamp day to last day of target month (Excel EDATE behavior)
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDayOfTargetMonth);

  const edateResult = new Date(Date.UTC(targetYear, targetMonth, clampedDay));
  // Subtract 1 day
  edateResult.setUTCDate(edateResult.getUTCDate() - 1);
  return formatIsoDateUTC(edateResult);
}

/**
 * Days inclusive between startDate and endDate, clamped to financial year [fyStart, fyEnd].
 * Matches (DATE(2027,6,30) - Portfolio!B8 + 1) when purchaseDate is inside FY.
 */
export function computeLumpSumForegoneDays(
  firstPurchaseDate: string,
  fyStartDate: string,
  fyEndDate: string
): number {
  const purchase = parseIsoDateUTC(firstPurchaseDate);
  const fyStart = parseIsoDateUTC(fyStartDate);
  const fyEnd = parseIsoDateUTC(fyEndDate);
  if (!purchase || !fyEnd) return 0;

  const effectiveStart = fyStart && purchase < fyStart ? fyStart : purchase;
  if (effectiveStart > fyEnd) return 0;

  const msPerDay = 86_400_000;
  const diffDays = Math.round((fyEnd.getTime() - effectiveStart.getTime()) / msPerDay) + 1;
  return Math.max(0, Math.min(365, diffDays));
}

/**
 * Ordinary annuity Future Value, matching Excel/Sheets FV(rate, nper, -pmt, 0, 0).
 */
export function futureValueAnnuity(ratePerPeriod: number, nper: number, paymentPerPeriod: number): number {
  if (nper <= 0 || paymentPerPeriod === 0) return 0;
  if (Math.abs(ratePerPeriod) < 1e-12) {
    return paymentPerPeriod * nper;
  }
  return paymentPerPeriod * ((Math.pow(1 + ratePerPeriod, nper) - 1) / ratePerPeriod);
}

/**
 * Main reactive household financial calculation engine.
 */
export function computeHouseholdMetrics(state: HouseholdState): ComputedHouseholdMetrics {
  const { rates, members } = state;
  const taxBrackets = computeTaxBrackets(rates.taxBrackets);

  // --- 1. Balance Sheet Totals ---
  const totalCashInBank = state.assets
    .filter((a) => a.category === 'Cash')
    .reduce((sum, a) => sum + Math.max(0, a.value), 0);

  const totalSuper = state.assets
    .filter((a) => a.category === 'Super')
    .reduce((sum, a) => sum + Math.max(0, a.value), 0);

  const totalInvestmentsAsset = state.assets
    .filter((a) => a.category === 'Investments')
    .reduce((sum, a) => sum + Math.max(0, a.value), 0);

  const totalAssets = state.assets.reduce((sum, a) => sum + Math.max(0, a.value), 0);
  const totalLiabilities = state.liabilities.reduce((sum, l) => sum + Math.max(0, l.value), 0);
  const netWorth = totalAssets - totalLiabilities;
  const debtToAssetRatio = totalAssets > 0 ? totalLiabilities / totalAssets : 0;

  // Cash by bank & APRA FCS deposit guarantee
  const fcsLimitPerPerson = Math.max(0, rates.depositGuaranteeLimitPerPerson);
  const jointMultiplier = Math.max(2, members.length || 2);

  const bankAllocations: BankAllocationComputed[] = state.bankAllocations.map((b) => {
    const amount = Math.max(0, b.amount);
    const isJoint = b.owner.toLowerCase() === 'joint';
    const guaranteeLimit = fcsLimitPerPerson * (isJoint ? 2 : 1);
    const guaranteed = Math.min(amount, guaranteeLimit);
    const notGuaranteed = Math.max(0, amount - guaranteed);
    return {
      ...b,
      amount,
      guaranteeLimit,
      guaranteed,
      notGuaranteed,
    };
  });

  // Aggregate by bank name for multi-account warning per ADI
  const bankMap = new Map<string, BankAllocationComputed[]>();
  for (const alloc of bankAllocations) {
    const key = alloc.bankName.trim() || 'Unnamed bank';
    const list = bankMap.get(key) ?? [];
    list.push(alloc);
    bankMap.set(key, list);
  }
  const bankAggregates: BankAggregateComputed[] = Array.from(bankMap.entries()).map(([bankName, list]) => {
    const totalAmount = list.reduce((s, x) => s + x.amount, 0);
    // Max possible FCS per bank across the household = fcsLimit * min(jointMultiplier, max holders)
    const hasJoint = list.some((x) => x.owner.toLowerCase() === 'joint');
    const uniqueOwners = new Set(list.map((x) => x.owner));
    const effectiveHolders = hasJoint ? Math.max(2, Math.min(jointMultiplier, members.length || 2)) : Math.max(1, uniqueOwners.size);
    const maxBankLimit = fcsLimitPerPerson * effectiveHolders;
    const totalGuaranteed = Math.min(totalAmount, maxBankLimit);
    const totalNotGuaranteed = Math.max(0, totalAmount - totalGuaranteed);
    return {
      bankName,
      totalAmount,
      totalGuaranteed,
      totalNotGuaranteed,
      accountCount: list.length,
      exceedsSingleBankLimit: totalAmount > maxBankLimit,
    };
  });

  const totalBankAllocated = bankAllocations.reduce((s, b) => s + b.amount, 0);
  const totalGuaranteedCash = bankAllocations.reduce((s, b) => s + b.guaranteed, 0);
  const totalNotGuaranteedCash = bankAllocations.reduce((s, b) => s + b.notGuaranteed, 0);
  const cashNotYetSplitByBank = totalCashInBank - totalBankAllocated;

  // --- 2. Budget & Spending ---
  const totalSpendingMonthly = state.spendingItems.reduce((s, item) => s + Math.max(0, item.monthlyAmount), 0);
  const totalSpendingYearly = totalSpendingMonthly * 12;
  const spendingPerFortnight = totalSpendingYearly / 26;
  const spendingPerWeek = totalSpendingYearly / 52;

  // Category aggregation (preserve order of configured categories, then any extra)
  const categoryTotals = new Map<string, { monthly: number; count: number }>();
  for (const cat of state.spendingCategories) {
    categoryTotals.set(cat, { monthly: 0, count: 0 });
  }
  for (const item of state.spendingItems) {
    const cat = item.category || 'Uncategorised';
    const prev = categoryTotals.get(cat) ?? { monthly: 0, count: 0 };
    categoryTotals.set(cat, { monthly: prev.monthly + Math.max(0, item.monthlyAmount), count: prev.count + 1 });
  }

  const spendingByCategory: SpendingCategorySummary[] = Array.from(categoryTotals.entries())
    .map(([category, { monthly, count }]) => {
      const yearly = monthly * 12;
      return {
        category,
        monthly,
        yearly,
        shareOfSpending: totalSpendingYearly > 0 ? yearly / totalSpendingYearly : 0,
        itemCount: count,
      };
    })
    .filter((c) => c.itemCount > 0 || state.spendingCategories.includes(c.category));

  // Emergency fund
  const emergencyFundTarget = (totalSpendingYearly / 12) * Math.max(0, state.balanceSheetSettings.emergencyFundMonths);

  // --- 3. Income (Salaries + Savings Interest + Custom Incomes) ---
  const totalSalariesYearly = members.reduce((s, m) => s + Math.max(0, m.salaryYearly), 0);

  const savingsRate = Math.max(0, state.balanceSheetSettings.savingsInterestRate);
  const lumpSum = Math.max(0, state.portfolioPlan.lumpSumAtStart);
  const lumpSumForegoneDays = state.balanceSheetSettings.deductLumpSumFromInterest
    ? computeLumpSumForegoneDays(state.portfolioPlan.firstPurchaseDate, rates.fyStartDate, rates.fyEndDate)
    : 0;
  const lumpSumForegoneInterest = lumpSum * savingsRate * (lumpSumForegoneDays / 365);
  const savingsInterestYearly = Math.max(0, totalCashInBank * savingsRate - lumpSumForegoneInterest);
  const savingsInterestMonthly = savingsInterestYearly / 12;

  const customIncomesYearly = state.customIncomes.reduce((s, inc) => s + Math.max(0, inc.monthlyAmount) * 12, 0);
  const totalIncomeYearly = totalSalariesYearly + savingsInterestYearly + customIncomesYearly;
  const totalIncomeMonthly = totalIncomeYearly / 12;

  // --- 4. Tax Deductions (filtered by active FY) ---
  const activeFy = rates.financialYear;
  const memberIds = new Set(members.map((m) => m.id));
  const deductionsByPerson: Record<string, { total: number; unionFees: number; nonUnion: number }> = {};
  for (const m of members) {
    deductionsByPerson[m.id] = { total: 0, unionFees: 0, nonUnion: 0 };
  }

  // Helper to resolve linked spending amount dynamically
  const spendingMap = new Map(state.spendingItems.map((s) => [s.id, s]));

  let totalClaimableAllActiveFy = 0;
  for (const ded of state.taxDeductions) {
    if (ded.financialYear !== activeFy) continue;
    const linked = ded.linkedSpendingId ? spendingMap.get(ded.linkedSpendingId) : undefined;
    const effectiveAmount = linked && ded.isEstimate ? linked.monthlyAmount * 12 : ded.amount;
    const claimable = Math.max(0, effectiveAmount) * (Math.max(0, Math.min(100, ded.deductiblePct)) / 100);
    totalClaimableAllActiveFy += claimable;

    if (ded.personId && memberIds.has(ded.personId)) {
      const bucket = deductionsByPerson[ded.personId];
      bucket.total += claimable;
      if (ded.category.trim().toLowerCase() === 'union fees') {
        bucket.unionFees += claimable;
      } else {
        bucket.nonUnion += claimable;
      }
    }
  }

  const totalClaimableDeductionsHousehold = Object.values(deductionsByPerson).reduce((s, x) => s + x.total, 0);
  const unallocatedDeductions = Math.max(0, totalClaimableAllActiveFy - totalClaimableDeductionsHousehold);

  // --- 5. Member Tax & Super Calculations ---
  // Normalize savings interest shares
  const totalSharePct = members.reduce((s, m) => s + Math.max(0, m.savingsInterestSharePct), 0);
  const normalizedShares = new Map<string, number>();
  for (const m of members) {
    if (totalSharePct > 0) {
      normalizedShares.set(m.id, Math.max(0, m.savingsInterestSharePct) / totalSharePct);
    } else if (members.length > 0) {
      normalizedShares.set(m.id, 1 / members.length);
    }
  }

  // Super balances per member from Balance Sheet
  const memberSuperBalance = new Map<string, number>();
  for (const asset of state.assets) {
    if (asset.category === 'Super' && memberIds.has(asset.owner)) {
      memberSuperBalance.set(asset.owner, (memberSuperBalance.get(asset.owner) ?? 0) + Math.max(0, asset.value));
    }
  }

  // First pass: taxable income & income for surcharge test per member
  const preliminary = members.map((m) => {
    const share = normalizedShares.get(m.id) ?? 0;
    const memberSavingsInterest = savingsInterestYearly * share;

    // Custom taxable incomes assigned to this member (or joint split by share)
    let otherTaxableIncome = 0;
    for (const inc of state.customIncomes) {
      if (!inc.taxable) continue;
      const yearly = Math.max(0, inc.monthlyAmount) * 12;
      if (inc.ownerId === m.id) {
        otherTaxableIncome += yearly;
      } else if (inc.ownerId === 'joint') {
        otherTaxableIncome += yearly * share;
      }
    }

    const salary = Math.max(0, m.salaryYearly);
    const grossIncome = salary + memberSavingsInterest + otherTaxableIncome;

    const dedBucket = deductionsByPerson[m.id] ?? { total: 0, unionFees: 0, nonUnion: 0 };
    const shouldApplyFloor = rates.useStandardWorkDeductionFloor && salary > 0;
    const nonUnionEffective = shouldApplyFloor
      ? Math.max(rates.standardWorkDeductionFloor, dedBucket.nonUnion)
      : dedBucket.nonUnion;
    const appliedStandardFloor = shouldApplyFloor && rates.standardWorkDeductionFloor > dedBucket.nonUnion;
    const workRelatedDeductions = nonUnionEffective + dedBucket.unionFees;

    const otherDeductions = Math.max(0, m.otherDeductions);
    const employerSuperGuarantee = salary * rates.superGuaranteeRate;
    const maxExtraConcessionalSuper = Math.max(0, rates.concessionalSuperCap - employerSuperGuarantee);
    const extraSuperContributions =
      m.extraSuperMode === 'auto_cap'
        ? maxExtraConcessionalSuper
        : Math.max(0, m.customExtraSuper);

    const superBalance = memberSuperBalance.get(m.id) ?? 0;
    const eligibleForCarryForward = superBalance < rates.superUnusedCapBalanceLimit;

    const taxableIncome = Math.max(
      0,
      grossIncome - workRelatedDeductions - otherDeductions - extraSuperContributions
    );
    const incomeForSurchargeTest = taxableIncome + extraSuperContributions;

    return {
      member: m,
      share,
      salary,
      memberSavingsInterest,
      otherTaxableIncome,
      grossIncome,
      itemisedNonUnionDeductions: dedBucket.nonUnion,
      itemisedUnionFees: dedBucket.unionFees,
      appliedStandardFloor,
      workRelatedDeductions,
      otherDeductions,
      employerSuperGuarantee,
      maxExtraConcessionalSuper,
      extraSuperContributions,
      superBalance,
      eligibleForCarryForward,
      taxableIncome,
      incomeForSurchargeTest,
    };
  });

  const householdIncomeForSurchargeTest = preliminary.reduce((s, p) => s + p.incomeForSurchargeTest, 0);
  const allHaveHospitalCover = members.length > 0 && members.every((m) => m.hasPrivateHospitalCover);
  const mlsTiers = members.length <= 1 ? rates.mlsSingleTiers : rates.mlsFamilyTiers;
  const householdSurchargeRate = allHaveHospitalCover
    ? 0
    : lookupMlsRate(householdIncomeForSurchargeTest, mlsTiers);

  const memberTax: MemberTaxBreakdown[] = preliminary.map((p) => {
    const { tax: incomeTax, marginalRate } = calculateIncomeTax(p.taxableIncome, taxBrackets);
    const medicareLevy = p.taxableIncome * rates.medicareLevyRate;
    const medicareLevySurcharge = p.incomeForSurchargeTest * householdSurchargeRate;
    const totalPersonalTax = incomeTax + medicareLevy + medicareLevySurcharge;
    const effectiveTaxRate = p.grossIncome > 0 ? totalPersonalTax / p.grossIncome : 0;
    const taxOnSuperContributions = p.extraSuperContributions * rates.superContributionsTaxRate;
    const netExtraSuperAfterTax = p.extraSuperContributions - taxOnSuperContributions;
    const takeHomeIncome = p.grossIncome - p.extraSuperContributions - totalPersonalTax;

    return {
      memberId: p.member.id,
      name: p.member.name,
      color: p.member.color,
      salary: p.salary,
      savingsInterestShare: p.share,
      savingsInterest: p.memberSavingsInterest,
      otherTaxableIncome: p.otherTaxableIncome,
      grossIncome: p.grossIncome,
      itemisedNonUnionDeductions: p.itemisedNonUnionDeductions,
      itemisedUnionFees: p.itemisedUnionFees,
      appliedStandardFloor: p.appliedStandardFloor,
      workRelatedDeductions: p.workRelatedDeductions,
      otherDeductions: p.otherDeductions,
      employerSuperGuarantee: p.employerSuperGuarantee,
      maxExtraConcessionalSuper: p.maxExtraConcessionalSuper,
      extraSuperContributions: p.extraSuperContributions,
      superBalance: p.superBalance,
      eligibleForCarryForward: p.eligibleForCarryForward,
      hasPrivateHospitalCover: p.member.hasPrivateHospitalCover,
      hospitalCoverPremium: Math.max(0, p.member.hospitalCoverPremiumYearly),
      taxableIncome: p.taxableIncome,
      marginalTaxRate: marginalRate,
      incomeTax,
      medicareLevy,
      incomeForSurchargeTest: p.incomeForSurchargeTest,
      surchargeRate: householdSurchargeRate,
      medicareLevySurcharge,
      totalPersonalTax,
      effectiveTaxRate,
      taxOnSuperContributions,
      netExtraSuperAfterTax,
      takeHomeIncome,
    };
  });

  const householdGrossIncome = memberTax.reduce((s, m) => s + m.grossIncome, 0);
  const householdTaxableIncome = memberTax.reduce((s, m) => s + m.taxableIncome, 0);
  const householdIncomeTax = memberTax.reduce((s, m) => s + m.incomeTax, 0);
  const householdMedicareLevy = memberTax.reduce((s, m) => s + m.medicareLevy, 0);
  const householdMedicareLevySurcharge = memberTax.reduce((s, m) => s + m.medicareLevySurcharge, 0);
  const householdTotalPersonalTax = memberTax.reduce((s, m) => s + m.totalPersonalTax, 0);
  const householdExtraSuper = memberTax.reduce((s, m) => s + m.extraSuperContributions, 0);
  const householdTaxOnSuper = memberTax.reduce((s, m) => s + m.taxOnSuperContributions, 0);
  const householdNetExtraSuper = householdExtraSuper - householdTaxOnSuper;
  const householdTakeHomeIncome = memberTax.reduce((s, m) => s + m.takeHomeIncome, 0);

  // Surplus (Note: if household has no members yet, takeHome = totalIncomeYearly)
  const effectiveTakeHome = members.length > 0 ? householdTakeHomeIncome : totalIncomeYearly;
  const surplusPerYear = effectiveTakeHome - totalSpendingYearly;
  const surplusPerMonth = surplusPerYear / 12;
  const cashSavingsRate = effectiveTakeHome > 0 ? surplusPerYear / effectiveTakeHome : 0;
  const totalWealthSavingsRate =
    householdGrossIncome > 0 ? (surplusPerYear + householdNetExtraSuper) / householdGrossIncome : 0;

  // Applicable marginal rate for after-tax savings interest
  const activeEarners = memberTax.filter((m) => m.taxableIncome > 0);
  const applicableMarginalRate =
    activeEarners.length > 0
      ? activeEarners.reduce((s, m) => s + m.marginalTaxRate * m.savingsInterestShare, 0) /
        (activeEarners.reduce((s, m) => s + m.savingsInterestShare, 0) || 1)
      : taxBrackets[2]?.rate ?? 0;
  const afterTaxInterestRate = savingsRate * Math.max(0, 1 - (applicableMarginalRate + rates.medicareLevyRate));

  // Optimization comparison ("With vs without recommendations")
  let taxWithoutExtraSuper = 0;
  for (const m of memberTax) {
    const altTaxable = m.taxableIncome + m.extraSuperContributions;
    const { tax: altIncTax } = calculateIncomeTax(altTaxable, taxBrackets);
    const altMedicare = altTaxable * rates.medicareLevyRate;
    taxWithoutExtraSuper += altIncTax + altMedicare + m.medicareLevySurcharge;
  }
  const personalTaxSavedBySuper = Math.max(0, taxWithoutExtraSuper - householdTotalPersonalTax);
  const netTaxSavedByExtraSuper = personalTaxSavedBySuper - householdTaxOnSuper;

  const mlsRateWithoutCover = lookupMlsRate(householdIncomeForSurchargeTest, mlsTiers);
  const mlsWithoutHospitalCover = householdIncomeForSurchargeTest * mlsRateWithoutCover;
  const totalHospitalPremium = memberTax.reduce((s, m) => s + m.hospitalCoverPremium, 0);
  const netSavedByHospitalCover = allHaveHospitalCover ? mlsWithoutHospitalCover - totalHospitalPremium : 0;

  const optimization: OptimizationComparison = {
    taxWithoutExtraSuper,
    netTaxSavedByExtraSuper,
    mlsWithoutHospitalCover,
    netSavedByHospitalCover,
  };

  // --- 6. Portfolio & Multi-Year ETF Projection ---
  const currentHoldingsCostBasis = state.currentHoldings.reduce((s, h) => s + Math.max(0, h.costBasis), 0);
  const sumHoldingsCurrentValues = state.currentHoldings.reduce(
    (s, h) => s + Math.max(0, h.currentValue ?? h.costBasis),
    0
  );
  const currentHoldingsValue = state.portfolioPlan.useHoldingsSumForCurrentValue
    ? sumHoldingsCurrentValues
    : totalInvestmentsAsset;
  const currentHoldingsGainLoss = currentHoldingsValue - currentHoldingsCostBasis;
  const currentHoldingsGainLossPct =
    currentHoldingsCostBasis > 0 ? currentHoldingsGainLoss / currentHoldingsCostBasis : 0;

  const computedHoldings: ComputedHolding[] = state.currentHoldings.map((h) => ({
    ...h,
    shareOfCostBasis: currentHoldingsCostBasis > 0 ? Math.max(0, h.costBasis) / currentHoldingsCostBasis : 0,
  }));

  const cashLeftAboveEmergencyFund = totalCashInBank - lumpSum - emergencyFundTarget;

  const purchasesPerYear = Math.max(1, state.portfolioPlan.purchasesPerYear);
  const amountPerYear = Math.max(0, state.portfolioPlan.amountInvestedPerYear);
  const brokeragePerTrade = Math.max(0, state.portfolioPlan.brokeragePerTrade);

  const computedEtfs: ComputedEtfTarget[] = state.etfTargets.map((etf) => {
    const targetShareDecimal = Math.max(0, etf.targetSharePct) / 100;
    const amountPerPurchase = (amountPerYear / purchasesPerYear) * targetShareDecimal;
    const brokerage = amountPerPurchase > 0 ? brokeragePerTrade : 0;
    const investedAfterBrokerage = Math.max(0, amountPerPurchase - brokerage);
    const managementFeeDecimal = Math.max(0, etf.managementFeePct) / 100;
    const expectedReturnBeforeFeesDecimal = etf.expectedReturnBeforeFeesPct / 100;
    const expectedReturnAfterFeesDecimal = expectedReturnBeforeFeesDecimal - managementFeeDecimal;
    const growthRatePerPurchasePeriod =
      expectedReturnAfterFeesDecimal > -1
        ? Math.pow(1 + expectedReturnAfterFeesDecimal, 1 / purchasesPerYear) - 1
        : 0;
    const lumpSumSplit = lumpSum * targetShareDecimal;

    return {
      ...etf,
      targetShareDecimal,
      amountPerPurchase,
      brokerage,
      investedAfterBrokerage,
      managementFeeDecimal,
      expectedReturnBeforeFeesDecimal,
      expectedReturnAfterFeesDecimal,
      growthRatePerPurchasePeriod,
      lumpSumSplit,
    };
  });

  const etfTotalTargetSharePct = computedEtfs.reduce((s, e) => s + e.targetSharePct, 0);
  const etfTotalAmountPerPurchase = computedEtfs.reduce((s, e) => s + e.amountPerPurchase, 0);
  const etfTotalBrokeragePerPurchase = computedEtfs.reduce((s, e) => s + e.brokerage, 0);
  const etfTotalInvestedAfterBrokerage = computedEtfs.reduce((s, e) => s + e.investedAfterBrokerage, 0);
  const etfWeightedManagementFeeDecimal = computedEtfs.reduce(
    (s, e) => s + e.targetShareDecimal * e.managementFeeDecimal,
    0
  );
  const etfWeightedReturnBeforeFeesDecimal = computedEtfs.reduce(
    (s, e) => s + e.targetShareDecimal * e.expectedReturnBeforeFeesDecimal,
    0
  );
  const etfWeightedReturnAfterFeesDecimal = computedEtfs.reduce(
    (s, e) => s + e.targetShareDecimal * e.expectedReturnAfterFeesDecimal,
    0
  );
  const etfTotalLumpSum = computedEtfs.reduce((s, e) => s + e.lumpSumSplit, 0);

  // Projection over N years (default 10)
  const horizon = Math.max(1, Math.min(40, Math.round(state.portfolioPlan.projectionYears || 10)));
  const projection: ProjectionYearRow[] = [];

  // Year 0
  const year0EtfValues: Record<string, number> = {};
  for (const etf of computedEtfs) {
    year0EtfValues[etf.id] = etf.lumpSumSplit;
  }
  const year0Total = Object.values(year0EtfValues).reduce((s, v) => s + v, 0);
  projection.push({
    year: 0,
    yearEnding: state.portfolioPlan.firstPurchaseDate,
    paidInDuringYear: etfTotalLumpSum,
    etfValues: year0EtfValues,
    etfTotal: year0Total,
    totalPaidIn: etfTotalLumpSum,
    growth: year0Total - etfTotalLumpSum,
    etfShareOfAllInvestments:
      year0Total + currentHoldingsValue > 0 ? year0Total / (year0Total + currentHoldingsValue) : 0,
  });

  for (let yr = 1; yr <= horizon; yr++) {
    const prev = projection[yr - 1];
    const paidInDuringYear = etfTotalAmountPerPurchase * purchasesPerYear;
    const etfValues: Record<string, number> = {};

    for (const etf of computedEtfs) {
      const prevVal = prev.etfValues[etf.id] ?? 0;
      const grownLump = prevVal * (1 + etf.expectedReturnAfterFeesDecimal);
      const addedAnnuity = futureValueAnnuity(
        etf.growthRatePerPurchasePeriod,
        purchasesPerYear,
        etf.investedAfterBrokerage
      );
      etfValues[etf.id] = grownLump + addedAnnuity;
    }

    const etfTotal = Object.values(etfValues).reduce((s, v) => s + v, 0);
    const totalPaidIn = prev.totalPaidIn + paidInDuringYear;
    const growth = etfTotal - totalPaidIn;
    const etfShareOfAllInvestments =
      etfTotal + currentHoldingsValue > 0 ? etfTotal / (etfTotal + currentHoldingsValue) : 0;

    projection.push({
      year: yr,
      yearEnding: addMonthsMinusOneDay(state.portfolioPlan.firstPurchaseDate, 12 * yr),
      paidInDuringYear,
      etfValues,
      etfTotal,
      totalPaidIn,
      growth,
      etfShareOfAllInvestments,
    });
  }

  return {
    taxBrackets,
    totalCashInBank,
    totalSuper,
    totalInvestmentsAsset,
    totalAssets,
    totalLiabilities,
    netWorth,
    debtToAssetRatio,
    bankAllocations,
    bankAggregates,
    totalBankAllocated,
    totalGuaranteedCash,
    totalNotGuaranteedCash,
    cashNotYetSplitByBank,
    totalSalariesYearly,
    savingsInterestYearly,
    savingsInterestMonthly,
    lumpSumForegoneDays,
    lumpSumForegoneInterest,
    customIncomesYearly,
    totalIncomeYearly,
    totalIncomeMonthly,
    totalSpendingMonthly,
    totalSpendingYearly,
    spendingPerFortnight,
    spendingPerWeek,
    spendingByCategory,
    emergencyFundTarget,
    afterTaxInterestRate,
    applicableMarginalRate,
    deductionsByPerson,
    totalClaimableDeductionsHousehold,
    unallocatedDeductions,
    memberTax,
    householdGrossIncome,
    householdTaxableIncome,
    householdIncomeTax,
    householdMedicareLevy,
    householdIncomeForSurchargeTest,
    householdSurchargeRate,
    householdMedicareLevySurcharge,
    householdTotalPersonalTax,
    householdExtraSuper,
    householdTaxOnSuper,
    householdNetExtraSuper,
    householdTakeHomeIncome,
    surplusPerYear,
    surplusPerMonth,
    cashSavingsRate,
    totalWealthSavingsRate,
    optimization,
    currentHoldingsValue,
    currentHoldingsCostBasis,
    currentHoldingsGainLoss,
    currentHoldingsGainLossPct,
    computedHoldings,
    cashLeftAboveEmergencyFund,
    computedEtfs,
    etfTotalTargetSharePct,
    etfTotalAmountPerPurchase,
    etfTotalBrokeragePerPurchase,
    etfTotalInvestedAfterBrokerage,
    etfWeightedManagementFeeDecimal,
    etfWeightedReturnBeforeFeesDecimal,
    etfWeightedReturnAfterFeesDecimal,
    etfTotalLumpSum,
    projection,
  };
}
