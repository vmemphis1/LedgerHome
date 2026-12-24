import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { backupsStopped } from '../server/backupCheck';
import { createBlankHousehold } from '../src/data/presets';

// These run the real script with the real restic, storing backups in a folder that stands in
// for somewhere else. They're skipped on a computer without restic, such as most Macs.
const canRun = process.platform === 'linux' && spawnSync('restic', ['version']).status === 0;

interface Saved { revision: number; workspaces: unknown[] }
interface Result { status: number; output: string }

let root = '';
let emptyStorage = '';

// A pretend Pi, which keeps its backups in `storage`. Without one, it starts a new set.
function pi(storage = '') {
  const home = fs.mkdtempSync(path.join(root, 'pi-'));
  if (!storage) {
    storage = path.join(home, 'storage');
    if (emptyStorage) fs.cpSync(emptyStorage, storage, { recursive: true });
  }
  const file = path.join(home, 'data/workbooks.json');
  const config = path.join(home, '.config/ledgerhome');
  fs.mkdirSync(config, { recursive: true });
  fs.writeFileSync(path.join(config, 'backup.key'), 'a-recovery-key\n');
  fs.writeFileSync(path.join(config, 'backup.env'), `RESTIC_REPOSITORY=${storage}\n`);
  const env = {
    ...process.env, HOME: home, XDG_CACHE_HOME: path.join(home, 'cache'), LEDGERHOME_DATA_DIR: path.dirname(file),
    RESTIC_REPOSITORY: storage, RESTIC_PASSWORD: 'a-recovery-key',
  };
  const run = (command: string, args: string[], input: string) => new Promise<Result>((resolve) => {
    const child = execFile(command, args, { env }, (error, stdout, stderr) => {
      resolve({ status: error ? Number(error.code) : 0, output: stdout + stderr });
    });
    child.stdin?.end(input);
  });
  return {
    home, file, storage,
    last: path.join(config, 'backup.last'),
    good: path.join(config, 'backup.good'),
    restic: (args: string[], input = '') => run('restic', args, input),
    backup: (args: string[], input = '') => run('bash', ['pi/backup.sh', ...args], input),
    // The ID of each backup. Each one is a file in the storage.
    backups: () => fs.readdirSync(path.join(storage, 'snapshots')),
    save(revision: number, ...names: string[]) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const saved: Saved = { revision, workspaces: names.map((name) => createBlankHousehold(name)) };
      fs.writeFileSync(file, JSON.stringify(saved));
      return saved;
    },
    read: () => JSON.parse(fs.readFileSync(file, 'utf8')) as Saved,
  };
}

// Adds a backup from the past, and says what its ID is.
async function oldBackup({ restic, backups }: ReturnType<typeof pi>, time: string, contents: Saved) {
  const before = backups();
  await restic(['backup', '--stdin', '--stdin-filename', 'workbooks.json', '--tag', 'ledgerhome', '--time', time], JSON.stringify(contents));
  return backups().filter((id) => !before.includes(id))[0];
}

