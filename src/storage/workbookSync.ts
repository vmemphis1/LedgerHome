import { useEffect, useRef, useState } from 'react';
import { cleanWorkbook } from '../data/periods';
import { uid } from '../data/presets';
import type { HouseholdState } from '../types/finance';

// Keeps this browser's workbooks in step with the copy LedgerHome's server keeps (see
// server/workbookStore.ts), so every device sees the same workbooks. The browser keeps its
// own copy too, for a fast start and for when the server can't be reached.

const API = '/api/workbooks';
const BASE_KEY = 'ledgerhome_sync_base_v1';
const SAVE_DELAY_MS = 700;
const REFRESH_MS = 30_000;
const RETRY_MS = 15_000;

export type SyncStatus = 'loading' | 'synced' | 'offline' | 'unavailable' | 'refused';

// What the server held when this browser last caught up with it: its revision, and a
// fingerprint of each workbook. Comparing against it tells which side changed what.
export interface SyncBase {
  revision: number;
  hashes: Record<string, string>;
}

// A short fingerprint of a workbook's contents (cyrb53).
export function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function hashWorkspaces(list: HouseholdState[]): Record<string, string> {
  return Object.fromEntries(list.map((w) => [w.id, hashText(JSON.stringify(w))]));
}

export function matchesBase(list: HouseholdState[], base: SyncBase): boolean {
  const hashes = hashWorkspaces(list);
  const ids = Object.keys(hashes);
  return ids.length === Object.keys(base.hashes).length && ids.every((id) => base.hashes[id] === hashes[id]);
}

// A server that is behind the revision this browser last saw isn't the same one any more. It
// could be a new Raspberry Pi with nothing on it yet, and this could be the only copy left.
// The old base says nothing about it, so forget it and let the merge keep both sides.
export function baseFor(revision: number, base: SyncBase | null): SyncBase | null {
  return base !== null && revision >= base.revision ? base : null;
}

// Combines this browser's workbooks with the server's, one workbook at a time. A workbook
// changed on only one side keeps that change. If both sides changed the same workbook,
// the server's version stays and this browser's is kept as a copy, so nothing is lost.
// With no base (a browser that has never synced), matching workbooks are kept once and
// different ones are both kept.
export function mergeWorkspaces(
  base: Record<string, string> | null,
  local: HouseholdState[],
  remote: HouseholdState[],
): { merged: HouseholdState[]; copies: HouseholdState[] } {
  const known = base ?? {};
  const localById = new Map(local.map((w) => [w.id, w]));
  const remoteIds = new Set(remote.map((w) => w.id));
  const hash = (w: HouseholdState) => hashText(JSON.stringify(w));
  const merged: HouseholdState[] = [];
  const copies: HouseholdState[] = [];

  for (const r of remote) {
    const l = localById.get(r.id);
    const b = known[r.id];
    if (!l) {
      // This browser doesn't have it: new on the server, or deleted here.
      if (b === undefined || hash(r) !== b) merged.push(r);
      continue;
    }
    const hl = hash(l);
    const hr = hash(r);
    if (hl === hr || hl === b) merged.push(r);
    else if (hr === b) merged.push(l);
    else {
      merged.push(r);
      const copy = { ...l, id: uid('ws'), name: `${l.name} (this device)` };
      merged.push(copy);
      copies.push(copy);
    }
  }
  for (const l of local) {
    if (remoteIds.has(l.id)) continue;
    // The server doesn't have it: new here, or deleted on another device.
    const b = known[l.id];
    if (b === undefined || hash(l) !== b) merged.push(l);
  }
  return { merged, copies };
}

function loadBase(): SyncBase | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(BASE_KEY) ?? 'null') as SyncBase | null;
    return parsed && typeof parsed.revision === 'number' && parsed.hashes ? parsed : null;
  } catch {
    return null;
  }
}

function saveBase(base: SyncBase): void {
  try {
    localStorage.setItem(BASE_KEY, JSON.stringify(base));
  } catch {
    // The next sync works it out again.
  }
}

class Unavailable extends Error {}
// The server won't save these workbooks. The message says why.
class Refused extends Error {}

// Gives up on a request that hangs, for example when the connection to the server drops.
function timeout(ms: number): AbortSignal | undefined {
  return typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined;
}

interface Remote {
  revision: number;
  workspaces: HouseholdState[];
  backupsStopped?: string;
}

async function fetchRemote(): Promise<Remote> {
  const res = await fetch(API, { cache: 'no-store', signal: timeout(15_000) });
  if (res.status === 404) throw new Unavailable();
  if (!res.ok) throw new Error(`The server answered ${res.status}.`);
  const body = (await res.json()) as Remote;
  return { ...body, workspaces: body.workspaces.map(cleanWorkbook) };
}

