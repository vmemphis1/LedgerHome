import { describe, expect, it } from 'vitest';
import { cleanWorkbook } from '../data/periods';
import { createBlankHousehold } from '../data/presets';
import type { HouseholdState } from '../types/finance';
import { baseFor, hashWorkspaces, matchesBase, mergeWorkspaces } from './workbookSync';

const workbook = (name: string): HouseholdState => cleanWorkbook(createBlankHousehold(name, [{ name: 'Me', salaryYearly: 90000 }]));
const renamed = (w: HouseholdState, name: string): HouseholdState => ({ ...w, name });
const ids = (list: HouseholdState[]) => list.map((w) => w.id);

describe('hashWorkspaces', () => {
  it('gives the same fingerprint after saving, loading and cleaning again', () => {
    const w = workbook('Home');
    const reloaded = cleanWorkbook(JSON.parse(JSON.stringify(w)) as HouseholdState);
    expect(hashWorkspaces([reloaded])).toEqual(hashWorkspaces([w]));
  });

  it('changes when a workbook changes', () => {
    const w = workbook('Home');
    expect(hashWorkspaces([renamed(w, 'Other')])[w.id]).not.toBe(hashWorkspaces([w])[w.id]);
  });
});

describe('matchesBase', () => {
  it('notices edits, additions and deletions', () => {
    const a = workbook('A');
    const b = workbook('B');
    const base = { revision: 3, hashes: hashWorkspaces([a, b]) };
    expect(matchesBase([a, b], base)).toBe(true);
    expect(matchesBase([renamed(a, 'A2'), b], base)).toBe(false);
    expect(matchesBase([a], base)).toBe(false);
    expect(matchesBase([a, b, workbook('C')], base)).toBe(false);
  });
});

describe('baseFor', () => {
  const a = workbook('A');
  const base = { revision: 7, hashes: hashWorkspaces([a]) };

  it('keeps the base while the server moves forward', () => {
    expect(baseFor(7, base)).toBe(base);
    expect(baseFor(8, base)).toBe(base);
    expect(baseFor(3, null)).toBeNull();
  });

  it('gives this browser’s workbooks to a server that has started again', () => {
    expect(mergeWorkspaces(base.hashes, [a], []).merged).toEqual([]);
    expect(mergeWorkspaces(baseFor(0, base)?.hashes ?? null, [a], []).merged).toEqual([a]);
  });
});

describe('mergeWorkspaces', () => {
  const a = workbook('A');
  const b = workbook('B');
  const base = hashWorkspaces([a, b]);

  it('takes the server version when only the server changed', () => {
    const { merged, copies } = mergeWorkspaces(base, [a, b], [renamed(a, 'A from phone'), b]);
    expect(merged.map((w) => w.name)).toEqual(['A from phone', 'B']);
    expect(copies).toEqual([]);
  });

  it('keeps this browser’s version when only this browser changed', () => {
    const { merged } = mergeWorkspaces(base, [renamed(a, 'A here'), b], [a, b]);
    expect(merged.map((w) => w.name)).toEqual(['A here', 'B']);
  });

  it('keeps both sides’ changes to different workbooks', () => {
    const { merged, copies } = mergeWorkspaces(base, [renamed(a, 'A here'), b], [a, renamed(b, 'B from phone')]);
    expect(merged.map((w) => w.name)).toEqual(['A here', 'B from phone']);
    expect(copies).toEqual([]);
  });

  it('keeps both versions when both sides changed the same workbook', () => {
    const { merged, copies } = mergeWorkspaces(base, [renamed(a, 'A here'), b], [renamed(a, 'A from phone'), b]);
    expect(merged.map((w) => w.name)).toEqual(['A from phone', 'A here (this device)', 'B']);
    expect(copies).toHaveLength(1);
    expect(copies[0].id).not.toBe(a.id);
    expect(new Set(ids(merged)).size).toBe(merged.length);
  });

  it('adds workbooks created on either side', () => {
    const mine = workbook('Mine');
    const theirs = workbook('Theirs');
    const { merged } = mergeWorkspaces(base, [a, b, mine], [a, b, theirs]);
    expect(ids(merged).sort()).toEqual(ids([a, b, mine, theirs]).sort());
  });

  it('removes a workbook deleted on the other device', () => {
    expect(ids(mergeWorkspaces(base, [a, b], [a]).merged)).toEqual([a.id]);
  });

  it('removes a workbook deleted in this browser', () => {
    expect(ids(mergeWorkspaces(base, [a], [a, b]).merged)).toEqual([a.id]);
  });

  it('keeps a workbook deleted on one side but changed on the other', () => {
    expect(mergeWorkspaces(base, [a], [a, renamed(b, 'B changed')]).merged.map((w) => w.name)).toEqual(['A', 'B changed']);
    expect(mergeWorkspaces(base, [a, renamed(b, 'B changed')], [a]).merged.map((w) => w.name)).toEqual(['A', 'B changed']);
  });

  it('removes every workbook when all were deleted here', () => {
    expect(mergeWorkspaces(base, [], [a, b]).merged).toEqual([]);
  });

  it('combines a browser that never synced with the server without losing anything', () => {
    const mine = workbook('Mine');
    const { merged, copies } = mergeWorkspaces(null, [renamed(a, 'A old copy'), mine], [a, b]);
    expect(merged.map((w) => w.name)).toEqual(['A', 'A old copy (this device)', 'B', 'Mine']);
    expect(copies).toHaveLength(1);
  });

  it('moves a browser’s workbooks to an empty server', () => {
    expect(mergeWorkspaces(null, [a, b], []).merged).toEqual([a, b]);
  });
});
