// Keeps workbooks on the computer that runs LedgerHome, so every device that opens it
// sees the same ones. vite.config.ts adds this to the preview server (which the Mac app
// and the Raspberry Pi service run) and to the dev server.
//
//   GET /api/workbooks  ->  { revision, workspaces }
//   PUT /api/workbooks  <-  { baseRevision, workspaces }
//                       ->  { revision }, or 409 with the newer { revision, workspaces }
//
// Each save bumps the revision. A save based on an older revision is refused, so a
// device can't overwrite changes it hasn't seen. The browser then merges and tries again.

import { randomUUID } from 'node:crypto';
import { isWorkspaceList } from '../src/storage/workbookSchema';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';

export const API_PATH = '/api/workbooks';
const FILE_NAME = 'workbooks.json';
const HISTORY = '.ledgerhome-history';
export const HISTORY_LIMIT = 10;
export { isWorkspaceList };

function revisionValid(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
const MAX_BODY_BYTES = 50 * 1024 * 1024;

export interface StoredWorkbooks {
  revision: number;
  workspaces: unknown[];
}

export function dataDir(): string {
  return path.resolve(process.env.LEDGERHOME_DATA_DIR || 'data');
}

export function readWorkbooks(dir: string): StoredWorkbooks {
  let raw: string;
  try {
    raw = fs.readFileSync(path.join(dir, FILE_NAME), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { revision: 0, workspaces: [] };
    throw err;
  }
  const parsed = JSON.parse(raw) as Partial<StoredWorkbooks>;
  if (!parsed || !revisionValid(parsed.revision) || !isWorkspaceList(parsed.workspaces)) {
    throw new Error(`${FILE_NAME} isn't in the expected format.`);
  }
  return { revision: parsed.revision, workspaces: parsed.workspaces };
}

// Only publish complete files. Never overwrite a version, even after an older
// revision is restored. Restrict permissions independently of the original file.
function atomicWrite(file: string, body: string) {
  const temp = file + '.' + randomUUID() + '.tmp';
  const fd = fs.openSync(temp, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(fd, body);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function archive(dir: string, file: string, revision: number) {
  const folder = path.join(dir, HISTORY);
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(folder).isDirectory()) throw new Error('Invalid backup directory.');
  const previous = fs.readFileSync(file, 'utf8');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const name = `workbooks-${stamp}-r${revision}-${randomUUID()}.json`;
  atomicWrite(file + '.bak', previous);
  const snapshot = path.join(folder, name);
  atomicWrite(snapshot, previous);
  return snapshot;
}

function pruneHistory(folder: string) {
  const versions = fs.readdirSync(folder)
    .filter(entry => /^workbooks-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-r\d+-[a-f0-9-]{36}\.json$/.test(entry))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  for (const old of versions.slice(0, -HISTORY_LIMIT)) {
    fs.unlinkSync(path.join(folder, old));
  }
}

// Saves the workbooks if baseRevision is the latest. Otherwise returns what is stored
// now, for the browser to merge with. The previous file is kept as workbooks.json.bak.
export function writeWorkbooks(dir: string, baseRevision: number, workspaces: unknown[]):
  { ok: true; revision: number } | { ok: false; current: StoredWorkbooks } {
  if (!revisionValid(baseRevision) || !isWorkspaceList(workspaces)) throw new Error('Invalid workbook save.');
  const current = readWorkbooks(dir);
  if (baseRevision !== current.revision) return { ok: false, current };
  const revision = current.revision + 1;
  if (!revisionValid(revision)) throw new Error('Invalid revision.');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, FILE_NAME);
  const body = JSON.stringify({ revision, savedAt: new Date().toISOString(), workspaces });
  const snapshot = fs.existsSync(file) ? archive(dir, file, current.revision) : null;
  try {
    atomicWrite(file, body);
  } catch (error) {
    // Failed retries must not displace older versions with duplicate snapshots.
    if (snapshot) fs.unlinkSync(snapshot);
    throw error;
  }
  if (snapshot) {
    try {
      pruneHistory(path.dirname(snapshot));
    } catch {
      // The save has committed. Retry retention on the next successful save.
      console.warn('Unable to rotate LedgerHome backup history.');
    }
  }
  return { ok: true, revision };
}

// Requests must be addressed to this machine or to a name in EXTRA_ALLOWED_HOSTS. Vite runs
// this before its own host check, so it checks for itself. That blocks DNS rebinding.
export function allowedHosts(): string[] {
  const extra = (process.env.EXTRA_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase());
  return ['localhost', '127.0.0.1', '::1', ...extra.filter(Boolean)];
}

export function hostName(host: string): string {
  const value = host.trim().toLowerCase();
  if (value.startsWith('[')) return value.slice(1, value.indexOf(']'));
  return value.replace(/:\d+$/, '');
}

export function requestAllowed(headers: IncomingMessage['headers'], hosts = allowedHosts()): boolean {
  const host = headers.host;
  if (!host || !hosts.includes(hostName(host))) return false;
  // Browsers send Origin with writes. A page from another website has a different one.
  const origin = headers.origin;
  if (origin !== undefined) {
    try {
      if (new URL(origin).host.toLowerCase() !== host.toLowerCase()) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('too large'));
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function workbookMiddleware(dir = dataDir()): Connect.NextHandleFunction {
  return (req, res, next) => {
    if ((req.url ?? '').split('?')[0] !== API_PATH) return next();
    if (!requestAllowed(req.headers)) return send(res, 403, { error: 'Not allowed from this address.' });
    if (req.method === 'GET') {
      try {
        return send(res, 200, readWorkbooks(dir));
      } catch {
        return send(res, 500, { error: "Couldn't read the saved workbooks. Check the data folder or restore a backup." });
      }
    }
    if (req.method !== 'PUT') {
      res.setHeader('Allow', 'GET, PUT');
      return send(res, 405, { error: 'Use GET or PUT.' });
    }
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return send(res, 415, { error: 'Send JSON.' });
    }
    readBody(req).then((text) => {
      let body: { baseRevision?: unknown; workspaces?: unknown };
      try {
        body = JSON.parse(text);
      } catch {
        return send(res, 400, { error: "That isn't valid JSON." });
      }
      if (!body || !revisionValid(body.baseRevision) || !isWorkspaceList(body.workspaces)) {
        return send(res, 400, { error: 'Expected baseRevision and a list of workbooks.' });
      }
      try {
        const result = writeWorkbooks(dir, body.baseRevision, body.workspaces);
        if (result.ok) return send(res, 200, { revision: result.revision });
        return send(res, 409, result.current);
      } catch {
        return send(res, 500, { error: "Couldn't save the workbooks. Check the data folder and available space." });
      }
    }, () => send(res, 413, { error: 'That is too large to save.' }));
  };
}

export function workbookStorePlugin(): Plugin {
  return {
    name: 'ledgerhome-workbook-store',
    configureServer(server) {
      server.middlewares.use(workbookMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(workbookMiddleware());
    },
  };
}
