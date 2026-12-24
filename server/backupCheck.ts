// A Raspberry Pi can back the workbooks up every hour (see pi/backup.sh). If that stops working,
// nobody would know until they needed a backup, so LedgerHome shows a notice. This looks at when
// backups last worked instead of waiting to be told, because the script might not be running at all.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// systemd keeps this link while the hourly backups are turned on. Without it they were never
// set up, or were stopped on purpose, so there's nothing to say.
const TIMER = '/etc/systemd/system/timers.target.wants/ledgerhome-backup.timer';

// Long enough for a Mac that keeps the backups to be asleep overnight, or away for a day.
const TOO_LONG_MS = 2 * 24 * 60 * 60 * 1000;
// A Pi that has been off for days makes a backup within a few minutes of starting.
const CATCH_UP_SECONDS = 15 * 60;

function changedAt(file: string): number | undefined {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return undefined;
  }
}

/** Says when backups last worked, if they have stopped working. */
export function backupsStopped(timer = TIMER, home?: string): string | undefined {
  if (!fs.existsSync(timer) || os.uptime() < CATCH_UP_SECONDS) return undefined;
  const config = path.join(home ?? os.homedir(), '.config/ledgerhome');
  // If none has ever worked, count from when they were set up.
  const worked = changedAt(path.join(config, 'backup.good')) ?? changedAt(path.join(config, 'backup.env'));
  if (worked === undefined || Date.now() - worked < TOO_LONG_MS) return undefined;
  return new Date(worked).toISOString();
}
