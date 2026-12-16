import { yearOptions } from '../../data/periods';
import React, { useMemo, useState } from 'react';
import {
  Edit3,
  FileCheck2,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  ComputedHouseholdMetrics,
  HouseholdState,
  TaxDeductionItem,
} from '../../types/finance';
import { uid } from '../../data/presets';
import { formatCurrency, formatDisplayDate } from '../../utils/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  inputClass,
  Modal,
  PageHeader,
  Select,
  StatCard,
} from '../ui/Primitives';

interface TaxDeductionsViewProps {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onUpdateState: (updater: (prev: HouseholdState) => HouseholdState) => void;
}

export function TaxDeductionsView({ state, metrics, onUpdateState }: TaxDeductionsViewProps) {
  const sym = state.rates.currencySymbol;
  const fmt = (v: number) => formatCurrency(v, { symbol: sym, decimals: 2 });

  const [fyFilter, setFyFilter] = useState<string>(state.rates.financialYear);
  const [personFilter, setPersonFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaxDeductionItem | null>(null);
  const [fDate, setFDate] = useState('');
  const [fFy, setFFy] = useState(state.rates.financialYear);
  const [fPersonId, setFPersonId] = useState(state.members[0]?.id ?? '');
  const [fSupplier, setFSupplier] = useState('');
  const [fDesc, setFDesc] = useState('');
  const [fCategory, setFCategory] = useState(state.deductionCategories[0] ?? 'Other');
  const [fCustomCat, setFCustomCat] = useState('');
  const [fAmount, setFAmount] = useState('');
  const [fPct, setFPct] = useState('100');
  const [fReceipt, setFReceipt] = useState('');
  const [fNotes, setFNotes] = useState('');
  const [fIsEstimate, setFIsEstimate] = useState(false);
  const linkedExpense = fIsEstimate && editing?.linkedSpendingId
    ? state.spendingItems.find(item => item.id === editing.linkedSpendingId)
    : undefined;
  const amountText = linkedExpense ? String(Number((linkedExpense.monthlyAmount * 12).toFixed(2))) : fAmount;

  const memberNameMap = useMemo(
    () => new Map(state.members.map((m) => [m.id, m.name])),
    [state.members]
  );
  const spendingMap = useMemo(
    () => new Map(state.spendingItems.map((s) => [s.id, s])),
    [state.spendingItems]
  );

  const availableFys = useMemo(() => {
    const set = new Set<string>([state.rates.financialYear]);
    for (const d of state.taxDeductions) {
      if (d.financialYear) set.add(d.financialYear);
    }
    return Array.from(set);
  }, [state.taxDeductions, state.rates.financialYear]);

  const resolveEffectiveAmount = (d: TaxDeductionItem) => {
    const linked = d.linkedSpendingId ? spendingMap.get(d.linkedSpendingId) : undefined;
    return linked && d.isEstimate ? linked.monthlyAmount * 12 : d.amount;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.taxDeductions.filter((d) => {
      if (fyFilter !== 'ALL' && d.financialYear !== fyFilter) return false;
      if (personFilter === 'UNALLOCATED') {
        if (d.personId && memberNameMap.has(d.personId)) return false;
      } else if (personFilter !== 'ALL' && d.personId !== personFilter) {
        return false;
      }
      if (q) {
        const hay = `${d.supplier} ${d.description} ${d.category} ${d.receiptSource} ${d.notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.taxDeductions, fyFilter, personFilter, search, memberNameMap]);

  const untrackedBudgetDeductibles = useMemo(() => {
    const trackedIds = new Set(
      state.taxDeductions
        .filter((d) => d.financialYear === state.rates.financialYear && d.linkedSpendingId)
        .map((d) => d.linkedSpendingId!)
    );
    return state.spendingItems.filter((s) => s.taxDeductible && !trackedIds.has(s.id));
  }, [state.spendingItems, state.taxDeductions, state.rates.financialYear]);

  const openAdd = () => {
    setEditing(null);
    setFDate('');
    setFFy(state.rates.financialYear);
    setFPersonId(state.members[0]?.id ?? '');
    setFSupplier('');
    setFDesc('');
    setFCategory(state.deductionCategories[0] ?? 'Other');
    setFCustomCat('');
    setFAmount('');
    setFPct('100');
    setFReceipt('');
    setFNotes('');
    setFIsEstimate(false);
    setModalOpen(true);
  };

  const openEdit = (item: TaxDeductionItem) => {
    setEditing(item);
    setFDate(item.date);
    setFFy(item.financialYear);
    setFPersonId(item.personId);
    setFSupplier(item.supplier);
    setFDesc(item.description);
    setFCategory(item.category);
    setFCustomCat('');
    setFAmount(String(resolveEffectiveAmount(item)));
    setFPct(String(item.deductiblePct));
    setFReceipt(item.receiptSource);
    setFNotes(item.notes ?? '');
    setFIsEstimate(Boolean(item.isEstimate));
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const finalCat = fCategory === '__new__' ? fCustomCat.trim() || 'Other' : fCategory;
    const amount = Math.max(0, Number(amountText) || 0);
    const pct = Math.max(0, Math.min(100, Number(fPct) || 0));

    onUpdateState((prev) => {
      const cats = prev.deductionCategories.includes(finalCat)
        ? prev.deductionCategories
        : [...prev.deductionCategories, finalCat];

      const payload: Omit<TaxDeductionItem, 'id'> = {
        date: fDate,
        financialYear: fFy.trim() || prev.rates.financialYear,
        personId: fPersonId,
        supplier: fSupplier.trim(),
        description: fDesc.trim(),
        category: finalCat,
        amount,
        deductiblePct: pct,
        receiptSource: fReceipt.trim(),
        notes: fNotes.trim() || undefined,
        isEstimate: fIsEstimate,
        linkedSpendingId: fIsEstimate ? editing?.linkedSpendingId : undefined,
      };

      if (editing) {
        return {
          ...prev,
          deductionCategories: cats,
          taxDeductions: prev.taxDeductions.map((d) =>
            d.id === editing.id ? { ...payload, id: editing.id } : d
          ),
        };
      }
      return {
        ...prev,
        deductionCategories: cats,
        taxDeductions: [...prev.taxDeductions, { ...payload, id: uid('ded') }],
      };
    });
    setModalOpen(false);
  };

  const handleImportBudgetItem = (spendingId: string) => {
    const item = spendingMap.get(spendingId);
    if (!item) return;
    onUpdateState((prev) => ({
      ...prev,
      taxDeductions: [
        ...prev.taxDeductions,
        {
          id: uid('ded'),
          date: '',
          financialYear: prev.rates.financialYear,
          personId: prev.members[0]?.id ?? '',
          supplier: item.item,
          description: item.item,
          category: item.item.toLowerCase().includes('union')
            ? 'Union fees'
            : item.category === 'Work registrations'
              ? 'Professional Registrations'
              : 'Other',
          amount: Number((item.monthlyAmount * 12).toFixed(2)),
          deductiblePct: 100,
          receiptSource: `Budget, ${item.item}`,
          notes: 'Budget estimate',
          linkedSpendingId: item.id,
          isEstimate: true,
        },
      ],
    }));
  };

  const liveClaimablePreview =
    (Math.max(0, Number(amountText) || 0) * Math.max(0, Math.min(100, Number(fPct) || 0))) / 100;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Tax Deductions"
        actions={
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" />
            Add Deduction
          </Button>
        }
      />

      {/* Claimable Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.memberTax.map((mt) => (
          <StatCard
            key={mt.memberId}
            label={mt.name}
            value={fmt(mt.itemisedDeductions)}
          />
        ))}

        <StatCard
          label="Household"
          value={fmt(metrics.totalClaimableDeductionsHousehold)}
          accent="teal"
        />

        <StatCard
          label="Unallocated"
          value={fmt(metrics.unallocatedDeductions)}
          subtext={metrics.unallocatedDeductions > 0 ? 'Assign to a member' : undefined}
          accent={metrics.unallocatedDeductions > 0 ? 'rose' : 'default'}
        />
      </div>

      {/* Untracked Budget Deductibles Callout */}
      {untrackedBudgetDeductibles.length > 0 && (
        <Card className="border-amber-200/80 bg-amber-50/40 dark:border-amber-800/50 dark:bg-amber-950/20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 text-amber-600" />
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                {untrackedBudgetDeductibles.length} deductible budget{' '}
                {untrackedBudgetDeductibles.length === 1 ? 'item' : 'items'} ready to import:
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {untrackedBudgetDeductibles.map((item) => (
                <Button
                  key={item.id}
                  size="sm"
                  variant="secondary"
                  onClick={() => handleImportBudgetItem(item.id)}
                >
                  + {item.item} ({formatCurrency(item.monthlyAmount * 12, { symbol: sym })})
                </Button>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Ledger Table */}
      <Card padding={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="w-52 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <Select
              value={fyFilter}
              onChange={(e) => setFyFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="ALL">All financial years</option>
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy}
                </option>
              ))}
            </Select>

            <Select
              value={personFilter}
              onChange={(e) => setPersonFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="ALL">All people</option>
              {state.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
              <option value="UNALLOCATED">Unallocated</option>
            </Select>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-6 py-3">Date / FY</th>
                  <th className="px-4 py-3">Person</th>
                  <th className="px-4 py-3">Supplier &amp; Description</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-3 py-3 text-right">Amount</th>
                  <th className="px-3 py-3 text-right">Ded. %</th>
                  <th className="px-3 py-3 text-right">Claimable</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((item) => {
                  const effAmount = resolveEffectiveAmount(item);
                  const claimable = (effAmount * item.deductiblePct) / 100;
                  const personName = memberNameMap.get(item.personId);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="px-6 py-3 text-xs tabular-nums">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {item.date ? formatDisplayDate(item.date) : '—'}
                        </div>
                        <div className="text-[11px] text-slate-400">{item.financialYear}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {personName ? (
                          <Badge tone="slate">{personName}</Badge>
                        ) : (
                          <Badge tone="rose">Unallocated</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {item.supplier || item.description}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {item.supplier && item.description ? item.description : item.receiptSource}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <Badge
                          tone={
                            item.category.toLowerCase() === 'union fees' ? 'indigo' : 'slate'
                          }
                        >
                          {item.category}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {fmt(effAmount)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-500">
                        {item.deductiblePct}%
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                        {fmt(claimable)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={item.isEstimate ? 'amber' : 'emerald'}>
                          {item.isEstimate ? 'Estimate' : 'Verified'}
                        </Badge>
                      </td>
                      <td className="px-6 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            aria-label="Edit deduction"
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateState((prev) => ({
                                ...prev,
                                taxDeductions: prev.taxDeductions.filter((x) => x.id !== item.id),
                              }))
                            }
                            aria-label="Delete deduction"
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50/80 font-bold dark:border-slate-700 dark:bg-slate-800/40">
                  <td colSpan={6} className="px-6 py-3 text-right text-xs uppercase text-slate-500">
                    Total
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-teal-700 dark:text-teal-400">
                    {fmt(
                      filtered.reduce(
                        (s, item) => s + (resolveEffectiveAmount(item) * item.deductiblePct) / 100,
                        0
                      )
                    )}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="p-6">
            <EmptyState
              icon={<FileCheck2 className="h-5 w-5" />}
              title="No tax deductions recorded"
              action={
                <Button onClick={openAdd}>
                  <Plus className="h-4 w-4" />
                  Add first deduction
                </Button>
              }
            />
          </div>
        )}
      </Card>

      {/* Add / Edit Deduction Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Tax Deduction' : 'Add Tax Deduction'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <FieldLabel label="Date (optional)">
              <input
                type="date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className={inputClass}
              />
            </FieldLabel>
            <FieldLabel label="Financial Year">
              <Select
                value={fFy}
                onChange={(e) => setFFy(e.target.value)}
                className={inputClass}
                required
              >
                {yearOptions(state).map(year => <option key={year}>{year}</option>)}
              </Select>
            </FieldLabel>
            <FieldLabel label="Person">
              <Select
                value={fPersonId}
                onChange={(e) => setFPersonId(e.target.value)}
                className={inputClass}
              >
                <option value="">Unallocated</option>
                {state.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </FieldLabel>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Supplier / Organisation">
              <input
                type="text"
                value={fSupplier}
                onChange={(e) => setFSupplier(e.target.value)}
                placeholder="e.g. Professional body, Officeworks"
                className={inputClass}
                required
              />
            </FieldLabel>
            <FieldLabel label="Category">
              <Select
                value={fCategory}
                onChange={(e) => setFCategory(e.target.value)}
                className={inputClass}
              >
                {state.deductionCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="__new__">+ New category...</option>
              </Select>
            </FieldLabel>
          </div>

          {fCategory === '__new__' && (
            <FieldLabel label="New deduction category">
              <input
                type="text"
                value={fCustomCat}
                onChange={(e) => setFCustomCat(e.target.value)}
                className={inputClass}
                required
              />
            </FieldLabel>
          )}

          <FieldLabel label="Description">
            <input
              type="text"
              value={fDesc}
              onChange={(e) => setFDesc(e.target.value)}
              placeholder="e.g. Annual registration renewal, work equipment"
              className={inputClass}
              required
            />
          </FieldLabel>

          <div className="grid gap-4 sm:grid-cols-3">
            <FieldLabel label={`Amount (${sym})`} hint={linkedExpense ? "From Budget" : undefined}>
              <input
                type="number"
                min="0"
                step="0.01"
                readOnly={Boolean(linkedExpense)}
                value={amountText}
                onChange={(e) => setFAmount(e.target.value)}
                className={`${inputClass} tabular-nums`}
                required
              />
            </FieldLabel>
            <FieldLabel label="Deductible %">
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={fPct}
                onChange={(e) => setFPct(e.target.value)}
                className={`${inputClass} tabular-nums`}
                required
              />
            </FieldLabel>
            <div className="flex flex-col justify-end rounded-xl bg-teal-50/70 px-3 py-2 dark:bg-teal-500/10">
              <span className="text-[11px] font-medium text-teal-700 dark:text-teal-300">
                Claimable
              </span>
              <span className="text-base font-bold text-teal-800 tabular-nums dark:text-teal-200">
                {fmt(liveClaimablePreview)}
              </span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Receipt / Source">
              <input
                type="text"
                value={fReceipt}
                onChange={(e) => setFReceipt(e.target.value)}
                placeholder="e.g. Tax invoice #1042"
                className={inputClass}
              />
            </FieldLabel>
            <FieldLabel label="Notes (optional)">
              <input
                type="text"
                value={fNotes}
                onChange={(e) => setFNotes(e.target.value)}
                className={inputClass}
              />
            </FieldLabel>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/50">
            <input
              type="checkbox"
              checked={fIsEstimate}
              onChange={(e) => setFIsEstimate(e.target.checked)}
              className="h-4 w-4 rounded accent-teal-700"
            />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Budget estimate (uncheck once invoiced)
            </span>
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editing ? 'Save' : 'Add deduction'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
