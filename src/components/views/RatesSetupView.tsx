import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Copy,
  Download,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ComputedHouseholdMetrics, HouseholdState } from '../../types/finance';
import {
  createBlankHousehold,
  createDefaultRates2026_27,
  MEMBER_PALETTE,
  uid,
} from '../../data/presets';
import {
  exportHouseholdJson,
  exportHouseholdXlsx,
  importHouseholdFromWorkbook,
  parseHouseholdJson,
} from '../../utils/importExport';
import { formatCurrency } from '../../utils/format';
import { Button, Card, FieldLabel, inputClass, PageHeader } from '../ui/Primitives';

interface RatesSetupViewProps {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onUpdateState: (updater: (prev: HouseholdState) => HouseholdState) => void;
  onCreateWorkspace: (ws: HouseholdState) => void;
  onDeleteWorkspace?: () => void;
  canDeleteWorkspace: boolean;
}

export function RatesSetupView({
  state,
  metrics,
  onUpdateState,
  onCreateWorkspace,
  onDeleteWorkspace,
  canDeleteWorkspace,
}: RatesSetupViewProps) {
  const sym = state.rates.currencySymbol;
  const fmt = (v: number) => formatCurrency(v, { symbol: sym });
  const fileRef = useRef<HTMLInputElement>(null);
  const [importMessage, setImportMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const updateRates = (patch: Partial<HouseholdState['rates']>) => {
    onUpdateState((prev) => ({
      ...prev,
      rates: { ...prev.rates, ...patch },
    }));
  };

  const addMember = () => {
    onUpdateState((prev) => {
      const idx = prev.members.length;
      const equal = Number((100 / (idx + 1)).toFixed(2));
      return {
        ...prev,
        members: [
          ...prev.members.map((m) => ({ ...m, savingsInterestSharePct: equal })),
          {
            id: uid('mem'),
            name: `Person ${idx + 1}`,
            color: MEMBER_PALETTE[idx % MEMBER_PALETTE.length],
            salaryYearly: 0,
            savingsInterestSharePct: equal,
            otherDeductions: 0,
            extraSuperMode: 'custom',
            customExtraSuper: 0,
            hasPrivateHospitalCover: false,
            hospitalCoverPremiumYearly: 0,
          },
        ],
      };
    });
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMessage(null);
    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const ws = parseHouseholdJson(await file.text());
        onCreateWorkspace(ws);
        setImportMessage({ type: 'ok', text: `Imported JSON workspace "${ws.name}".` });
      } else if (/\.xlsx?$/i.test(file.name)) {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const ws = importHouseholdFromWorkbook(wb, file.name);
        onCreateWorkspace(ws);
        setImportMessage({ type: 'ok', text: `Imported Excel workbook "${ws.name}".` });
      } else {
        setImportMessage({ type: 'err', text: 'Unsupported file format. Please choose .xlsx or .json.' });
      }
    } catch (err) {
      setImportMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to import file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleDuplicate = () => {
    const now = new Date().toISOString();
    const copy: HouseholdState = {
      ...JSON.parse(JSON.stringify(state)),
      id: uid('hh'),
      name: `${state.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    onCreateWorkspace(copy);
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Rates & Setup" />

      {/* Household Profile & Members */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">
            Household Profile
          </h2>
          <div className="space-y-4">
            <FieldLabel label="Household Name">
              <input
                type="text"
                value={state.name}
                onChange={(e) => onUpdateState((prev) => ({ ...prev, name: e.target.value }))}
                className={inputClass}
              />
            </FieldLabel>
            <div className="grid gap-3 sm:grid-cols-3">
              <FieldLabel label="Financial Year">
                <input
                  type="text"
                  value={state.rates.financialYear}
                  onChange={(e) => updateRates({ financialYear: e.target.value })}
                  className={inputClass}
                />
              </FieldLabel>
              <FieldLabel label="FY Start Date">
                <input
                  type="date"
                  value={state.rates.fyStartDate}
                  onChange={(e) => updateRates({ fyStartDate: e.target.value })}
                  className={inputClass}
                />
              </FieldLabel>
              <FieldLabel label="FY End Date">
                <input
                  type="date"
                  value={state.rates.fyEndDate}
                  onChange={(e) => updateRates({ fyEndDate: e.target.value })}
                  className={inputClass}
                />
              </FieldLabel>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldLabel label="Currency Code">
                <input
                  type="text"
                  value={state.rates.currency}
                  onChange={(e) => updateRates({ currency: e.target.value.toUpperCase() })}
                  className={inputClass}
                />
              </FieldLabel>
              <FieldLabel label="Currency Symbol">
                <input
                  type="text"
                  value={state.rates.currencySymbol}
                  onChange={(e) => updateRates({ currencySymbol: e.target.value })}
                  maxLength={4}
                  className={inputClass}
                />
              </FieldLabel>
            </div>
          </div>
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Members ({state.members.length})
            </h2>
            <Button size="sm" onClick={addMember}>
              <Plus className="h-3.5 w-3.5" />
              Add Member
            </Button>
          </div>

          {state.members.length > 0 ? (
            <div className="space-y-2.5">
              {state.members.map((member) => (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-800/30"
                >
                  <input
                    type="color"
                    value={member.color}
                    onChange={(e) =>
                      onUpdateState((prev) => ({
                        ...prev,
                        members: prev.members.map((m) =>
                          m.id === member.id ? { ...m, color: e.target.value } : m
                        ),
                      }))
                    }
                    className="h-8 w-8 cursor-pointer rounded-lg border-0 bg-transparent"
                    aria-label={`${member.name} color`}
                  />
                  <input
                    type="text"
                    value={member.name}
                    onChange={(e) =>
                      onUpdateState((prev) => ({
                        ...prev,
                        members: prev.members.map((m) =>
                          m.id === member.id ? { ...m, name: e.target.value } : m
                        ),
                      }))
                    }
                    className={`${inputClass} min-w-[120px] flex-1`}
                    placeholder="Member name"
                  />
                  <div className="w-36">
                    <input
                      type="number"
                      min="0"
                      step="500"
                      value={member.salaryYearly}
                      onChange={(e) =>
                        onUpdateState((prev) => ({
                          ...prev,
                          members: prev.members.map((m) =>
                            m.id === member.id
                              ? { ...m, salaryYearly: Math.max(0, Number(e.target.value) || 0) }
                              : m
                          ),
                        }))
                      }
                      className={`${inputClass} tabular-nums`}
                      placeholder="Annual salary"
                      title="Annual salary"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateState((prev) => ({
                        ...prev,
                        members: prev.members.filter((m) => m.id !== member.id),
                      }))
                    }
                    aria-label={`Remove ${member.name}`}
                    className="cursor-pointer rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-slate-50 py-6 text-center text-xs text-slate-500 dark:bg-slate-800/40 dark:text-slate-400">
              No members yet.
            </p>
          )}
        </Card>
      </div>

      {/* Workspaces & Backups */}
      <Card>
        <h2 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">
          Workspaces &amp; Backups
        </h2>

        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" onClick={() => exportHouseholdXlsx(state)}>
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel (.xlsx)
          </Button>
          <Button variant="secondary" onClick={() => exportHouseholdJson(state)}>
            <Download className="h-4 w-4" />
            Export JSON
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.json"
            onChange={handleFileImport}
            className="hidden"
          />
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" />
            Import .xlsx / .json
          </Button>
          <Button variant="secondary" onClick={handleDuplicate}>
            <Copy className="h-4 w-4" />
            Duplicate Scenario
          </Button>
          <Button
            variant="secondary"
            onClick={() => onCreateWorkspace(createBlankHousehold('New Household'))}
          >
            <Plus className="h-4 w-4" />
            New Blank Household
          </Button>
          {canDeleteWorkspace && onDeleteWorkspace && (
            <Button variant="danger" onClick={onDeleteWorkspace}>
              <Trash2 className="h-4 w-4" />
              Delete Workspace
            </Button>
          )}
        </div>

        {importMessage && (
          <div
            className={`mt-3 rounded-xl px-4 py-2.5 text-xs font-medium ${
              importMessage.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
            }`}
          >
            {importMessage.text}
          </div>
        )}
      </Card>

      {/* Tax Brackets & Statutory Rates */}
      <Card>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Tax &amp; Super Rates ({state.rates.financialYear})
          </h2>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => updateRates(createDefaultRates2026_27())}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Defaults
          </Button>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          {/* Income tax brackets */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                Income Tax Brackets
              </h3>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  updateRates({
                    taxBrackets: [
                      ...state.rates.taxBrackets,
                      {
                        id: uid('tb'),
                        threshold:
                          (state.rates.taxBrackets[state.rates.taxBrackets.length - 1]?.threshold ??
                            0) + 50000,
                        rate: 0.45,
                      },
                    ],
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add bracket
              </Button>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-3 py-2 font-semibold text-slate-500">Income over ({sym})</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-500">Base tax</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-500">Rate (%)</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                  {metrics.taxBrackets.map((b) => (
                    <tr key={b.id}>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="0"
                          step="100"
                          value={b.threshold}
                          onChange={(e) =>
                            updateRates({
                              taxBrackets: state.rates.taxBrackets.map((x) =>
                                x.id === b.id
                                  ? { ...x, threshold: Math.max(0, Number(e.target.value) || 0) }
                                  : x
                              ),
                            })
                          }
                          className="w-28 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </td>
                      <td className="px-3 py-2 text-right text-slate-500">{fmt(b.baseTax)}</td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={Number((b.rate * 100).toFixed(2))}
                          onChange={(e) =>
                            updateRates({
                              taxBrackets: state.rates.taxBrackets.map((x) =>
                                x.id === b.id
                                  ? { ...x, rate: Math.max(0, (Number(e.target.value) || 0) / 100) }
                                  : x
                              ),
                            })
                          }
                          className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        {state.rates.taxBrackets.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateRates({
                                taxBrackets: state.rates.taxBrackets.filter((x) => x.id !== b.id),
                              })
                            }
                            aria-label="Delete bracket"
                            className="cursor-pointer rounded p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Other statutory rates */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              Statutory &amp; Guarantee Rates
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldLabel label="Medicare levy (%)">
                <input
                  type="number"
                  min="0"
                  max="20"
                  step="0.1"
                  value={Number((state.rates.medicareLevyRate * 100).toFixed(2))}
                  onChange={(e) =>
                    updateRates({ medicareLevyRate: Math.max(0, (Number(e.target.value) || 0) / 100) })
                  }
                  className={`${inputClass} tabular-nums`}
                />
              </FieldLabel>
              <FieldLabel label="Super guarantee (%)">
                <input
                  type="number"
                  min="0"
                  max="30"
                  step="0.5"
                  value={Number((state.rates.superGuaranteeRate * 100).toFixed(2))}
                  onChange={(e) =>
                    updateRates({
                      superGuaranteeRate: Math.max(0, (Number(e.target.value) || 0) / 100),
                    })
                  }
                  className={`${inputClass} tabular-nums`}
                />
              </FieldLabel>
              <FieldLabel label={`Concessional super cap (${sym})`}>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={state.rates.concessionalSuperCap}
                  onChange={(e) =>
                    updateRates({ concessionalSuperCap: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className={`${inputClass} tabular-nums`}
                />
              </FieldLabel>
              <FieldLabel label="Tax on super contributions (%)">
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  value={Number((state.rates.superContributionsTaxRate * 100).toFixed(2))}
                  onChange={(e) =>
                    updateRates({
                      superContributionsTaxRate: Math.max(0, (Number(e.target.value) || 0) / 100),
                    })
                  }
                  className={`${inputClass} tabular-nums`}
                />
              </FieldLabel>
              <FieldLabel label={`Deposit guarantee / person (${sym})`}>
                <input
                  type="number"
                  min="0"
                  step="10000"
                  value={state.rates.depositGuaranteeLimitPerPerson}
                  onChange={(e) =>
                    updateRates({
                      depositGuaranteeLimitPerPerson: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${inputClass} tabular-nums`}
                />
              </FieldLabel>
              <FieldLabel label={`Unused cap balance limit (${sym})`}>
                <input
                  type="number"
                  min="0"
                  step="10000"
                  value={state.rates.superUnusedCapBalanceLimit}
                  onChange={(e) =>
                    updateRates({
                      superUnusedCapBalanceLimit: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${inputClass} tabular-nums`}
                />
              </FieldLabel>
              <FieldLabel label={`Standard work deduction floor (${sym})`}>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={state.rates.standardWorkDeductionFloor}
                  onChange={(e) =>
                    updateRates({
                      standardWorkDeductionFloor: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${inputClass} tabular-nums`}
                />
              </FieldLabel>
              <div className="flex items-end">
                <label className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={state.rates.useStandardWorkDeductionFloor}
                    onChange={(e) =>
                      updateRates({ useStandardWorkDeductionFloor: e.target.checked })
                    }
                    className="h-4 w-4 rounded accent-teal-700"
                  />
                  Apply standard deduction floor
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Medicare Levy Surcharge Tiers */}
        <div className="mt-6 grid gap-6 border-t border-slate-100 pt-6 xl:grid-cols-2 dark:border-slate-800">
          {(
            [
              ['mlsFamilyTiers', 'Medicare Levy Surcharge — Family'],
              ['mlsSingleTiers', 'Medicare Levy Surcharge — Single'],
            ] as const
          ).map(([field, title]) => (
            <div key={field}>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                  {title}
                </h3>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    updateRates({
                      [field]: [
                        ...state.rates[field],
                        { id: uid('mls'), threshold: 350000, rate: 0.015 },
                      ],
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add tier
                </Button>
              </div>
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/50">
                    <tr>
                      <th className="px-3 py-2 font-semibold text-slate-500">Income over ({sym})</th>
                      <th className="px-3 py-2 text-right font-semibold text-slate-500">
                        Surcharge (%)
                      </th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                    {state.rates[field].map((tier) => (
                      <tr key={tier.id}>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min="0"
                            step="1000"
                            value={tier.threshold}
                            onChange={(e) =>
                              updateRates({
                                [field]: state.rates[field].map((t) =>
                                  t.id === tier.id
                                    ? { ...t, threshold: Math.max(0, Number(e.target.value) || 0) }
                                    : t
                                ),
                              })
                            }
                            className="w-32 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            max="10"
                            step="0.05"
                            value={Number((tier.rate * 100).toFixed(2))}
                            onChange={(e) =>
                              updateRates({
                                [field]: state.rates[field].map((t) =>
                                  t.id === tier.id
                                    ? { ...t, rate: Math.max(0, (Number(e.target.value) || 0) / 100) }
                                    : t
                                ),
                              })
                            }
                            className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right text-xs dark:border-slate-700 dark:bg-slate-800"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          {state.rates[field].length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateRates({
                                  [field]: state.rates[field].filter((t) => t.id !== tier.id),
                                })
                              }
                              aria-label="Delete tier"
                              className="cursor-pointer rounded p-1 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
