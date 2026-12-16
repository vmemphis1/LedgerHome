import { cleanWorkbook } from '../data/periods';
import type { HouseholdState } from '../types/finance';

const STORAGE_KEY = 'ledgerhome_app_state_v1';
const THEME_KEY = 'ledgerhome_theme_v1';

export interface PersistedAppStore {
  workspaces: HouseholdState[];
  activeWorkspaceId: string | null;
}

export function loadPersistedStore(): PersistedAppStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { workspaces: [], activeWorkspaceId: null };
    }
    const parsed = JSON.parse(raw) as PersistedAppStore;
    if (!Array.isArray(parsed.workspaces)) {
      return { workspaces: [], activeWorkspaceId: null };
    }
    const validActive =
      parsed.activeWorkspaceId && parsed.workspaces.some((w) => w.id === parsed.activeWorkspaceId)
        ? parsed.activeWorkspaceId
        : parsed.workspaces[0]?.id ?? null;
    return {
      workspaces: parsed.workspaces.map(cleanWorkbook),
      activeWorkspaceId: validActive,
    };
  } catch {
    return { workspaces: [], activeWorkspaceId: null };
  }
}

export function savePersistedStore(store: PersistedAppStore): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export type ThemeMode = 'light' | 'dark';

export function loadTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // ignore
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}
