import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { HouseholdState } from '../types/finance';
import { createBlankHousehold } from '../data/presets';
import { importHouseholdFile } from '../utils/importExport';
import { Button, Card, FieldLabel, inputClass } from './ui/Primitives';

interface OnboardingViewProps {
  onCreateWorkspace: (state: HouseholdState) => void;
}

export function OnboardingView({ onCreateWorkspace }: OnboardingViewProps) {
  const [householdName, setHouseholdName] = useState('My finances');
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
      onCreateWorkspace(await importHouseholdFile(file));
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
      householdName.trim() || 'My finances',
      cleanedMembers
    );
    ws.rates.currencySymbol = currencySymbol.trim() || '$';
    onCreateWorkspace(ws);
  };

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-100">
      <header className="masthead">
        <div className="frame flex h-16 items-center gap-3 font-semibold"><span className="monogram">lh</span>LedgerHome</div>
      </header>
      <main className="frame">
        <div className="page-heading"><h1 className="text-2xl font-medium">Set up your workbook</h1></div>
        <div className="mx-auto grid max-w-4xl items-start gap-8 py-4 md:grid-cols-[minmax(0,1fr)_255px]">
          <Card>
            <form onSubmit={handleStartScratch} className="space-y-5">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                New workbook
              </h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <FieldLabel label="Workbook name">
                    <input
                      type="text"
                      value={householdName}
                      onChange={(e) => setHouseholdName(e.target.value)}
                      placeholder="e.g. My finances"
                      className={inputClass}
                      required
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
                      <div className="relative w-32 shrink-0 sm:w-44">
                        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs text-slate-400">
                          {currencySymbol}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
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
                <Button type="submit" size="lg">
                  Create workbook
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </form>
          </Card>
          <aside className="space-y-4 text-sm leading-relaxed">
            <h2>Already have a workbook?</h2>
            <p>Restore a LedgerHome backup or import a compatible Excel file.</p>
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.json" onChange={handleFileChange} hidden />
            <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
              <Upload size={16} /> Import workbook
            </Button>
            {importError && <p role="alert" className="text-rose-600">{importError}</p>}
            <p className="border-t border-slate-300 pt-4 text-slate-500 dark:text-slate-400">Workbooks are saved by LedgerHome, so every device that opens it sees the same ones. Download a backup in Settings to keep your own copy.</p>
          </aside>
        </div>
      </main>
    </div>
  );
}
