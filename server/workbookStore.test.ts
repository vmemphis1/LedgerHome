import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBlankHousehold } from '../src/data/presets';
import { hostName, readWorkbooks, requestAllowed, workbookMiddleware, writeWorkbooks } from './workbookStore';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerhome-store-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('readWorkbooks and writeWorkbooks', () => {
  it('starts empty at revision 0 without making any files', () => {
    expect(readWorkbooks(path.join(dir, 'data'))).toEqual({ revision: 0, workspaces: [] });
    expect(fs.existsSync(path.join(dir, 'data'))).toBe(false);
  });

  it('saves, counts revisions and keeps the previous file', () => {
    const data = path.join(dir, 'data');
    expect(writeWorkbooks(data, 0, [{ id: 'a' }])).toEqual({ ok: true, revision: 1 });
    expect(writeWorkbooks(data, 1, [{ id: 'a', name: 'two' }])).toEqual({ ok: true, revision: 2 });
    expect(readWorkbooks(data)).toEqual({ revision: 2, workspaces: [{ id: 'a', name: 'two' }] });
    const backup = JSON.parse(fs.readFileSync(path.join(data, 'workbooks.json.bak'), 'utf8'));
    expect(backup.revision).toBe(1);
    expect(fs.statSync(path.join(data, 'workbooks.json')).mode & 0o777).toBe(0o600);
    expect(fs.readdirSync(data).sort()).toEqual(['workbooks.json', 'workbooks.json.bak']);
  });

  it('refuses a save based on an older revision and returns the newer one', () => {
    writeWorkbooks(dir, 0, [{ id: 'a' }]);
    writeWorkbooks(dir, 1, [{ id: 'a', name: 'phone' }]);
    expect(writeWorkbooks(dir, 1, [{ id: 'a', name: 'mac' }])).toEqual({
      ok: false,
      current: { revision: 2, workspaces: [{ id: 'a', name: 'phone' }] },
    });
    expect(readWorkbooks(dir).workspaces).toEqual([{ id: 'a', name: 'phone' }]);
  });
});

describe('requestAllowed', () => {
  const hosts = ['localhost', '127.0.0.1', '::1', 'pi400', 'pi400.tail1234.ts.net'];

  it('reads host names with and without ports', () => {
    expect(hostName('Pi400:5173')).toBe('pi400');
    expect(hostName('[::1]:5173')).toBe('::1');
    expect(hostName('localhost')).toBe('localhost');
  });

  it('accepts this machine and listed names, and refuses others', () => {
    expect(requestAllowed({ host: '127.0.0.1:5173' }, hosts)).toBe(true);
    expect(requestAllowed({ host: 'pi400:5173' }, hosts)).toBe(true);
    expect(requestAllowed({ host: 'pi400.tail1234.ts.net:5173' }, hosts)).toBe(true);
    expect(requestAllowed({ host: 'evil.example:5173' }, hosts)).toBe(false);
    expect(requestAllowed({}, hosts)).toBe(false);
  });

  it('refuses pages from other websites', () => {
    expect(requestAllowed({ host: 'pi400:5173', origin: 'http://pi400:5173' }, hosts)).toBe(true);
    expect(requestAllowed({ host: 'pi400:5173', origin: 'http://evil.example' }, hosts)).toBe(false);
    expect(requestAllowed({ host: 'pi400:5173', origin: 'null' }, hosts)).toBe(false);
  });
});

