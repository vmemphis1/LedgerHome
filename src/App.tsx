import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calculator,
  ChevronDown,
  FileCheck2,
  Landmark,
  LayoutDashboard,
  Menu,
  Moon,
  Plus,
  Receipt,
  Settings,
  Sun,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type { HouseholdState } from './types/finance';
import { computeHouseholdMetrics } from './engine/calculations';
import {
  loadPersistedStore,
  loadTheme,
  savePersistedStore,
  saveTheme,
  type PersistedAppStore,
  type ThemeMode,
} from './storage/workspaceStore';
import { formatCurrency } from './utils/format';
import { OnboardingView } from './components/OnboardingView';
import { OverviewView, type NavTab } from './components/views/OverviewView';
import { GraphsView } from './components/views/GraphsView';
import { BudgetView } from './components/views/BudgetView';
import { TaxView } from './components/views/TaxView';
import { TaxDeductionsView } from './components/views/TaxDeductionsView';
import { BalanceSheetView } from './components/views/BalanceSheetView';
import { PortfolioView } from './components/views/PortfolioView';
import { RatesSetupView } from './components/views/RatesSetupView';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'graphs', label: 'Graphs', icon: BarChart3 },
  { id: 'budget', label: 'Budget', icon: Receipt },
  { id: 'tax', label: 'Tax & Super', icon: Calculator },
  { id: 'deductions', label: 'Deductions', icon: FileCheck2 },
  { id: 'balance_sheet', label: 'Balance Sheet', icon: Landmark },
  { id: 'portfolio', label: 'Portfolio', icon: TrendingUp },
  { id: 'rates', label: 'Rates & Setup', icon: Settings },
];

export function App() {
  const [store, setStore] = useState<PersistedAppStore>(() => loadPersistedStore());
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wsMenuOpen, setWsMenuOpen] = useState(false);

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
    savePersistedStore(store);
  }, [store]);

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
    setShowOnboarding(false);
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
    setStore((prev) => {
      const remaining = prev.workspaces.filter((w) => w.id !== id);
      const nextActive =
        prev.activeWorkspaceId === id ? remaining[0]?.id ?? null : prev.activeWorkspaceId;
      return {
        workspaces: remaining,
        activeWorkspaceId: nextActive,
      };
    });
    setWsMenuOpen(false);
    setActiveTab('overview');
  };

  if (!activeWorkspace || !metrics || showOnboarding) {
    return (
      <OnboardingView
        onCreateWorkspace={handleCreateWorkspace}
        onCancel={activeWorkspace ? () => setShowOnboarding(false) : undefined}
      />
    );
  }

  const sym = activeWorkspace.rates.currencySymbol;

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 pt-5 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs dark:bg-teal-600">
            <Wallet className="h-4 w-4" />
          </div>
          <span className="font-display text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
            LedgerHome
          </span>
        </div>
        <button
          type="button"
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          aria-label="Toggle dark mode"
          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      {/* Workspace Switcher */}
      <div className="relative px-3 pb-4">
        <button
          type="button"
          onClick={() => setWsMenuOpen((o) => !o)}
          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-left transition-colors hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:bg-slate-800"
        >
          <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
            {activeWorkspace.name}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </button>

        {wsMenuOpen && (
          <div className="absolute top-full right-3 left-3 z-30 mt-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Households ({store.workspaces.length})
            </div>
            <div className="max-h-48 space-y-0.5 overflow-y-auto">
              {store.workspaces.map((ws) => (
                <div key={ws.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setStore((prev) => ({ ...prev, activeWorkspaceId: ws.id }));
                      setWsMenuOpen(false);
                    }}
                    className={`flex min-w-0 flex-1 cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${
                      ws.id === activeWorkspace.id
                        ? 'bg-teal-50 font-semibold text-teal-800 dark:bg-teal-500/15 dark:text-teal-300'
                        : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="truncate">{ws.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteWorkspaceById(ws.id)}
                    aria-label={`Delete ${ws.name}`}
                    className="cursor-pointer rounded-md p-1.5 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-1 border-t border-slate-100 pt-1 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setWsMenuOpen(false);
                  setShowOnboarding(true);
                }}
                className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-500/10"
              >
                <Plus className="h-3.5 w-3.5" />
                New / Import Household
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Nav links */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const hasAlert =
            (item.id === 'deductions' && metrics.unallocatedDeductions > 0) ||
            (item.id === 'balance_sheet' && metrics.totalNotGuaranteedCash > 0);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition-all ${
                active
                  ? 'bg-teal-700 text-white shadow-xs dark:bg-teal-600'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-teal-100' : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span className="text-[13px] font-medium">{item.label}</span>
              </div>
              {hasAlert && (
                <span
                  className={`h-2 w-2 rounded-full ${active ? 'bg-amber-300' : 'bg-rose-500'}`}
                  title="Needs attention"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Live Quick Snapshot Footer */}
      <div className="border-t border-slate-200/80 p-3 dark:border-slate-800">
        <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-slate-800/60">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Net worth</span>
            <span className="font-semibold text-slate-900 tabular-nums dark:text-white">
              {formatCurrency(metrics.netWorth, { symbol: sym, compact: true })}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Surplus / mo</span>
            <span
              className={`font-semibold tabular-nums ${
                metrics.surplusPerMonth >= 0
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrency(metrics.surplusPerMonth, { symbol: sym })}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f6f7f9] text-slate-900 dark:bg-[#0b1120] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-slate-200/80 bg-white lg:block dark:border-slate-800/80 dark:bg-slate-900">
        {sidebarContent}
      </aside>

      {/* Mobile Header & Drawer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="cursor-pointer rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {activeWorkspace.name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            aria-label="Toggle theme"
            className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>

        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 flex bg-slate-950/50 backdrop-blur-xs lg:hidden"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setMobileMenuOpen(false);
            }}
          >
            <div className="relative h-full w-68 bg-white shadow-2xl dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="absolute top-4 right-4 cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
              {sidebarContent}
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-7 sm:px-8 lg:px-10 lg:py-9">
          {activeTab === 'overview' && (
            <OverviewView
              state={activeWorkspace}
              metrics={metrics}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'graphs' && (
            <GraphsView
              state={activeWorkspace}
              metrics={metrics}
              onUpdateProjectionYears={(years) =>
                handleUpdateActiveWorkspace((prev) => ({
                  ...prev,
                  portfolioPlan: { ...prev.portfolioPlan, projectionYears: years },
                }))
              }
            />
          )}
          {activeTab === 'budget' && (
            <BudgetView
              state={activeWorkspace}
              metrics={metrics}
              onUpdateState={handleUpdateActiveWorkspace}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'tax' && (
            <TaxView
              state={activeWorkspace}
              metrics={metrics}
              onUpdateState={handleUpdateActiveWorkspace}
              onNavigate={setActiveTab}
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
    </div>
  );
}

export default App;
