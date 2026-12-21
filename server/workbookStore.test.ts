import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
  beforeEach(async () => {
    const handle = workbookMiddleware(dir);
    server = http.createServer((req, res) => handle(req, res, () => {
      res.statusCode = 404;
      res.end('next');
    }));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const put = (body: unknown, headers: Record<string, string> = {}) => fetch(`${base}/api/workbooks`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

  it('saves and returns workbooks', async () => {
    expect(await (await fetch(`${base}/api/workbooks`)).json()).toEqual({ revision: 0, workspaces: [] });
    const saved = await put({ baseRevision: 0, workspaces: [{ id: 'a' }] });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ revision: 1 });
    expect(await (await fetch(`${base}/api/workbooks`)).json()).toEqual({ revision: 1, workspaces: [{ id: 'a' }] });
  });

  it('answers 409 with the newer workbooks when a save is out of date', async () => {
    await put({ baseRevision: 0, workspaces: [{ id: 'a' }] });
    const stale = await put({ baseRevision: 0, workspaces: [{ id: 'b' }] });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ revision: 1, workspaces: [{ id: 'a' }] });
  });

  it('refuses bad requests', async () => {
    expect((await put({ baseRevision: 0, workspaces: [{ name: 'no id' }] })).status).toBe(400);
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