describe('workbookMiddleware', () => {
  let server: http.Server;
  let base: string;
  let backupsStopped: string | undefined;
  beforeEach(async () => {
    backupsStopped = undefined;
    const handle = workbookMiddleware(dir, () => backupsStopped);
    server = http.createServer((req, res) => handle(req, res, () => {
      res.statusCode = 404;
      res.end('next');
    }));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const send = (body: string, headers: Record<string, string> = {}) => fetch(`${base}/api/workbooks`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body,
  });
  const put = (body: unknown, headers?: Record<string, string>) => send(JSON.stringify(body), headers);
  const workbook = (name: string) => createBlankHousehold(name, [{ name: 'Kim', salaryYearly: 90000 }]);

  it('saves and returns workbooks', async () => {
    const home = workbook('Home');
    expect(await (await fetch(`${base}/api/workbooks`)).json()).toEqual({ revision: 0, workspaces: [] });
    const saved = await put({ baseRevision: 0, workspaces: [home] });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ revision: 1 });
    expect(await (await fetch(`${base}/api/workbooks`)).json()).toEqual({ revision: 1, workspaces: [home] });
  });

  it('answers 409 with the newer workbooks when a save is out of date', async () => {
    const first = workbook('First');
    await put({ baseRevision: 0, workspaces: [first] });
    const stale = await put({ baseRevision: 0, workspaces: [workbook('Second')] });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ revision: 1, workspaces: [first] });
  });

  it('refuses a save if any workbook is incomplete, says why, and keeps what is stored', async () => {
    const home = workbook('Home');
    await put({ baseRevision: 0, workspaces: [home] });
    const stored = fs.readFileSync(path.join(dir, 'workbooks.json'), 'utf8');

    const damaged = { ...workbook('Holiday house'), members: [{ ...home.members[0], salaryYearly: '90000' }] };
    const refused = await put({ baseRevision: 1, workspaces: [home, damaged] });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: '"Kim" in members of "Holiday house" needs a number for salaryYearly.' });
    expect((await put({ baseRevision: 1, workspaces: [{ id: home.id }] })).status).toBe(400);
    expect((await put({ baseRevision: 1, workspaces: [home, home] })).status).toBe(400);
    expect((await put({ baseRevision: 1, workspaces: { home } })).status).toBe(400);

    expect(fs.readFileSync(path.join(dir, 'workbooks.json'), 'utf8')).toBe(stored);
    expect(fs.readdirSync(dir)).toEqual(['workbooks.json']);
  });

  it('answers anything else it is sent, and keeps running', async () => {
    for (const body of ['null', '5', '"text"', '[]', '{}', '[null]', '{"baseRevision":0}', 'not json', '']) {
      expect((await send(body)).status, body).toBe(400);
    }
    for (const revision of ['-1', '0.5', '1e999', '"0"', 'null']) {
      expect((await send(`{"baseRevision":${revision},"workspaces":[]}`)).status, revision).toBe(400);
    }
    const large = await send(' '.repeat(50 * 1024 * 1024 + 1));
    expect(large.status).toBe(413);
    expect(await large.json()).toEqual({ error: 'The workbooks are too large to save.' });
    expect((await fetch(`${base}/api/workbooks`)).status).toBe(200);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('still opens a file with a problem in it, so the problem can be fixed', async () => {
    const damaged = { ...workbook('Home'), name: 5 };
    writeWorkbooks(dir, 0, [damaged]);
    expect(await (await fetch(`${base}/api/workbooks`)).json()).toEqual({ revision: 1, workspaces: [damaged] });
    expect((await put({ baseRevision: 1, workspaces: [{ ...damaged, name: 'Home' }] })).status).toBe(200);
  });

  it('says when backups have stopped working', async () => {
    backupsStopped = '2026-12-20T03:05:00.000Z';
    expect(await (await fetch(`${base}/api/workbooks`)).json()).toEqual({ revision: 0, workspaces: [], backupsStopped });
  });

  it('refuses bad requests', async () => {
    expect((await put({ workspaces: [] })).status).toBe(400);
    expect((await fetch(`${base}/api/workbooks`, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status).toBe(415);
    expect((await fetch(`${base}/api/workbooks`, { method: 'POST' })).status).toBe(405);
    expect((await put({ baseRevision: 0, workspaces: [] }, { Origin: 'http://evil.example' })).status).toBe(403);
    expect(readWorkbooks(dir).revision).toBe(0);
  });

  it('leaves other paths to the rest of the server', async () => {
    expect(await (await fetch(`${base}/index.html`)).text()).toBe('next');
  });
});
