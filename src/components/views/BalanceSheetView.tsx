import React, { useMemo, useState } from 'react';
import {
  Edit3,
  Landmark,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  AssetCategory,
  AssetItem,
  ComputedHouseholdMetrics,
  HouseholdState,
  LiabilityCategory,
  LiabilityItem,
} from '../../types/finance';
import { uid } from '../../data/presets';
import { formatCurrency } from '../../utils/format';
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

interface BalanceSheetViewProps {
  state: HouseholdState;
  metrics: ComputedHouseholdMetrics;
  onUpdateState: (updater: (prev: HouseholdState) => HouseholdState) => void;
}

const ASSET_CATEGORIES: AssetCategory[] = [
  'Cash',
  'Super',
  'Investments',
  'Property',
  'Vehicle',
  'Other',
];

const LIABILITY_CATEGORIES: LiabilityCategory[] = [
  'Credit Card',
  'Mortgage',
  'Car Loan',
  'HECS/HELP',
  'Personal Loan',
  'Other',
];

export function BalanceSheetView({ state, metrics, onUpdateState }: BalanceSheetViewProps) {
  const sym = state.rates.currencySymbol;
  const fmt = (v: number) => formatCurrency(v, { symbol: sym });

  const memberNameMap = useMemo(
    () => new Map(state.members.map((m) => [m.id, m.name])),
    [state.members]
  );

  const displayOwner = (owner: string) =>
    owner === 'Joint' ? 'Joint' : memberNameMap.get(owner) ?? owner ?? 'Joint';

  // Asset modal
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetItem | null>(null);
  const [aName, setAName] = useState('');
  const [aCat, setACat] = useState<AssetCategory>('Cash');
  const [aOwner, setAOwner] = useState('Joint');
  const [aVal, setAVal] = useState('');
  const [aNotes, setANotes] = useState('');

  // Liability modal
  const [liabModalOpen, setLiabModalOpen] = useState(false);
  const [editingLiab, setEditingLiab] = useState<LiabilityItem | null>(null);
  const [lName, setLName] = useState('');
  const [lCat, setLCat] = useState<LiabilityCategory>('Credit Card');
  const [lOwner, setLOwner] = useState('Joint');
  const [lVal, setLVal] = useState('');
  const [lRate, setLRate] = useState('');
  const [lNotes, setLNotes] = useState('');

  const openAddAsset = () => {
    setEditingAsset(null);
    setAName('');
    setACat('Cash');
    setAOwner('Joint');
    setAVal('');
    setANotes('');
    setAssetModalOpen(true);
  };

  const openEditAsset = (item: AssetItem) => {
    setEditingAsset(item);
    setAName(item.name);
    setACat(item.category);
    setAOwner(item.owner);
    setAVal(String(item.value));
    setANotes(item.notes ?? '');
    setAssetModalOpen(true);
  };

  const handleSaveAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aName.trim()) return;
    const val = Math.max(0, Number(aVal) || 0);
    onUpdateState((prev) => ({
      ...prev,
      assets: editingAsset
        ? prev.assets.map((a) =>
            a.id === editingAsset.id
              ? { ...a, name: aName.trim(), category: aCat, owner: aOwner, value: val, notes: aNotes.trim() || undefined }
              : a
          )
        : [
            ...prev.assets,
            { id: uid('as'), name: aName.trim(), category: aCat, owner: aOwner, value: val, notes: aNotes.trim() || undefined },
          ],
    }));
    setAssetModalOpen(false);
  };

  const openAddLiab = () => {
    setEditingLiab(null);
    setLName('');
    setLCat('Credit Card');
    setLOwner('Joint');
    setLVal('');
    setLRate('');
    setLNotes('');
    setLiabModalOpen(true);
  };

  const openEditLiab = (item: LiabilityItem) => {
    setEditingLiab(item);
    setLName(item.name);
    setLCat(item.category);
    setLOwner(item.owner);
    setLVal(String(item.value));
    setLRate(item.interestRate !== undefined ? String(item.interestRate) : '');
    setLNotes(item.notes ?? '');
    setLiabModalOpen(true);
  };

  const handleSaveLiab = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lName.trim()) return;
    const val = Math.max(0, Number(lVal) || 0);
    const rate = lRate.trim() !== '' ? Number(lRate) : undefined;
    onUpdateState((prev) => ({
      ...prev,
      liabilities: editingLiab
        ? prev.liabilities.map((l) =>
            l.id === editingLiab.id
              ? { ...l, name: lName.trim(), category: lCat, owner: lOwner, value: val, interestRate: rate, notes: lNotes.trim() || undefined }
              : l
          )
        : [
            ...prev.liabilities,
            { id: uid('li'), name: lName.trim(), category: lCat, owner: lOwner, value: val, interestRate: rate, notes: lNotes.trim() || undefined },
          ],
    }));
    setLiabModalOpen(false);
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Balance Sheet"
        actions={
          <>
            <Button variant="secondary" onClick={openAddLiab}>
              <Plus className="h-4 w-4" />
              Add Liability
            </Button>
            <Button onClick={openAddAsset}>
              <Plus className="h-4 w-4" />
              Add Asset
            </Button>
          </>
        }
      />

      {/* Top KPI strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Net Worth"
          value={fmt(metrics.netWorth)}
          accent="teal"
        />
        <StatCard
          label="Total Assets"
          value={fmt(metrics.totalAssets)}
          accent="indigo"
        />
        <StatCard
          label="Total Liabilities"
          value={fmt(metrics.totalLiabilities)}
          accent="rose"
        />
        <StatCard
          label={`Emergency Fund (${state.balanceSheetSettings.emergencyFundMonths} mo)`}
          value={fmt(metrics.emergencyFundTarget)}
          accent="amber"
        />
      </div>

      {/* Assets & Liabilities Tables */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Assets */}
        <Card padding={false}>
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Assets</h2>
            <Button size="sm" variant="secondary" onClick={openAddAsset}>
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </div>
          {state.assets.length > 0 || metrics.currentHoldingsValue > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                    <th className="px-6 py-3">Item</th>
                    <th className="px-3 py-3">Owner</th>
                    <th className="px-3 py-3 text-right">Value</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {state.assets.map((asset) => (
                    <tr key={asset.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="px-6 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {asset.name}
                        </div>
                        <div className="text-xs text-slate-400">{asset.category}</div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">
                        <Badge tone="slate">{displayOwner(asset.owner)}</Badge>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                        {fmt(asset.value)}
                      </td>
                      <td className="px-6 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditAsset(asset)}
                            aria-label={`Edit ${asset.name}`}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateState((prev) => ({
                                ...prev,
                                assets: prev.assets.filter((x) => x.id !== asset.id),
                              }))
                            }
                            aria-label={`Delete ${asset.name}`}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {metrics.portfolioValue > metrics.totalInvestmentsAsset && (
                    <tr>
                      <td className="px-6 py-3" colSpan={2}>
                        Investment holdings
                      </td>
                      <td className="px-3 text-right">{fmt(metrics.portfolioValue - metrics.totalInvestmentsAsset)}</td>
                      <td />
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-teal-50/40 font-bold dark:border-slate-700 dark:bg-teal-500/5">
                    <td colSpan={2} className="px-6 py-3 text-slate-900 dark:text-white">
                      Total Assets
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-teal-800 dark:text-teal-300">
                      {fmt(metrics.totalAssets)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div className="p-6">
              <EmptyState
                icon={<Landmark className="h-5 w-5" />}
                title="No assets added"
                action={
                  <Button size="sm" onClick={openAddAsset}>
                    <Plus className="h-3.5 w-3.5" />
                    Add asset
                  </Button>
                }
              />
            </div>
          )}
        </Card>

        {/* Liabilities */}
        <Card padding={false}>
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Liabilities</h2>
            <Button size="sm" variant="secondary" onClick={openAddLiab}>
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </div>
          {state.liabilities.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                    <th className="px-6 py-3">Item</th>
                    <th className="px-3 py-3">Owner</th>
                    <th className="px-3 py-3 text-right">Balance</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {state.liabilities.map((liab) => (
                    <tr key={liab.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="px-6 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {liab.name}
                        </div>
                        <div className="text-xs text-slate-400">
                          {liab.category}
                          {liab.interestRate ? ` · ${liab.interestRate}% p.a.` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs">
                        <Badge tone="slate">{displayOwner(liab.owner)}</Badge>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                        {fmt(liab.value)}
                      </td>
                      <td className="px-6 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditLiab(liab)}
                            aria-label={`Edit ${liab.name}`}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateState((prev) => ({
                                ...prev,
                                liabilities: prev.liabilities.filter((x) => x.id !== liab.id),
                              }))
                            }
                            aria-label={`Delete ${liab.name}`}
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
                  <tr className="border-t-2 border-slate-200 bg-rose-50/40 font-bold dark:border-slate-700 dark:bg-rose-500/5">
                    <td colSpan={2} className="px-6 py-3 text-slate-900 dark:text-white">
                      Total Liabilities
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-rose-700 dark:text-rose-400">
                      {fmt(metrics.totalLiabilities)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No liabilities recorded.
            </div>
          )}
        </Card>
      </div>

      {/* Asset Modal */}
      <Modal
        open={assetModalOpen}
        onClose={() => setAssetModalOpen(false)}
        title={editingAsset ? 'Edit Asset' : 'Add Asset'}
      >
        <form onSubmit={handleSaveAsset} className="space-y-4">
          <FieldLabel label="Asset name">
            <input
              type="text"
              value={aName}
              onChange={(e) => setAName(e.target.value)}
              placeholder="e.g. Cash in bank, Super fund, Car"
              className={inputClass}
              required
            />
          </FieldLabel>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Category">
              <select
                value={aCat}
                onChange={(e) => setACat(e.target.value as AssetCategory)}
                className={inputClass}
              >
                {ASSET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Owner">
              <select value={aOwner} onChange={(e) => setAOwner(e.target.value)} className={inputClass}>
                <option value="Joint">Joint</option>
                {state.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
          </div>
          <FieldLabel label={`Current Value (${sym})`}>
            <input
              type="number"
              min="0"
              step="0.01"
              value={aVal}
              onChange={(e) => setAVal(e.target.value)}
              className={`${inputClass} tabular-nums`}
              required
            />
          </FieldLabel>
          <FieldLabel label="Notes (optional)">
            <input
              type="text"
              value={aNotes}
              onChange={(e) => setANotes(e.target.value)}
              className={inputClass}
            />
          </FieldLabel>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="button" variant="secondary" onClick={() => setAssetModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingAsset ? 'Save' : 'Add asset'}</Button>
          </div>
        </form>
      </Modal>

      {/* Liability Modal */}
      <Modal
        open={liabModalOpen}
        onClose={() => setLiabModalOpen(false)}
        title={editingLiab ? 'Edit Liability' : 'Add Liability'}
      >
        <form onSubmit={handleSaveLiab} className="space-y-4">
          <FieldLabel label="Liability name">
            <input
              type="text"
              value={lName}
              onChange={(e) => setLName(e.target.value)}
              placeholder="e.g. Credit card balance, Home loan"
              className={inputClass}
              required
            />
          </FieldLabel>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Category">
              <select
                value={lCat}
                onChange={(e) => setLCat(e.target.value as LiabilityCategory)}
                className={inputClass}
              >
                {LIABILITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Owner">
              <select value={lOwner} onChange={(e) => setLOwner(e.target.value)} className={inputClass}>
                <option value="Joint">Joint</option>
                {state.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label={`Balance Owed (${sym})`}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={lVal}
                onChange={(e) => setLVal(e.target.value)}
                className={`${inputClass} tabular-nums`}
                required
              />
            </FieldLabel>
            <FieldLabel label="Interest Rate % (optional)">
              <input
                type="number"
                min="0"
                step="0.01"
                value={lRate}
                onChange={(e) => setLRate(e.target.value)}
                placeholder="e.g. 6.15"
                className={`${inputClass} tabular-nums`}
              />
            </FieldLabel>
          </div>
          <FieldLabel label="Notes (optional)">
            <input
              type="text"
              value={lNotes}
              onChange={(e) => setLNotes(e.target.value)}
              className={inputClass}
            />
          </FieldLabel>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="button" variant="secondary" onClick={() => setLiabModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingLiab ? 'Save' : 'Add liability'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
