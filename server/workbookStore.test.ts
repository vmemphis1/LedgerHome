import { createBlankHousehold } from '../src/data/presets';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HISTORY_LIMIT, hostName, readWorkbooks, requestAllowed, workbookMiddleware, writeWorkbooks } from './workbookStore';

const a = { ...createBlankHousehold('Sample', [{ name: 'Kim' }]), id: 'a' };
const phone = { ...a, name: 'phone' };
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
    expect(writeWorkbooks(data, 0, [a])).toEqual({ ok: true, revision: 1 });
    expect(writeWorkbooks(data, 1, [{ ...a, name: 'two' }])).toEqual({ ok: true, revision: 2 });
    expect(readWorkbooks(data)).toEqual({ revision: 2, workspaces: [{ ...a, name: 'two' }] });
    const backup = JSON.parse(fs.readFileSync(path.join(data, 'workbooks.json.bak'), 'utf8'));
    expect(backup.revision).toBe(1);
    expect(fs.statSync(path.join(data, 'workbooks.json')).mode & 0o777).toBe(0o600);
    expect(fs.readdirSync(data).sort()).toEqual(['.ledgerhome-history', 'workbooks.json', 'workbooks.json.bak']);
  });

  it('rotates private snapshots, preserving unrelated files and valid recovery data', () => {
    writeWorkbooks(dir, 0, [a]);
    writeWorkbooks(dir, 1, [phone]);
    const folder = path.join(dir, '.ledgerhome-history');
    fs.writeFileSync(path.join(folder, 'keep.json'), 'unrelated');
    for (let i = 2; i <= HISTORY_LIMIT + 2; i++) writeWorkbooks(dir, i, [a]);
    const files = fs.readdirSync(folder).filter(name => name !== 'keep.json');
    expect(files).toHaveLength(HISTORY_LIMIT);
    expect(fs.existsSync(path.join(folder, 'keep.json'))).toBe(true);
    const restored = path.join(dir, 'restore');
    fs.mkdirSync(restored);
    const revisions = files.map(name => {
      const file = path.join(folder, name);
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      fs.copyFileSync(file, path.join(restored, 'workbooks.json'));
      return readWorkbooks(restored).revision;
    });
    expect(Math.min(...revisions)).toBe(3);
    expect(Math.max(...revisions)).toBe(HISTORY_LIMIT + 2);
  });

  it('fails closed on an invalid store or a backup failure', () => {
    writeWorkbooks(dir, 0, [a]);
    fs.writeFileSync(path.join(dir, '.ledgerhome-history'), 'blocked');
    expect(() => writeWorkbooks(dir, 1, [phone])).toThrow();
    expect(readWorkbooks(dir).workspaces).toEqual([a]);
    const file = path.join(dir, 'workbooks.json');
    const corrupt = JSON.stringify({ revision: 1, workspaces: [{ id: 'invalid' }] });
    fs.writeFileSync(file, corrupt);
    expect(() => writeWorkbooks(dir, 1, [])).toThrow();
    expect(fs.readFileSync(file, 'utf8')).toBe(corrupt);
  });

  it('refuses a save based on an older revision and returns the newer one', () => {
    writeWorkbooks(dir, 0, [a]);
    writeWorkbooks(dir, 1, [phone]);
    expect(writeWorkbooks(dir, 1, [{ ...a, name: 'mac' }])).toEqual({
      ok: false,
      current: { revision: 2, workspaces: [phone] },
    });
    expect(readWorkbooks(dir).workspaces).toEqual([phone]);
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
    const saved = await put({ baseRevision: 0, workspaces: [a] });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ revision: 1 });
    expect(await (await fetch(`${base}/api/workbooks`)).json()).toEqual({ revision: 1, workspaces: [a] });
  });

  it('answers 409 with the newer workbooks when a save is out of date', async () => {
    await put({ baseRevision: 0, workspaces: [a] });
    const stale = await put({ baseRevision: 0, workspaces: [{ ...a, id: 'b' }] });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ revision: 1, workspaces: [a] });
  });

  it('refuses bad requests', async () => {
    expect((await put({ baseRevision: 0, workspaces: [{ name: 'no id' }] })).status).toBe(400);
    expect((await put({ workspaces: [] })).status).toBe(400);
    expect((await fetch(`${base}/api/workbooks`, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status).toBe(415);
    expect((await fetch(`${base}/api/workbooks`, { method: 'POST' })).status).toBe(405);
    expect((await put({ baseRevision: 0, workspaces: [] }, { Origin: 'http://evil.example' })).status).toBe(403);
    expect(readWorkbooks(dir).revision).toBe(0);
  });

  it('rejects malformed and nested invalid payloads without replacing or archiving data', async () => {
    expect((await put({ baseRevision: 0, workspaces: [a] })).status).toBe(200);
    for (const body of [
      null, [], { baseRevision: -1, workspaces: [] }, { baseRevision: 1.5, workspaces: [] },
      { baseRevision: 1e20, workspaces: [] }, { baseRevision: 1, workspaces: [a, a] },
      ...[
        { id: 'only' }, { ...a, id: '   ' }, { ...a, assets: {} }, { ...a, members: [null] },
        { ...a, spendingCategories: [false] }, { ...a, rates: { ...a.rates, taxBrackets: [42] } },
        { ...a, savedRates: [{ ...a.rates, medicareLevyRate: '0.2' }] },
        { ...a, portfolioPlan: { ...a.portfolioPlan, purchasesPerYear: 0 } },
        { ...a, members: [a.members[0], a.members[0]] },
        { ...a, members: [{ ...a.members[0], salaryYearly: '100' }] },
        { ...a, scenarios: [{ id: 's', name: 'Sample', symbol: '$', source: '', inputs: {} }] },
      ].map(item => ({ baseRevision: 1, workspaces: [item] })),
    ]) expect((await put(body)).status).toBe(400);
    for (const body of ['{', JSON.stringify({ baseRevision: 1, workspaces: [a] }).replace('"salaryYearly":0', '"salaryYearly":1e999')]) {
      expect((await fetch(base + '/api/workbooks', { method: 'PUT', body, headers: { 'Content-Type': 'application/json' } })).status).toBe(400);
    }
    expect(readWorkbooks(dir)).toEqual({ revision: 1, workspaces: [a] });
    expect(fs.readdirSync(dir)).toEqual(['workbooks.json']);
  });

  it('accepts legacy settings, manual deductions and unlinked holdings without rewriting them', async () => {
    const legacy = {
      ...a, members: [{ ...a.members[0], otherDeductions: 12 }],
      rates: { ...a.rates, depositGuaranteeLimitPerPerson: 100 },
      portfolioPlan: { ...a.portfolioPlan, lumpSumAtStart: 1000 },
      etfTargets: [{ id: 'e', ticker: 'ABC', name: 'Sample', targetSharePct: 100, managementFeePct: 0, expectedReturnBeforeFeesPct: 4 }],
    };
    expect((await put({ baseRevision: 0, workspaces: [legacy] })).status).toBe(200);
    expect(readWorkbooks(dir).workspaces).toEqual([legacy]);
  });

  it('leaves other paths to the rest of the server', async () => {
    expect(await (await fetch(`${base}/index.html`)).text()).toBe('next');
  });
});
