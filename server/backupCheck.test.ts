import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backupsStopped } from './backupCheck';

describe('backupsStopped', () => {
  let home: string;
  let timer: string;
  const uptime = vi.spyOn(os, 'uptime');
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerhome-check-'));
    timer = path.join(home, 'timer');
    fs.writeFileSync(timer, '');
    fs.mkdirSync(path.join(home, '.config/ledgerhome'), { recursive: true });
    uptime.mockReturnValue(24 * 60 * 60);
  });
  afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

  // Makes one of the backup script's files look as if it was last changed this many hours ago.
  function changed(name: string, hours: number): string {
    const file = path.join(home, '.config/ledgerhome', name);
    const time = Math.floor(Date.now() / 1000) - hours * 60 * 60;
    fs.writeFileSync(file, '');
    fs.utimesSync(file, time, time);
    return new Date(time * 1000).toISOString();
  }

  it('says when backups last worked, once that was over two days ago', () => {
    changed('backup.env', 1000);
    changed('backup.good', 47);
    expect(backupsStopped(timer, home)).toBeUndefined();
    const worked = changed('backup.good', 49);
    expect(backupsStopped(timer, home)).toBe(worked);
  });

  it('counts from when they were set up, if none has ever worked', () => {
    changed('backup.env', 47);
    expect(backupsStopped(timer, home)).toBeUndefined();
    const setUp = changed('backup.env', 49);
    expect(backupsStopped(timer, home)).toBe(setUp);
  });

  it('says nothing if backups were stopped on purpose or never set up', () => {
    expect(backupsStopped(timer, home)).toBeUndefined();
    changed('backup.good', 49);
    fs.rmSync(timer);
    expect(backupsStopped(timer, home)).toBeUndefined();
  });

  it('gives a Pi that was turned off for days a few minutes to catch up', () => {
    const worked = changed('backup.good', 200);
    uptime.mockReturnValue(5 * 60);
    expect(backupsStopped(timer, home)).toBeUndefined();
    uptime.mockReturnValue(20 * 60);
    expect(backupsStopped(timer, home)).toBe(worked);
  });
});
