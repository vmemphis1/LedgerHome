// Keeps workbooks on the computer that runs LedgerHome, so every device that opens it
// sees the same ones. vite.config.ts adds this to the preview server (which the Mac app
// and the Raspberry Pi service run) and to the dev server.
//
//   GET /api/workbooks  ->  { revision, workspaces }, plus backupsStopped if backups on the
//                           Raspberry Pi have stopped working (see backupCheck.ts)
//   PUT /api/workbooks  <-  { baseRevision, workspaces }
//                       ->  { revision }, or 409 with the newer { revision, workspaces },
//                           or 400 with { error } if a workbook is incomplete
//
// Each save bumps the revision. A save based on an older revision is refused, so a
// device can't overwrite changes it hasn't seen. The browser then merges and tries again.
//
// A save replaces every workbook, so it's refused if any of them is incomplete. Reading isn't
// as strict, so a file with a problem in it still opens and the problem can be fixed.

import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';
import { workbooksProblem } from '../src/data/checkWorkbook';
import { backupsStopped } from './backupCheck';

export const API_PATH = '/api/workbooks';
const FILE_NAME = 'workbooks.json';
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
  if (!isRevision(parsed.revision) || !Array.isArray(parsed.workspaces)) {
    throw new Error(`${FILE_NAME} isn't in the expected format.`);
  }
  return { revision: parsed.revision, workspaces: parsed.workspaces };
}

function isRevision(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

// Saves the workbooks if baseRevision is the latest. Otherwise returns what is stored
// now, for the browser to merge with. The previous file is kept as workbooks.json.bak.
export function writeWorkbooks(dir: string, baseRevision: number, workspaces: unknown[]):
  { ok: true; revision: number } | { ok: false; current: StoredWorkbooks } {
  const current = readWorkbooks(dir);
  if (baseRevision !== current.revision) return { ok: false, current };
  const revision = current.revision + 1;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, FILE_NAME);
  const temp = `${file}.tmp`;
  const body = JSON.stringify({ revision, savedAt: new Date().toISOString(), workspaces });
  const fd = fs.openSync(temp, 'w', 0o600);
  try {
    fs.writeFileSync(fd, body);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (current.revision > 0) fs.copyFileSync(file, `${file}.bak`);
  fs.renameSync(temp, file);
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

// Returns null if the request is too large. It's still read to the end, without being kept,
// because a browser that is cut off part way never sees the answer.
function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    let chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) chunks = [];
      else chunks.push(chunk);
    });
    req.on('end', () => resolve(size > MAX_BODY_BYTES ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function save(dir: string, text: string | null, res: ServerResponse): void {
  if (text === null) return send(res, 413, { error: 'The workbooks are too large to save.' });
  let body: { baseRevision?: unknown; workspaces?: unknown };
  try {
    body = JSON.parse(text) ?? {}; // "null" is valid JSON too
  } catch {
    return send(res, 400, { error: "That isn't valid JSON." });
  }
  const { baseRevision, workspaces } = body;
  if (!isRevision(baseRevision)) {
    return send(res, 400, { error: 'baseRevision needs to be the revision this save is based on.' });
  }
  const problem = workbooksProblem(workspaces);
  if (problem) return send(res, 400, { error: problem });
  const result = writeWorkbooks(dir, baseRevision, workspaces as unknown[]);
  if (result.ok) return send(res, 200, { revision: result.revision });
  return send(res, 409, result.current);
}

export function workbookMiddleware(dir = dataDir(), checkBackups = backupsStopped): Connect.NextHandleFunction {
  return (req, res, next) => {
    if ((req.url ?? '').split('?')[0] !== API_PATH) return next();
    if (!requestAllowed(req.headers)) return send(res, 403, { error: 'Not allowed from this address.' });
    if (req.method === 'GET') {
      try {
        return send(res, 200, { ...readWorkbooks(dir), backupsStopped: checkBackups() });
      } catch (err) {
        return send(res, 500, { error: `Couldn't read the saved workbooks. ${(err as Error).message}` });
      }
    }
    if (req.method !== 'PUT') {
      res.setHeader('Allow', 'GET, PUT');
      return send(res, 405, { error: 'Use GET or PUT.' });
    }
    if (!(req.headers['content-type'] ?? '').startsWith('application/json')) {
      return send(res, 415, { error: 'Send JSON.' });
    }
    // An error left uncaught here would stop the server for everyone.
    readBody(req).then((text) => save(dir, text, res)).catch((err: Error) => {
      send(res, 500, { error: `Couldn't save the workbooks. ${err.message}` });
    });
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