function copyNotice(copies: HouseholdState[]): string {
  const names = copies.map((c) => `"${c.name}"`).join(', ');
  return `A workbook was changed on another device at the same time as here. Both versions are kept, and the one from this device is named ${names}.`;
}

export function useWorkbookSync(
  workspaces: HouseholdState[],
  replace: (workspaces: HouseholdState[]) => void,
): {
  ready: boolean;
  status: SyncStatus;
  problem: string;
  backupsStopped: string | undefined; // when they last worked, if they've stopped
  notice: string | null;
  dismissNotice: () => void;
} {
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<SyncStatus>('loading');
  const [problem, setProblem] = useState('');
  const [backupsStopped, setBackupsStopped] = useState<string>();
  const [notice, setNotice] = useState<string | null>(null);

  const local = useRef(workspaces);
  // With no workbooks here, a base would make every workbook on the server look deleted. If this
  // browser lost its copy, that would delete them all, so start from what the server has instead.
  const base = useRef<SyncBase | null>(workspaces.length > 0 ? loadBase() : null);
  const caughtUp = useRef(false); // fetched from the server since this page opened
  const replaceRef = useRef(replace);
  const wantFetch = useRef(true);
  const sync = useRef<() => void>(() => {});

  useEffect(() => {
    replaceRef.current = replace;
  });

  useEffect(() => {
    let stopped = false;
    let busy = false;
    let again = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const apply = (list: HouseholdState[]) => {
      local.current = list;
      replaceRef.current(list);
    };
    const adopt = (revision: number, remote: HouseholdState[]) => {
      const mine = local.current;
      const known = baseFor(revision, base.current);
      if (known !== null && matchesBase(mine, known)) {
        apply(remote);
      } else {
        const { merged, copies } = mergeWorkspaces(known?.hashes ?? null, mine, remote);
        apply(merged);
        if (copies.length > 0) setNotice(copyNotice(copies));
      }
      base.current = { revision, hashes: hashWorkspaces(remote) };
      caughtUp.current = true;
    };

    const fetchAndMerge = async () => {
      const remote = await fetchRemote();
      setBackupsStopped(remote.backupsStopped);
      if (!caughtUp.current || remote.revision !== base.current?.revision) adopt(remote.revision, remote.workspaces);
    };

    const save = async () => {
      const current = base.current;
      if (!current || !caughtUp.current || matchesBase(local.current, current)) return;
      const sent = local.current;
      const res = await fetch(API, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseRevision: current.revision, workspaces: sent }),
        signal: timeout(60_000),
      });
      if (res.status === 404) throw new Unavailable();
      if (res.status === 409) {
        // Another device saved first. Merge with its version, then save again.
        const latest = (await res.json()) as { revision: number; workspaces: HouseholdState[] };
        adopt(latest.revision, latest.workspaces.map(cleanWorkbook));
        again = true;
        return;
      }
      if (res.status === 400 || res.status === 413) {
        throw new Refused(((await res.json()) as { error: string }).error);
      }
      if (!res.ok) throw new Error(`The server answered ${res.status}.`);
      const { revision } = (await res.json()) as { revision: number };
      base.current = { revision, hashes: hashWorkspaces(sent) };
      if (!stopped) saveBase(base.current);
    };

    const run = async () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        do {
          again = false;
          if (wantFetch.current || !caughtUp.current) {
            wantFetch.current = false;
            await fetchAndMerge();
          }
          await save();
        } while (again && !stopped);
        if (!stopped) setStatus('synced');
      } catch (err) {
        if (stopped) return;
        if (err instanceof Unavailable) {
          setStatus('unavailable');
        } else if (err instanceof Refused) {
          setProblem(err.message);
          setStatus('refused');
        } else {
          setStatus('offline');
          wantFetch.current = true;
          clearTimeout(retry);
          retry = setTimeout(() => sync.current(), RETRY_MS);
        }
      } finally {
        busy = false;
        if (!stopped) setReady(true);
      }
    };
    sync.current = () => void run();

    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      wantFetch.current = true;
      sync.current();
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    sync.current();
    return () => {
      stopped = true;
      clearInterval(timer);
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  // Save changes made here shortly after they happen.
  useEffect(() => {
    // App has stored these workbooks by now, so their base can be stored too. If the base went
    // first and the page then failed, the workbooks it lists would look deleted here next time.
    if (base.current) saveBase(base.current);
    if (workspaces === local.current) return;
    local.current = workspaces;
    const timer = setTimeout(() => sync.current(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [workspaces]);

  return { ready, status, problem, backupsStopped, notice, dismissNotice: () => setNotice(null) };
}
