import { useEffect, useMemo, useState } from 'react';
import { Menu, Moon, Settings, Sun, X } from 'lucide-react';
import type { HouseholdState } from './types/finance';
import { computeHouseholdMetrics } from './engine/calculations';
import { formatDisplayDate } from './utils/format';
import {
  loadPersistedStore,
  loadTheme,
  savePersistedStore,
  saveTheme,
  type PersistedAppStore,
  type ThemeMode,
} from './storage/workspaceStore';
import { useWorkbookSync } from './storage/workbookSync';
import { OnboardingView } from './components/OnboardingView';
import { OverviewView, type NavTab } from './components/views/OverviewView';
import { GraphsView } from './components/views/GraphsView';
import { BudgetView } from './components/views/BudgetView';
import { TaxView } from './components/views/TaxView';
import { TaxDeductionsView } from './components/views/TaxDeductionsView';
import { BalanceSheetView } from './components/views/BalanceSheetView';
import { PortfolioView } from './components/views/PortfolioView';
import { RatesSetupView } from './components/views/RatesSetupView';

const NAV_ITEMS: [NavTab, string][] = [
  ['overview', 'Overview'],
  ['graphs', 'Analytics'],
  ['budget', 'Budget'],
  ['balance_sheet', 'Balance sheet'],
  ['portfolio', 'Investment plan'],
  ['tax', 'Tax & Super'],
  ['deductions', 'Deductions'],
];

