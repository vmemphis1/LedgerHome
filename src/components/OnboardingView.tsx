import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowRight,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import type { HouseholdState } from '../types/finance';
import { createBlankHousehold } from '../data/presets';
import { importHouseholdFromWorkbook, parseHouseholdJson } from '../utils/importExport';
import { Button, Card, FieldLabel, inputClass } from './ui/Primitives';

interface OnboardingViewProps {
  onCreateWorkspace: (state: HouseholdState) => void;
  onCancel?: () => void;
}

export function OnboardingView({ onCreateWorkspace, onCancel }: OnboardingViewProps) {
  const [mode, setMode] = useState<'choose' | 'scratch'>('choose');
  const [householdName, setHouseholdName] = useState('My Household');
  const [financialYear, setFinancialYear] = useState('2026–27');
  const [currencySymbol, setCurrencySymbol] = useState('$');
  const [members, setMembers] = useState<Array<{ name: string; salary: string }>>([
    { name: 'Me', salary: '' },
  ]);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const imported = parseHouseholdJson(text);
        onCreateWorkspace(imported);
      } else if (/\.xlsx?$/i.test(file.name)) {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const imported = importHouseholdFromWorkbook(wb, file.name);
        onCreateWorkspace(imported);
      } else {
        setImportError('Please select a .xlsx Excel workbook or .json backup file.');
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Could not parse the selected file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleStartScratch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedMembers = members
      .filter((m) => m.name.trim().length > 0)
      .map((m) => ({
        name: m.name.trim(),
        salaryYearly: Math.max(0, Number(m.salary) || 0),
      }));

    const ws = createBlankHousehold(
      householdName.trim() || 'My Household',
      cleanedMembers
    );
    ws.rates.financialYear = financialYear.trim() || '2026–27';
    ws.rates.currencySymbol = currencySymbol.trim() || '$';
    const fyStartMatch = ws.rates.financialYear.match(/^(\d{4})/);
    if (fyStartMatch) {
      const yr = Number(fyStartMatch[1]);
      ws.rates.fyStartDate = `${yr}-07-01`;
      ws.rates.fyEndDate = `${yr + 1}-06-30`;
    }
    onCreateWorkspace(ws);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f7f9] px-4 py-12 dark:bg-[#0b1120]">
      <div className="w-full max-w-2xl">
        <div className="mb-10 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-lg shadow-teal-700/20 dark:bg-teal-600">
            <Wallet className="h-5 w-5" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            LedgerHome
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Private, local-first household budgeting, tax, balance sheet, and ETF planning.
          </p>
        </div>

        {mode === 'choose' ? (
          <>
            <div className="grid gap-5 sm:grid-cols-2">
              <Card className="flex flex-col justify-between transition-all hover:border-teal-600/50 hover:shadow-md">
                <div>
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                    <Plus className="h-5 w-5" />
                  </div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Start from Scratch
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Set up a blank household workspace with your own members, income, expenses, and
                    goals.
                  </p>
                </div>
                <Button className="mt-6 w-full" onClick={() => setMode('scratch')}>
                  Create household
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Card>

              <Card className="flex flex-col justify-between transition-all hover:border-amber-500/50 hover:shadow-md">
                <div>
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    <FileSpreadsheet className="h-5 w-5" />
                  </div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Import File
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Import an <span className="font-medium">.xlsx</span> workbook or{' '}
                    <span className="font-medium">.json</span> backup stored locally in your
                    browser.
                  </p>
                </div>
                <div className="mt-6">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4" />
                    Choose file
                  </Button>
                </div>
              </Card>
            </div>

            {importError && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-xs text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300">
                {importError}
              </div>
            )}

            {onCancel && (
              <div className="mt-6 text-center">
                <Button variant="ghost" onClick={onCancel}>
                  Back to current workspace
                </Button>
              </div>
            )}
          </>
        ) : (
          <Card className="mx-auto max-w-xl">
            <form onSubmit={handleStartScratch} className="space-y-5">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                New Household
              </h2>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <FieldLabel label="Household name">
                    <input
                      type="text"
                      value={householdName}
                      onChange={(e) => setHouseholdName(e.target.value)}
                      placeholder="e.g. My Household"
                      className={inputClass}
                      required
                    />
                  </FieldLabel>
                </div>
                <div>
                  <FieldLabel label="Financial year">
                    <input
                      type="text"
                      value={financialYear}
                      onChange={(e) => setFinancialYear(e.target.value)}
                      placeholder="2026–27"
                      className={inputClass}
                    />
                  </FieldLabel>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Members
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setMembers([...members, { name: '', salary: '' }])}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add person
                  </Button>
                </div>
                <div className="space-y-2.5">
                  {members.map((m, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={m.name}
                        onChange={(e) => {
                          const next = [...members];
                          next[idx] = { ...next[idx], name: e.target.value };
                          setMembers(next);
                        }}
                        placeholder={`Person ${idx + 1}`}
                        className={inputClass}
                      />
                      <div className="relative w-44 shrink-0">
                        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs text-slate-400">
                          {currencySymbol}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="100"
                          value={m.salary}
                          onChange={(e) => {
                            const next = [...members];
                            next[idx] = { ...next[idx], salary: e.target.value };
                            setMembers(next);
                          }}
                          placeholder="Annual salary"
                          className={`${inputClass} pl-7 tabular-nums`}
                        />
                      </div>
                      {members.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setMembers(members.filter((_, i) => i !== idx))}
                          aria-label="Remove person"
                          className="cursor-pointer rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="max-w-44">
                <FieldLabel label="Currency symbol">
                  <input
                    type="text"
                    value={currencySymbol}
                    onChange={(e) => setCurrencySymbol(e.target.value)}
                    maxLength={4}
                    className={inputClass}
                  />
                </FieldLabel>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
                <Button type="button" variant="ghost" onClick={() => setMode('choose')}>
                  Back
                </Button>
                <Button type="submit" size="lg">
                  Launch workspace
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}
