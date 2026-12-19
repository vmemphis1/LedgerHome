import {
  Plus,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { ComputedHouseholdMetrics, HouseholdMember, HouseholdState } from '../../types/finance';
import { MEMBER_PALETTE, uid } from '../../data/presets';
import { formatCurrency, formatPercent } from '../../utils/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Select,
  FieldLabel,
  inputClass,
  NumberField,
  PageHeader,
} from '../ui/Primitives';
import type { NavTab } from './OverviewView';

interface TaxViewProps {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onUpdateState: (updater: (prev: HouseholdState) => HouseholdState) => void;
  onNavigate: (tab: NavTab) => void;
}

export function TaxView({ state, metrics, onUpdateState, onNavigate }: TaxViewProps) {
  const sym = state.rates.currencySymbol;
  const fmt = (v: number) => formatCurrency(v, { symbol: sym });

  const updateMember = (id: string, patch: Partial<HouseholdMember>) => {
    onUpdateState((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const splitInterestEvenly = () => {
    if (state.members.length === 0) return;
    const share = Number((100 / state.members.length).toFixed(2));
    onUpdateState((prev) => ({
      ...prev,
      members: prev.members.map((m) => ({ ...m, savingsInterestSharePct: share })),
    }));
  };

  const quickAddMember = () => {
    onUpdateState((prev) => {
      const idx = prev.members.length;
      const equalShare = Number((100 / (idx + 1)).toFixed(2));
      const newMember: HouseholdMember = {
        id: uid('mem'),
        name: `Person ${idx + 1}`,
        color: MEMBER_PALETTE[idx % MEMBER_PALETTE.length],
        salaryYearly: 0,
        savingsInterestSharePct: equalShare,
        extraSuperMode: 'auto_cap',
        customExtraSuper: 0,
        hasPrivateHospitalCover: false,
        hospitalCoverPremiumYearly: 0,
      };
      return {
        ...prev,
        members: [...prev.members.map((m) => ({ ...m, savingsInterestSharePct: equalShare })), newMember],
      };
    });
  };

  const allHaveCover =
    state.members.length > 0 && state.members.every((m) => m.hasPrivateHospitalCover);

  const showSuperCallout = metrics.optimization.netTaxSavedByExtraSuper > 0;
  const showMlsCallout =
    metrics.householdMedicareLevySurcharge > 0 ||
    (allHaveCover && metrics.optimization.netSavedByHospitalCover > 0);

  return (
    <div className="space-y-8">
      <PageHeader
        title={`Tax & Super · ${state.rates.financialYear}`}
        actions={
          <>
            {state.members.length > 1 && (
              <Button variant="secondary" size="sm" onClick={splitInterestEvenly}>
                <Scale className="h-3.5 w-3.5" />
                Split Interest Evenly
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => onNavigate('rates')}>
              Edit Rates
            </Button>
            <Button size="sm" onClick={quickAddMember}>
              <Plus className="h-3.5 w-3.5" />
              Add Member
            </Button>
          </>
        }
      />

      {state.members.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No household members added yet"
            action={
              <Button onClick={quickAddMember}>
                <Plus className="h-4 w-4" />
                Add first member
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          {(showSuperCallout || showMlsCallout) && (
            <div className="grid gap-4 md:grid-cols-2">
              {showSuperCallout && (
                <Card className="border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-800/50 dark:bg-emerald-950/20">
                  <div className="flex items-start gap-3">
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      Extra super contributions of{' '}
                      <strong className="tabular-nums">{fmt(metrics.householdExtraSuper)}</strong>{' '}
                      save{' '}
                      <strong className="text-emerald-700 tabular-nums dark:text-emerald-400">
                        {fmt(metrics.optimization.netTaxSavedByExtraSuper)}
                      </strong>{' '}
                      net tax per year.
                    </p>
                  </div>
                </Card>
              )}

              {showMlsCallout && (
                <Card
                  className={
                    metrics.householdMedicareLevySurcharge > 0
                      ? 'border-amber-200/80 bg-amber-50/40 dark:border-amber-800/50 dark:bg-amber-950/20'
                      : 'border-teal-200/80 bg-teal-50/40 dark:border-teal-800/50 dark:bg-teal-950/20'
                  }
                >
                  <div className="flex items-start gap-3">
                    {metrics.householdMedicareLevySurcharge > 0 ? (
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                    )}
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {metrics.householdMedicareLevySurcharge > 0 ? (
                        <>
                          Medicare Levy Surcharge of{' '}
                          <strong className="text-rose-600 tabular-nums dark:text-rose-400">
                            {fmt(metrics.householdMedicareLevySurcharge)}
                          </strong>{' '}
                          ({formatPercent(metrics.householdSurchargeRate, 2)}) applies without
                          private hospital cover.
                        </>
                      ) : (
                        <>
                          Private hospital cover avoids{' '}
                          <strong className="text-teal-700 tabular-nums dark:text-teal-400">
                            {fmt(metrics.optimization.mlsWithoutHospitalCover)}
                          </strong>{' '}
                          in MLS (net saving:{' '}
                          <strong className="tabular-nums">
                            {fmt(metrics.optimization.netSavedByHospitalCover)}
                          </strong>
                          ).
                        </>
                      )}
                    </p>
                  </div>
                </Card>
              )}
            </div>
          )}

          {/* Per-Member Interactive Cards */}
          <div className="grid gap-5 lg:grid-cols-2">
            {state.members.map((member) => {
              const mt = metrics.memberTax.find((x) => x.memberId === member.id)!;
              return (
                <Card key={member.id}>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-xl text-xs font-bold text-white"
                        style={{ backgroundColor: member.color }}
                      >
                        {member.name.slice(0, 2).toUpperCase()}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {member.name}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="slate">
                        Marginal {formatPercent(mt.marginalTaxRate, 0)} · Effective{' '}
                        {formatPercent(mt.effectiveTaxRate, 1)}
                      </Badge>
                    </div>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <FieldLabel label={`Annual salary (${sym})`}>
                      <NumberField
                        min="0"
                        step="0.01"
                        value={Math.round(member.salaryYearly * 100) / 100}
                        onChange={e => updateMember(member.id, {
                          salaryYearly: Math.max(0, Number(e.target.value) || 0),
                        })}
                        className={`${inputClass} tabular-nums`}
                      />
                    </FieldLabel>

                    <FieldLabel label="Savings Interest Share (%)">
                      <NumberField
                        min="0"
                        max="100"
                        step="5"
                        value={member.savingsInterestSharePct}
                        onChange={(e) =>
                          updateMember(member.id, {
                            savingsInterestSharePct: Math.max(
                              0,
                              Math.min(100, Number(e.target.value) || 0)
                            ),
                          })
                        }
                        className={`${inputClass} tabular-nums`}
                      />
                    </FieldLabel>

                    <FieldLabel label="Extra Super Strategy">
                      <Select
                        value={member.extraSuperMode}
                        onChange={(e) =>
                          updateMember(member.id, {
                            extraSuperMode: e.target.value as 'auto_cap' | 'custom',
                          })
                        }
                        className={inputClass}
                      >
                        <option value="auto_cap">
                          Auto-fill cap ({fmt(mt.maxExtraConcessionalSuper)})
                        </option>
                        <option value="custom">Custom amount</option>
                      </Select>
                    </FieldLabel>

                    {member.extraSuperMode === 'custom' && (
                      <FieldLabel label={`Custom Extra Super (${sym})`}>
                        <NumberField
                          min="0"
                          step="500"
                          value={member.customExtraSuper}
                          onChange={(e) =>
                            updateMember(member.id, {
                              customExtraSuper: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={`${inputClass} tabular-nums`}
                        />
                      </FieldLabel>
                    )}

                    <FieldLabel label={`Hospital Cover (${sym}/yr)`}>
                      <NumberField
                        min="0"
                        step="50"
                        value={member.hospitalCoverPremiumYearly}
                        onChange={(e) =>
                          updateMember(member.id, {
                            hospitalCoverPremiumYearly: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`${inputClass} tabular-nums`}
                      />
                    </FieldLabel>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={member.hasPrivateHospitalCover}
                        onChange={(e) =>
                          updateMember(member.id, { hasPrivateHospitalCover: e.target.checked })
                        }
                        className="h-4 w-4 rounded accent-teal-700"
                      />
                      Private Hospital Cover
                    </label>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Complete Tax Breakdown Table */}
          <Card padding={false}>
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Tax &amp; Cash Flow Breakdown
              </h2>
              <Button size="sm" variant="ghost" onClick={() => onNavigate('deductions')}>
                Edit Deductions →
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                    <th className="px-6 py-3">Item</th>
                    {metrics.memberTax.map((mt) => (
                      <th key={mt.memberId} className="px-4 py-3 text-right">
                        {mt.name}
                      </th>
                    ))}
                    <th className="px-6 py-3 text-right">Household</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">Salary</td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right">
                        {fmt(mt.salary)}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right font-semibold">
                      {fmt(metrics.totalSalariesYearly)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">
                      Savings interest share
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right text-slate-500">
                        {formatPercent(mt.savingsInterestShare)}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right text-slate-500">100.0%</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">
                      Interest from savings
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right">
                        {fmt(mt.savingsInterest)}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right font-semibold">
                      {fmt(metrics.savingsInterestYearly)}
                    </td>
                  </tr>
                  {metrics.customIncomesYearly > 0 && (
                    <tr>
                      <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">
                        Other taxable income
                      </td>
                      {metrics.memberTax.map((mt) => (
                        <td key={mt.memberId} className="px-4 py-2.5 text-right">
                          {fmt(mt.otherTaxableIncome)}
                        </td>
                      ))}
                      <td className="px-6 py-2.5 text-right font-semibold">
                        {fmt(metrics.memberTax.reduce((s, x) => s + x.otherTaxableIncome, 0))}
                      </td>
                    </tr>
                  )}
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">Deductions</td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right">
                        {formatCurrency(mt.workRelatedDeductions, { symbol: sym, decimals: 2 })}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right font-semibold">
                      {formatCurrency(metrics.householdDeductions, { symbol: sym, decimals: 2 })}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">
                      Extra super contributions
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right text-amber-700 dark:text-amber-400">
                        {fmt(mt.extraSuperContributions)}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right font-semibold text-amber-700 dark:text-amber-400">
                      {fmt(metrics.householdExtraSuper)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">
                      Private hospital cover
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right">
                        <Badge tone={mt.hasPrivateHospitalCover ? 'emerald' : 'rose'}>
                          {mt.hasPrivateHospitalCover ? 'Yes' : 'No'}
                        </Badge>
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right text-xs text-slate-400">
                      {allHaveCover ? 'Covered' : 'MLS active'}
                    </td>
                  </tr>

                  <tr className="border-t-2 border-slate-200 font-semibold dark:border-slate-700">
                    <td className="px-6 py-2.5 text-slate-900 dark:text-white">Taxable income</td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right">
                        {fmt(mt.taxableIncome)}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right">{fmt(metrics.householdTaxableIncome)}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">Income tax</td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right">
                        {fmt(mt.incomeTax)}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right">{fmt(metrics.householdIncomeTax)}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">
                      Medicare levy ({formatPercent(state.rates.medicareLevyRate, 1)})
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right">
                        {fmt(mt.medicareLevy)}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right">{fmt(metrics.householdMedicareLevy)}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">
                      Income for surcharge test
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right text-slate-500">
                        {fmt(mt.incomeForSurchargeTest)}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right text-slate-500">
                      {fmt(metrics.householdIncomeForSurchargeTest)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">
                      Medicare levy surcharge ({formatPercent(metrics.householdSurchargeRate, 2)})
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right">
                        {mt.medicareLevySurcharge > 0 ? fmt(mt.medicareLevySurcharge) : '—'}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right">
                      {metrics.householdMedicareLevySurcharge > 0
                        ? fmt(metrics.householdMedicareLevySurcharge)
                        : '—'}
                    </td>
                  </tr>
                  <tr className="bg-rose-50/40 font-bold dark:bg-rose-500/5">
                    <td className="px-6 py-3 text-rose-800 dark:text-rose-300">
                      Total personal tax
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td
                        key={mt.memberId}
                        className="px-4 py-3 text-right text-rose-700 dark:text-rose-300"
                      >
                        {fmt(mt.totalPersonalTax)}
                      </td>
                    ))}
                    <td className="px-6 py-3 text-right text-rose-700 dark:text-rose-300">
                      {fmt(metrics.householdTotalPersonalTax)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">
                      Tax on super ({formatPercent(state.rates.superContributionsTaxRate, 0)})
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right text-slate-500">
                        {fmt(mt.taxOnSuperContributions)}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right text-slate-500">
                      {fmt(metrics.householdTaxOnSuper)}
                    </td>
                  </tr>

                  <tr className="border-t-2 border-slate-200 font-semibold dark:border-slate-700">
                    <td className="px-6 py-2.5 text-slate-900 dark:text-white">Take-home income</td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right">
                        {fmt(mt.takeHomeIncome)}
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right">{fmt(metrics.householdTakeHomeIncome)}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-300">
                      Household spending
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} className="px-4 py-2.5 text-right text-slate-300">
                        —
                      </td>
                    ))}
                    <td className="px-6 py-2.5 text-right text-rose-600 dark:text-rose-400">
                      -{fmt(metrics.totalSpendingYearly)}
                    </td>
                  </tr>
                  <tr className="bg-teal-50/50 font-bold dark:bg-teal-500/10">
                    <td className="px-6 py-3 text-teal-900 dark:text-teal-200">Surplus per year</td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} />
                    ))}
                    <td className="px-6 py-3 text-right text-teal-800 dark:text-teal-300">
                      {fmt(metrics.surplusPerYear)}
                    </td>
                  </tr>
                  <tr className="bg-teal-50/30 font-semibold dark:bg-teal-500/5">
                    <td className="px-6 py-2.5 text-teal-900 dark:text-teal-200">
                      Surplus per month
                    </td>
                    {metrics.memberTax.map((mt) => (
                      <td key={mt.memberId} />
                    ))}
                    <td className="px-6 py-2.5 text-right text-teal-800 dark:text-teal-300">
                      {fmt(metrics.surplusPerMonth)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