describe.skipIf(!canRun)('pi/backup.sh', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerhome-backup-'));
    // Starting a set of backups is slow, so it's done once and copied for each test.
    const first = pi();
    await first.restic(['init']);
    emptyStorage = first.storage;
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it.concurrent('makes backups nobody can read without the key, and puts them back', async () => {
    const { file, storage, backup, save, read } = pi();
    const before = save(7, 'Café budget', 'Holiday house');
    expect(await backup(['now'])).toEqual({ status: 0, output: 'Backed up 2 workbooks.\n' });
    for (const name of fs.readdirSync(storage, { recursive: true, encoding: 'utf8' })) {
      const stored = path.join(storage, name);
      if (fs.statSync(stored).isFile()) expect(fs.readFileSync(stored, 'utf8')).not.toMatch(/budget|workbooks\.json/);
    }

    const after = save(12, 'Emptied by mistake');
    const no = await backup(['restore'], 'no\n');
    expect(no.output).toContain('has 2 workbooks (Café budget, Holiday house).\nThis Pi has 1 workbook (Emptied by mistake).');
    expect(read()).toEqual(after);

    expect((await backup(['restore'], 'yes\n')).status).toBe(0);
    // Newer than what it replaced, so that browsers take it.
    expect(read()).toEqual({ ...before, revision: 13 });
    const folder = path.dirname(file);
    const kept = fs.readdirSync(folder).filter((name) => name.includes('-replaced-'));
    expect(kept.map((name) => JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8')))).toEqual([after]);
  });

  it.concurrent('makes one when the workbooks have changed, and at least one a day', async () => {
    const { last, backup, backups, save } = pi();
    expect((await backup(['timer'])).output).toContain("There's nothing in");
    save(1, 'Home');
    await backup(['timer']);
    expect(await backup(['timer'])).toEqual({ status: 0, output: '' });
    expect(backups()).toHaveLength(1);

    save(2, 'Home', 'Holiday house');
    expect((await backup(['timer'])).output).toBe('Backed up 2 workbooks.\n');
    const yesterday = Date.now() / 1000 - 24 * 60 * 60;
    fs.utimesSync(last, yesterday, yesterday);
    expect((await backup(['timer'])).output).toBe('Backed up 2 workbooks.\n');
  });

  it.concurrent('only thins out older backups after making a good one', async () => {
    const damaged = pi();
    const { file, backup, backups, save, read } = damaged;
    const contents = save(1, 'Home');
    // Three from the same hour, so the last one is kept. Newer versions of restic keep the
    // very first backup as well.
    await oldBackup(damaged, '2020-01-01 10:05:00', contents);
    const middle = await oldBackup(damaged, '2020-01-01 10:20:00', contents);
    const last = await oldBackup(damaged, '2020-01-01 10:35:00', contents);
    fs.writeFileSync(file, JSON.stringify(contents).slice(0, 200));
    const result = await backup(['now']);
    expect(result.status).toBe(1);
    expect(result.output).toContain("missing or damaged, so they weren't backed up");
    expect(backups()).toHaveLength(3);

    expect((await backup(['restore'], 'yes\n')).output).toContain('This Pi has no workbooks that can be read.');
    expect(read()).toEqual(contents);
    expect((await backup(['now'])).status).toBe(0);
    expect(backups()).toContain(last);
    expect(backups()).not.toContain(middle);

    fs.rmSync(file);
    expect((await backup(['timer'])).status).toBe(1);
  });

  it.concurrent('lets LedgerHome see when backups stop working', async () => {
    vi.spyOn(os, 'uptime').mockReturnValue(24 * 60 * 60);
    const { home, file, good, backup, save } = pi();
    const stopped = () => backupsStopped('pi/backup.sh', home); // any file stands in for the timer
    const daysAgo = Math.floor(Date.now() / 1000) - 3 * 24 * 60 * 60;
    const then = new Date(daysAgo * 1000).toISOString();
    const waitThreeDays = () => fs.utimesSync(good, daysAgo, daysAgo);

    // Nothing to back up yet, then a new workbook, then no changes. All of those are fine.
    for (const names of [[], ['Home'], []]) {
      if (names.length > 0) save(1, ...names);
      await backup(['timer']);
      expect(stopped()).toBeUndefined();
      waitThreeDays();
      expect(stopped()).toBe(then);
    }

    fs.writeFileSync(file, 'damaged');
    await backup(['timer']);
    expect(stopped()).toBe(then);
    save(2, 'Home');
    await backup(['now']);
    expect(stopped()).toBeUndefined();
  });

  it.concurrent('brings the workbooks to a new Pi', async () => {
    const old = pi();
    const earlier = await oldBackup(old, '2026-01-01 10:00:00', old.save(40, 'First'));
    const latest = old.save(41, 'First', 'Second');
    await oldBackup(old, '2026-02-01 10:00:00', latest);

    const replacement = pi(old.storage);
    const missing = await replacement.backup(['restore', 'abc'], 'yes\n');
    expect(missing.output).toContain('There are no backups with the ID abc.');
    expect((await replacement.backup(['restore'], 'yes\n')).status).toBe(0);
    expect(replacement.read()).toEqual(latest);
    await replacement.backup(['restore', earlier.slice(0, 8)], 'yes\n');
    expect(replacement.read()).toMatchObject({ revision: 42, workspaces: [{ name: 'First' }] });
  });
});
