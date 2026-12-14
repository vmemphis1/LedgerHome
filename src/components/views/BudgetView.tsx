import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Edit3,
  Filter,
  Plus,
  Receipt,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  ComputedHouseholdMetrics,
  CustomIncomeItem,
  HouseholdState,
  SpendingItem,
} from '../../types/finance';
import { CHART_PALETTE, uid } from '../../data/presets';
import { formatCurrency, formatPercent } from '../../utils/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  inputClass,
  Modal,
  PageHeader,
  StatCard,
} from '../ui/Primitives';
import type { NavTab } from './OverviewView';

interface BudgetViewProps {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onUpdateState: (updater: (prev: HouseholdState) => HouseholdState) => void;
  onNavigate: (tab: NavTab) => void;
}

export function BudgetView({ state, metrics, onUpdateState, onNavigate }: BudgetViewProps) {
  const sym = state.rates.currencySymbol;
  const fmt = (v: number, decimals = 0) => formatCurrency(v, { symbol: sym, decimals });

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [deductibleOnly, setDeductibleOnly] = useState(false);

  // Spending Modal
  const [spendingModalOpen, setSpendingModalOpen] = useState(false);
  const [editingSpending, setEditingSpending] = useState<SpendingItem | null>(null);
  const [spCategory, setSpCategory] = useState(state.spendingCategories[0] ?? 'Housing');
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [spItem, setSpItem] = useState('');
  const [spMonthly, setSpMonthly] = useState('');
  const [spYearly, setSpYearly] = useState('');
  const [spDeductible, setSpDeductible] = useState(false);
  const [spNotes, setSpNotes] = useState('');

  // Income Modal
  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [editingIncome, setEditingIncome] = useState<CustomIncomeItem | null>(null);
  const [incName, setIncName] = useState('');
  const [incCategory, setIncCategory] = useState('Other income');
  const [incMonthly, setIncMonthly] = useState('');
  const [incYearly, setIncYearly] = useState('');
  const [incOwner, setIncOwner] = useState<string>('joint');
  const [incTaxable, setIncTaxable] = useState(true);
  const [incNotes, setIncNotes] = useState('');

  const filteredSpending = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.spendingItems.filter((item) => {
      if (selectedCategory !== 'ALL' && item.category !== selectedCategory) return false;
      if (deductibleOnly && !item.taxDeductible) return false;
      if (q) {
        const hay = `${item.item} ${item.category} ${item.notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.spendingItems, selectedCategory, deductibleOnly, search]);

  const linkedSpendingIds = useMemo(
    () =>
      new Set(
        state.taxDeductions
          .filter((d) => d.financialYear === state.rates.financialYear && d.linkedSpendingId)
          .map((d) => d.linkedSpendingId!)
      ),
    [state.taxDeductions, state.rates.financialYear]
  );

  const openAddSpending = () => {
    setEditingSpending(null);
    setSpCategory(state.spendingCategories[0] ?? 'Housing');
    setCustomCategoryName('');
    setSpItem('');
    setSpMonthly('');
    setSpYearly('');
    setSpDeductible(false);
    setSpNotes('');
    setSpendingModalOpen(true);
  };

  const openEditSpending = (item: SpendingItem) => {
    setEditingSpending(item);
    setSpCategory(item.category);
    setCustomCategoryName('');
    setSpItem(item.item);
    setSpMonthly(String(item.monthlyAmount));
    setSpYearly(String(Number((item.monthlyAmount * 12).toFixed(2))));
    setSpDeductible(item.taxDeductible);
    setSpNotes(item.notes ?? '');
    setSpendingModalOpen(true);
  };

  const handleSaveSpending = (e: React.FormEvent) => {
    e.preventDefault();
    const finalCat =
      spCategory === '__new__' ? customCategoryName.trim() || 'Other' : spCategory;
    const monthly = Math.max(0, Number(spMonthly) || 0);
    if (!spItem.trim()) return;

    onUpdateState((prev) => {
      const categories = prev.spendingCategories.includes(finalCat)
        ? prev.spendingCategories
        : [...prev.spendingCategories, finalCat];

      if (editingSpending) {
        return {
          ...prev,
          spendingCategories: categories,
          spendingItems: prev.spendingItems.map((s) =>
            s.id === editingSpending.id
              ? {
                  ...s,
                  category: finalCat,
                  item: spItem.trim(),
                  monthlyAmount: monthly,
                  taxDeductible: spDeductible,
                  notes: spNotes.trim() || undefined,
                }
              : s
          ),
        };
      }

      const newItem: SpendingItem = {
        id: uid('sp'),
        category: finalCat,
        item: spItem.trim(),
        monthlyAmount: monthly,
        taxDeductible: spDeductible,
        notes: spNotes.trim() || undefined,
      };

      return {
        ...prev,
        spendingCategories: categories,
        spendingItems: [...prev.spendingItems, newItem],
      };
    });
    setSpendingModalOpen(false);
  };

  const handleDeleteSpending = (id: string) => {
    onUpdateState((prev) => ({
      ...prev,
      spendingItems: prev.spendingItems.filter((s) => s.id !== id),
    }));
  };

  const handleSendToDeductions = (item: SpendingItem) => {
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
          description: `${item.item} (${item.category})`,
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

  const openAddIncome = () => {
    setEditingIncome(null);
    setIncName('');
    setIncCategory('Other income');
    setIncMonthly('');
    setIncYearly('');
    setIncOwner('joint');
    setIncTaxable(true);
    setIncNotes('');
    setIncomeModalOpen(true);
  };

  const openEditIncome = (inc: CustomIncomeItem) => {
    setEditingIncome(inc);
    setIncName(inc.name);
    setIncCategory(inc.category);
    setIncMonthly(String(inc.monthlyAmount));
    setIncYearly(String(Number((inc.monthlyAmount * 12).toFixed(2))));
    setIncOwner(inc.ownerId);
    setIncTaxable(inc.taxable);
    setIncNotes(inc.notes ?? '');
    setIncomeModalOpen(true);
  };

  const handleSaveIncome = (e: React.FormEvent) => {
    e.preventDefault();
    if (!incName.trim()) return;
    const monthly = Math.max(0, Number(incMonthly) || 0);
    onUpdateState((prev) => {
      if (editingIncome) {
        return {
          ...prev,
          customIncomes: prev.customIncomes.map((i) =>
            i.id === editingIncome.id
              ? {
                  ...i,
                  name: incName.trim(),
                  category: incCategory.trim() || 'Income',
                  monthlyAmount: monthly,
                  ownerId: incOwner,
                  taxable: incTaxable,
                  notes: incNotes.trim() || undefined,
                }
              : i
          ),
        };
      }
      return {
        ...prev,
        customIncomes: [
          ...prev.customIncomes,
          {
            id: uid('inc'),
            name: incName.trim(),
            category: incCategory.trim() || 'Income',
            monthlyAmount: monthly,
            ownerId: incOwner,
            taxable: incTaxable,
            notes: incNotes.trim() || undefined,
          },
        ],
      };
    });
    setIncomeModalOpen(false);
  };

  const handleMemberSalaryChange = (memberId: string, yearly: number) => {
    onUpdateState((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === memberId ? { ...m, salaryYearly: Math.max(0, yearly) } : m
      ),
    }));
  };

  const deductibleItems = state.spendingItems.filter((s) => s.taxDeductible);
  const deductibleYearly = deductibleItems.reduce((acc, s) => acc + s.monthlyAmount * 12, 0);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Budget"
        actions={
          <>
            <Button variant="secondary" onClick={openAddIncome}>
              <Plus className="h-4 w-4" />
              Add Income
            </Button>
            <Button onClick={openAddSpending}>
              <Plus className="h-4 w-4" />
              Add Expense
            </Button>
          </>
        }
      />

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Yearly Income"
          value={fmt(metrics.totalIncomeYearly)}
          subtext={`${fmt(metrics.totalIncomeMonthly)} / mo`}
          accent="teal"
        />
        <StatCard
          label="Yearly Spending"
          value={fmt(metrics.totalSpendingYearly)}
          subtext={`${fmt(metrics.totalSpendingMonthly)} / mo`}
          accent="indigo"
        />
        <StatCard
          label="Fortnightly Spending"
          value={fmt(metrics.spendingPerFortnight)}
          subtext={`${fmt(metrics.spendingPerWeek)} / wk`}
          accent="amber"
        />
        <StatCard
          label="Deductible Items"
          value={fmt(deductibleYearly)}
          subtext={`${deductibleItems.length} ${deductibleItems.length === 1 ? 'item' : 'items'}`}
          accent="default"
          onClick={() => onNavigate('deductions')}
        />
      </div>

      {/* Income Table */}
      <Card padding={false}>
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Income</h2>
          <Button size="sm" variant="ghost" onClick={() => onNavigate('rates')}>
            Members <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                <th className="px-6 py-3">Item</th>
                <th className="px-4 py-3 text-right">Monthly</th>
                <th className="px-4 py-3 text-right">Yearly</th>
                <th className="px-4 py-3">Notes</th>
                <th className="px-6 py-3 text-right">Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.members.map((member) => (
                <tr key={member.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="px-6 py-3 font-medium text-slate-900 dark:text-white">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: member.color }}
                      />
                      {member.name}&apos;s salary
                    </div>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={Math.round((member.salaryYearly / 12) * 100) / 100}
                      onChange={(e) =>
                        handleMemberSalaryChange(member.id, (Number(e.target.value) || 0) * 12)
                      }
                      aria-label={`${member.name} monthly salary`}
                      className="w-28 rounded-lg border border-transparent bg-transparent px-2 py-1 text-right text-sm text-slate-800 hover:border-slate-200 focus:border-teal-600 focus:bg-white focus:outline-none dark:text-slate-100 dark:hover:border-slate-700 dark:focus:bg-slate-800"
                    />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <input
                      type="number"
                      min="0"
                      step="500"
                      value={Math.round(member.salaryYearly * 100) / 100}
                      onChange={(e) =>
                        handleMemberSalaryChange(member.id, Number(e.target.value) || 0)
                      }
                      aria-label={`${member.name} yearly salary`}
                      className="w-32 rounded-lg border border-transparent bg-transparent px-2 py-1 text-right text-sm font-semibold text-slate-900 hover:border-slate-200 focus:border-teal-600 focus:bg-white focus:outline-none dark:text-white dark:hover:border-slate-700 dark:focus:bg-slate-800"
                    />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400" />
                  <td className="px-6 py-3 text-right">
                    <Badge tone="teal">Salary</Badge>
                  </td>
                </tr>
              ))}

              <tr className="bg-slate-50/40 dark:bg-slate-800/20">
                <td className="px-6 py-3 font-medium text-slate-900 dark:text-white">
                  Interest from savings
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">
                  {fmt(metrics.savingsInterestMonthly)}
                </td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                  {fmt(metrics.savingsInterestYearly)}
                </td>
                <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                  {fmt(metrics.totalCashInBank)} ×{' '}
                  {formatPercent(state.balanceSheetSettings.savingsInterestRate, 2)}
                </td>
                <td className="px-6 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => onNavigate('balance_sheet')}
                    className="cursor-pointer text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                  >
                    Rate →
                  </button>
                </td>
              </tr>

              {state.customIncomes.map((inc) => (
                <tr key={inc.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="px-6 py-3 font-medium text-slate-900 dark:text-white">
                    {inc.name}
                    {!inc.taxable && (
                      <Badge tone="slate" className="ml-2">
                        Non-taxable
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">
                    {fmt(inc.monthlyAmount)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                    {fmt(inc.monthlyAmount * 12)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                    {inc.notes || ''}
                  </td>
                  <td className="px-6 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditIncome(inc)}
                        aria-label={`Edit ${inc.name}`}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateState((prev) => ({
                            ...prev,
                            customIncomes: prev.customIncomes.filter((x) => x.id !== inc.id),
                          }))
                        }
                        aria-label={`Delete ${inc.name}`}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-teal-50/40 font-bold dark:border-slate-700 dark:bg-teal-500/5">
                <td className="px-6 py-3 text-slate-900 dark:text-white">Total Income</td>
                <td className="px-4 py-3 text-right tabular-nums text-teal-800 dark:text-teal-300">
                  {fmt(metrics.totalIncomeMonthly)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-teal-800 dark:text-teal-300">
                  {fmt(metrics.totalIncomeYearly)}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      {/* Spending Table + Category Breakdown */}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padding={false} className="xl:col-span-2">
          <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Spending ({filteredSpending.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search..."
                    className="w-40 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="ALL">All categories</option>
                  {state.spendingCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setDeductibleOnly((d) => !d)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    deductibleOnly
                      ? 'border-teal-600 bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <Filter className="h-3 w-3" />
                  Deductible
                </button>
              </div>
            </div>
          </div>

          {filteredSpending.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                    <th className="px-6 py-3">Item</th>
                    <th className="px-3 py-3 text-right">Monthly</th>
                    <th className="px-3 py-3 text-right">Yearly</th>
                    <th className="px-3 py-3">Tax</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredSpending.map((item) => {
                    const alreadyLinked = linkedSpendingIds.has(item.id);
                    return (
                      <tr
                        key={item.id}
                        className="group hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        <td className="px-6 py-3">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {item.item}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <span>{item.category}</span>
                            {item.notes && (
                              <>
                                <span>·</span>
                                <span className="max-w-[240px] truncate" title={item.notes}>
                                  {item.notes}
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">
                          {fmt(item.monthlyAmount, item.monthlyAmount % 1 !== 0 ? 2 : 0)}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                          {fmt(item.monthlyAmount * 12)}
                        </td>
                        <td className="px-3 py-3">
                          {item.taxDeductible ? (
                            alreadyLinked ? (
                              <Badge tone="emerald">Tracked</Badge>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSendToDeductions(item)}
                                className="cursor-pointer rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300"
                              >
                                + Track
                              </button>
                            )
                          ) : (
                            <span className="text-xs text-slate-300 dark:text-slate-700">—</span>
                          )}
                        </td>
                        <td className="px-6 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditSpending(item)}
                              aria-label={`Edit ${item.item}`}
                              className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSpending(item.id)}
                              aria-label={`Delete ${item.item}`}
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
                  <tr className="border-t-2 border-slate-200 bg-slate-50/80 font-bold dark:border-slate-700 dark:bg-slate-800/50">
                    <td className="px-6 py-3 text-slate-900 dark:text-white">
                      {selectedCategory === 'ALL' && !search && !deductibleOnly
                        ? 'Total Spending'
                        : 'Filtered Subtotal'}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-900 dark:text-white">
                      {fmt(filteredSpending.reduce((s, x) => s + x.monthlyAmount, 0))}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-900 dark:text-white">
                      {fmt(filteredSpending.reduce((s, x) => s + x.monthlyAmount * 12, 0))}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div className="p-6">
              <EmptyState
                icon={<Receipt className="h-5 w-5" />}
                title={
                  state.spendingItems.length === 0
                    ? 'No spending items yet'
                    : 'No matching expenses'
                }
                action={
                  state.spendingItems.length === 0 ? (
                    <Button onClick={openAddSpending}>
                      <Plus className="h-4 w-4" />
                      Add first expense
                    </Button>
                  ) : undefined
                }
              />
            </div>
          )}
        </Card>

        {/* Spending by Category */}
        <Card>
          <h2 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">
            By Category
          </h2>
          <div className="space-y-3">
            {metrics.spendingByCategory
              .slice()
              .sort((a, b) => b.yearly - a.yearly)
              .map((cat, idx) => {
                const active = selectedCategory === cat.category;
                return (
                  <button
                    key={cat.category}
                    type="button"
                    onClick={() =>
                      setSelectedCategory(active ? 'ALL' : cat.category)
                    }
                    className={`block w-full cursor-pointer rounded-xl p-2.5 text-left transition-colors ${
                      active
                        ? 'bg-teal-50 ring-1 ring-teal-500/40 dark:bg-teal-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {cat.category}
                      </span>
                      <span className="tabular-nums text-slate-600 dark:text-slate-300">
                        <strong className="text-slate-900 dark:text-white">
                          {fmt(cat.monthly)}/mo
                        </strong>{' '}
                        <span className="text-slate-400">({formatPercent(cat.shareOfSpending)})</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(cat.yearly > 0 ? 2 : 0, cat.shareOfSpending * 100)}%`,
                          backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length],
                        }}
                      />
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] text-slate-400 tabular-nums">
                      <span>
                        {cat.itemCount} {cat.itemCount === 1 ? 'item' : 'items'}
                      </span>
                      <span>{fmt(cat.yearly)} / yr</span>
                    </div>
                  </button>
                );
              })}
          </div>
        </Card>
      </div>

      {/* Add / Edit Spending Modal */}
      <Modal
        open={spendingModalOpen}
        onClose={() => setSpendingModalOpen(false)}
        title={editingSpending ? 'Edit Expense' : 'Add Expense'}
      >
        <form onSubmit={handleSaveSpending} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Category">
              <select
                value={spCategory}
                onChange={(e) => setSpCategory(e.target.value)}
                className={inputClass}
              >
                {state.spendingCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="__new__">+ New custom category...</option>
              </select>
            </FieldLabel>
            <FieldLabel label="Item name">
              <input
                type="text"
                value={spItem}
                onChange={(e) => setSpItem(e.target.value)}
                placeholder="e.g. Rent, Groceries, Internet"
                className={inputClass}
                required
              />
            </FieldLabel>
          </div>

          {spCategory === '__new__' && (
            <FieldLabel label="New category name">
              <input
                type="text"
                value={customCategoryName}
                onChange={(e) => setCustomCategoryName(e.target.value)}
                placeholder="e.g. Pets, Education, Travel"
                className={inputClass}
                required
              />
            </FieldLabel>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label={`Monthly amount (${sym})`}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={spMonthly}
                onChange={(e) => {
                  setSpMonthly(e.target.value);
                  const n = Number(e.target.value);
                  setSpYearly(Number.isFinite(n) && e.target.value !== '' ? String(Number((n * 12).toFixed(2))) : '');
                }}
                placeholder="0.00"
                className={`${inputClass} tabular-nums`}
                required
              />
            </FieldLabel>
            <FieldLabel label={`Yearly amount (${sym})`}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={spYearly}
                onChange={(e) => {
                  setSpYearly(e.target.value);
                  const n = Number(e.target.value);
                  setSpMonthly(Number.isFinite(n) && e.target.value !== '' ? String(Number((n / 12).toFixed(2))) : '');
                }}
                placeholder="0.00"
                className={`${inputClass} tabular-nums`}
              />
            </FieldLabel>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/50">
            <input
              type="checkbox"
              checked={spDeductible}
              onChange={(e) => setSpDeductible(e.target.checked)}
              className="h-4 w-4 rounded accent-teal-700"
            />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Tax deductible
            </span>
          </label>

          <FieldLabel label="Notes (optional)">
            <input
              type="text"
              value={spNotes}
              onChange={(e) => setSpNotes(e.target.value)}
              className={inputClass}
            />
          </FieldLabel>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="button" variant="secondary" onClick={() => setSpendingModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingSpending ? 'Save' : 'Add expense'}</Button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Other Income Modal */}
      <Modal
        open={incomeModalOpen}
        onClose={() => setIncomeModalOpen(false)}
        title={editingIncome ? 'Edit Other Income' : 'Add Other Income'}
      >
        <form onSubmit={handleSaveIncome} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Income name">
              <input
                type="text"
                value={incName}
                onChange={(e) => setIncName(e.target.value)}
                placeholder="e.g. Dividends, Side Income"
                className={inputClass}
                required
              />
            </FieldLabel>
            <FieldLabel label="Owner">
              <select
                value={incOwner}
                onChange={(e) => setIncOwner(e.target.value)}
                className={inputClass}
              >
                <option value="joint">Joint</option>
                {state.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label={`Monthly (${sym})`}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={incMonthly}
                onChange={(e) => {
                  setIncMonthly(e.target.value);
                  const n = Number(e.target.value);
                  setIncYearly(Number.isFinite(n) && e.target.value !== '' ? String(Number((n * 12).toFixed(2))) : '');
                }}
                className={`${inputClass} tabular-nums`}
                required
              />
            </FieldLabel>
            <FieldLabel label={`Yearly (${sym})`}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={incYearly}
                onChange={(e) => {
                  setIncYearly(e.target.value);
                  const n = Number(e.target.value);
                  setIncMonthly(Number.isFinite(n) && e.target.value !== '' ? String(Number((n / 12).toFixed(2))) : '');
                }}
                className={`${inputClass} tabular-nums`}
              />
            </FieldLabel>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/50">
            <input
              type="checkbox"
              checked={incTaxable}
              onChange={(e) => setIncTaxable(e.target.checked)}
              className="h-4 w-4 rounded accent-teal-700"
            />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Taxable income
            </span>
          </label>

          <FieldLabel label="Notes (optional)">
            <input
              type="text"
              value={incNotes}
              onChange={(e) => setIncNotes(e.target.value)}
              className={inputClass}
            />
          </FieldLabel>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="button" variant="secondary" onClick={() => setIncomeModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingIncome ? 'Save' : 'Add income'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