export function App() {
  const [store, setStore] = useState<PersistedAppStore>(() => loadPersistedStore());
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [saved, setSaved] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    setSaved(savePersistedStore(store));
  }, [store]);

  const sync = useWorkbookSync(store.workspaces, (workspaces) => {
    setStore((prev) => ({
      workspaces,
      activeWorkspaceId: workspaces.some((w) => w.id === prev.activeWorkspaceId)
        ? prev.activeWorkspaceId
        : workspaces[0]?.id ?? null,
    }));
  });

  const activeWorkspace = useMemo(
    () => store.workspaces.find((w) => w.id === store.activeWorkspaceId) ?? store.workspaces[0] ?? null,
    [store]
  );

  const metrics = useMemo(
    () => (activeWorkspace ? computeHouseholdMetrics(activeWorkspace) : null),
    [activeWorkspace]
  );

  const handleCreateWorkspace = (ws: HouseholdState) => {
    setStore((prev) => ({
      workspaces: [...prev.workspaces, ws],
      activeWorkspaceId: ws.id,
    }));
    setActiveTab('overview');
  };

  const handleUpdateActiveWorkspace = (updater: (prev: HouseholdState) => HouseholdState) => {
    if (!activeWorkspace) return;
    setStore((prev) => ({
      ...prev,
      workspaces: prev.workspaces.map((w) => {
        if (w.id !== activeWorkspace.id) return w;
        const next = updater(w);
        return { ...next, updatedAt: new Date().toISOString() };
      }),
    }));
  };

  const handleDeleteWorkspaceById = (id: string) => {
    if (!window.confirm('Delete this workbook and all its tax years? It is removed from every device that opens LedgerHome.')) return;
    setStore((prev) => {
      const remaining = prev.workspaces.filter((w) => w.id !== id);
      const nextActive =
        prev.activeWorkspaceId === id ? remaining[0]?.id ?? null : prev.activeWorkspaceId;
      return {
        workspaces: remaining,
        activeWorkspaceId: nextActive,
      };
    });
    setActiveTab('overview');
  };

  if (!sync.ready) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        Loading workbooks…
      </div>
    );
  }

  if (!activeWorkspace || !metrics) {
    return (
      <OnboardingView
        onCreateWorkspace={handleCreateWorkspace}
      />
    );
  }

  const navigate = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo(0, 0);
  };

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-100">
      <header className="masthead">
        <div className="frame flex h-16 items-stretch">
          <button aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(open => !open)}
            className="mr-3 lg:hidden">
            {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
          <div className="flex min-w-0 items-center gap-3 pr-4 lg:border-r lg:border-white/20">
            <button className="monogram" aria-label="LedgerHome overview" onClick={() => navigate('overview')}>lh</button>
            {store.workspaces.length > 1 ? (
              <select aria-label="Open workbook" className="max-w-36 truncate bg-transparent text-sm font-semibold"
                value={activeWorkspace.id}
                onChange={e => {
                  setStore({ ...store, activeWorkspaceId: e.target.value });
                  navigate('overview');
                }}>
                {store.workspaces.map(ws => <option className="bg-white text-slate-900" key={ws.id} value={ws.id}>{ws.name}</option>)}
              </select>
            ) : <span className="max-w-40 truncate text-base font-semibold">{activeWorkspace.name || 'LedgerHome'}</span>}
          </div>
          <nav aria-label="Primary" className={mobileMenuOpen ? 'open' : ''}>
            {NAV_ITEMS.map(([id, label]) => (
              <button key={id} aria-current={activeTab === id ? 'page' : undefined}
                onClick={() => navigate(id)}>
                {label}
                {id === 'deductions' && metrics.unallocatedDeductions > 0 && (
                  <span className="ml-1 inline-block size-2 rounded-full bg-amber-300" title="Unallocated deductions" />
                )}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex">
            <button aria-label="Settings" title="Settings" className="px-3"
              aria-current={activeTab === 'rates' ? 'page' : undefined}
              onClick={() => navigate('rates')}><Settings size={20} /></button>
            <button aria-label="Toggle theme" title="Toggle theme" className="px-2"
              onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')}>
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
      </header>
      {!saved && <p role="alert" className="bg-rose-50 p-3 text-center text-sm text-rose-700">Save failed. Download a backup in Settings.</p>}
      {sync.status === 'offline' && (
        <p role="status" className="bg-amber-50 p-3 text-center text-sm text-amber-800">
          Can't reach LedgerHome's server. Changes are kept in this browser and saved when it's back.
        </p>
      )}
      {sync.status === 'refused' && (
        <p role="alert" className="bg-rose-50 p-3 text-center text-sm text-rose-700">
          LedgerHome couldn't save your latest changes, so they are only in this browser. {sync.problem}
        </p>
      )}
      {sync.status === 'unavailable' && (
        <p role="status" className="bg-amber-50 p-3 text-center text-sm text-amber-800">
          This server doesn't store workbooks, so changes are saved in this browser only.
        </p>
      )}
      {sync.backupsStopped && (
        <p role="status" className="bg-amber-50 p-3 text-center text-sm text-amber-800">
          Your workbooks haven't been backed up since {formatDisplayDate(new Date(sync.backupsStopped).toLocaleDateString('sv-SE'))}.
          {' '}To find out why, run <code className="whitespace-nowrap font-semibold">bash pi/backup.sh now</code> in the LedgerHome folder on your Raspberry Pi.
        </p>
      )}
      {sync.notice && (
        <div role="alert" className="flex items-center justify-center gap-3 bg-sky-50 p-3 text-center text-sm text-sky-800">
          <span>{sync.notice}</span>
          <button className="font-semibold underline" onClick={sync.dismissNotice}>Dismiss</button>
        </div>
      )}
      <main key={activeWorkspace.id + activeWorkspace.rates.financialYear} className="frame pb-8">
        {activeTab === 'overview' && (
          <OverviewView
            state={activeWorkspace}
            metrics={metrics}
            onNavigate={navigate}
          />
        )}
        {activeTab === 'graphs' && (
          <GraphsView
            state={activeWorkspace}
            metrics={metrics}
          />
        )}
        {activeTab === 'budget' && (
          <BudgetView
            state={activeWorkspace}
            metrics={metrics}
            onUpdateState={handleUpdateActiveWorkspace}
            onNavigate={navigate}
          />
        )}
        {activeTab === 'tax' && (
          <TaxView
            state={activeWorkspace}
            metrics={metrics}
            onUpdateState={handleUpdateActiveWorkspace}
            onNavigate={navigate}
          />
        )}
        {activeTab === 'deductions' && (
          <TaxDeductionsView
            state={activeWorkspace}
            metrics={metrics}
            onUpdateState={handleUpdateActiveWorkspace}
          />
        )}
        {activeTab === 'balance_sheet' && (
          <BalanceSheetView
            state={activeWorkspace}
            metrics={metrics}
            onUpdateState={handleUpdateActiveWorkspace}
          />
        )}
        {activeTab === 'portfolio' && (
          <PortfolioView
            state={activeWorkspace}
            metrics={metrics}
            onUpdateState={handleUpdateActiveWorkspace}
          />
        )}
        {activeTab === 'rates' && (
          <RatesSetupView
            state={activeWorkspace}
            metrics={metrics}
            onUpdateState={handleUpdateActiveWorkspace}
            onCreateWorkspace={handleCreateWorkspace}
            onDeleteWorkspace={() => handleDeleteWorkspaceById(activeWorkspace.id)}
            canDeleteWorkspace={store.workspaces.length > 0}
          />
        )}
      </main>
    </div>
  );
}

export default App;
