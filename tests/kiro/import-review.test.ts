import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diffScenarios } from '../../src/comparison/diff';
import { validateScenario } from '../../src/domain/validate';

// The packaged tool of power/rehearsal-import-review, started as a child process and spoken to over stdio.
// A copy of the package in a fresh temporary folder is what runs, so nothing in this repository can be loaded by accident.

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const POWER = join(REPO, 'power', 'rehearsal-import-review');
const FIXTURES = join(REPO, 'tests', 'imports', 'fixtures');
const EXAMPLES = join(REPO, 'public', 'examples', 'harbor-hall');
const sheet = (name: string): string => join(FIXTURES, `harbor-hall-${name}.xlsx`);
const example = (name: string): string => join(EXAMPLES, `${name}.json`);
const sha = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

const OFFLINE_PRELOAD = `
const refuse = (name) => () => { throw new Error('network call blocked by the test: ' + name); };
const patch = (target, names, label) => { for (const n of names) if (target && typeof target[n] === 'function') target[n] = refuse(label + '.' + n); };
const net = require('node:net'); const tls = require('node:tls'); const http = require('node:http'); const https = require('node:https');
const dns = require('node:dns'); const http2 = require('node:http2'); const dgram = require('node:dgram');
net.Socket.prototype.connect = refuse('net.Socket.connect');
patch(net, ['connect', 'createConnection'], 'net');
patch(tls, ['connect'], 'tls');
patch(http, ['request', 'get'], 'http');
patch(https, ['request', 'get'], 'https');
patch(http2, ['connect'], 'http2');
patch(dgram, ['createSocket'], 'dgram');
patch(dns, ['lookup', 'resolve', 'resolve4', 'resolve6', 'resolveAny', 'reverse'], 'dns');
patch(dns.promises, ['lookup', 'resolve', 'resolve4', 'resolve6', 'resolveAny', 'reverse'], 'dns.promises');
globalThis.fetch = refuse('fetch');
`;

type Rpc = { id?: number; result?: any; error?: any };
type Session = { call(method: string, params?: unknown): Promise<Rpc>; notify(method: string): void; review(args: unknown): Promise<any>; stop(): Promise<number | null>; stderr(): string };

function start(serverPath: string, preload: string | null, cwd: string): Session {
  const args = [...(preload === null ? [] : ['--require', preload]), serverPath];
  const child = spawn(process.execPath, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map<number, (r: Rpc) => void>();
  let buffer = '';
  let err = '';
  let next = 1;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = buffer.slice(0, i).trim();
      buffer = buffer.slice(i + 1);
      if (line === '') continue;
      const message = JSON.parse(line) as Rpc;
      if (message.id !== undefined) waiting.get(message.id)?.(message);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => { err += chunk; });
  let failure: Error | null = null;
  const exited = new Promise<number | null>((resolve) => {
    child.on('error', (e) => { failure = e; for (const answer of waiting.values()) answer({ error: { message: e.message } }); resolve(null); });
    child.on('close', (code) => resolve(code));
  });
  child.stdin.on('error', () => undefined);
  const session: Session = {
    call(method, params) {
      const id = next++;
      return new Promise<Rpc>((resolve, reject) => {
        if (failure !== null) { reject(new Error(`could not start: ${(failure as Error).message}`)); return; }
        const timer = setTimeout(() => reject(new Error(failure === null ? `no answer to ${method}; stderr: ${err}` : `could not start: ${(failure as Error).message}`)), failure === null ? 8_000 : 0);
        waiting.set(id, (r) => { clearTimeout(timer); resolve(r); });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
    notify(method) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`);
    },
    async review(args) {
      const response = await session.call('tools/call', { name: 'review_workbook', arguments: args });
      expect(response.error, JSON.stringify(response.error)).toBeUndefined();
      const content = response.result.content as { type: string; text: string }[];
      expect(content).toHaveLength(1);
      expect(content[0]?.type).toBe('text');
      return JSON.parse(content[0]?.text as string);
    },
    async stop() {
      if (failure !== null) return null;
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), 5_000);
      const code = await exited;
      clearTimeout(timer);
      return code;
    },
    stderr: () => err,
  };
  return session;
}

let work = '';
let session: Session;
let startFailure: Error | null = null;

/** Every behaviour test goes through here, so a tool that cannot be started fails each of them with the reason. */
function tool(): Session {
  if (startFailure !== null) throw new Error(`the packaged tool could not be started: ${startFailure.message}`);
  return session;
}
const scratch = (name: string, text: string | Buffer): string => {
  const path = join(work, name);
  writeFileSync(path, text);
  return path;
};

beforeAll(async () => {
  work = mkdtempSync(join(tmpdir(), 'rehearsal-import-review-'));
  const installed = join(work, 'installed', 'rehearsal-import-review');
  mkdirSync(join(work, 'installed'), { recursive: true });
  // Only the power folder is copied: no node_modules and no source of this repository sits next to it.
  if (existsSync(POWER)) cpSync(POWER, installed, { recursive: true });
  const server = join(installed, 'server', 'review.cjs');
  const preload = join(work, 'no-network.cjs');
  writeFileSync(preload, OFFLINE_PRELOAD);
  session = start(server, preload, work);
  try {
    await session.call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    session.notify('notifications/initialized');
  } catch (error) {
    startFailure = error as Error;
  }
}, 30_000);

afterAll(async () => {
  if (session !== undefined) await session.stop();
  if (work !== '') rmSync(work, { recursive: true, force: true });
});

describe('1 package and offline launch', () => {
  it('has the plugin fields and an mcp.json that points at the bundled server', () => {
    const plugin = JSON.parse(readFileSync(join(POWER, 'plugin.json'), 'utf8')) as Record<string, unknown>;
    expect(plugin).toEqual({
      $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
      name: 'rehearsal-import-review',
      version: '0.1.0',
      description: 'Preview a workbook import against a saved Rehearsal plan. See which settings would change and which cells need attention.',
      author: { name: 'Rehearsal' },
      keywords: ['workbook import', 'import review', 'spreadsheet changes', 'saved formula value', 'workbook preview', 'imported staffing'],
      license: 'MIT',
    });
    const mcp = JSON.parse(readFileSync(join(POWER, 'mcp.json'), 'utf8')) as Record<string, unknown>;
    expect(mcp).toEqual({
      $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
      mcpServers: { workbook: { type: 'stdio', command: 'node', args: ['${PLUGIN_ROOT}/server/review.cjs'] } },
    });
    const skill = readFileSync(join(POWER, 'skills', 'review-workbook-import', 'SKILL.md'), 'utf8');
    expect(skill).toContain('name: review-workbook-import');
    expect(skill).toContain('description: Review a workbook import against a saved Rehearsal plan. Report changed settings, a changed title, and any cells that block import.');
  });

  it('starts from a copy with the network blocked, lists review_workbook and leaves both inputs byte for byte unchanged', async () => {
    const listed = await tool().call('tools/list');
    const names = (listed.result.tools as { name: string; inputSchema: { required?: string[] } }[]).map((t) => t.name);
    expect(names).toEqual(['review_workbook']);
    expect(listed.result.tools[0].inputSchema.required).toEqual(['planPath', 'workbookPath']);

    const inputs = [example('plus-one-checkin'), sheet('formula-saved'), example('baseline'), sheet('extra-sheet')];
    const before = inputs.map(sha);
    const one = await tool().review({ planPath: inputs[0], workbookPath: inputs[1] });
    const two = await tool().review({ planPath: inputs[2], workbookPath: inputs[3] });
    expect(one.status).toBe('ready');
    expect(two.status).toBe('ready');
    expect(inputs.map(sha)).toEqual(before);
    expect(tool().stderr()).not.toContain('network call blocked');
  });
});

describe('2 valid staffing change', () => {
  it('reports the check-in servers change, the title change and the saved formula cell', async () => {
    const plan = example('plus-one-checkin');
    const result = await tool().review({ planPath: plan, workbookPath: sheet('formula-saved') });
    expect(result).toEqual({
      status: 'ready',
      assumptionChanges: [{ path: 'stations.checkin.servers', before: '2', after: '1' }],
      titleChange: { before: 'Harbor Hall Community Fair: extra check-in staff', after: 'Harbor Hall Community Fair: baseline' },
      formulaCells: ['Stations!C3'],
      ignoredSheets: [],
    });
  });
});

describe('3 title only', () => {
  it('reports a title change and no assumption change, which the app diff alone cannot show', async () => {
    const baseline = JSON.parse(readFileSync(example('baseline'), 'utf8')) as { title: string };
    const renamed = { ...baseline, title: 'Harbor Hall Community Fair: renamed copy' };
    const plan = scratch('renamed.json', `${JSON.stringify(renamed, null, 2)}\n`);
    const result = await tool().review({ planPath: plan, workbookPath: sheet('formula-saved') });
    expect(result.status).toBe('ready');
    expect(result.assumptionChanges).toEqual([]);
    expect(result.titleChange).toEqual({ before: 'Harbor Hall Community Fair: renamed copy', after: 'Harbor Hall Community Fair: baseline' });

    const a = validateScenario(renamed);
    const b = validateScenario(baseline);
    if (!a.ok || !b.ok) throw new Error('the example scenarios must validate');
    const diff = diffScenarios(a.scenario, b.scenario);
    expect(diff.changes).toEqual([]);
    expect(diff.changes.some((c) => c.path === 'title')).toBe(false);
  });
});

describe('4 blocked imports', () => {
  it('gives the formula without a saved value at Stations!C3 with the app repair text and no changes', async () => {
    const result = await tool().review({ planPath: example('plus-one-checkin'), workbookPath: sheet('formula-unsaved') });
    expect(result).toEqual({
      status: 'blocked',
      errors: [{
        code: 'formula-without-value',
        message: 'Stations!C3 (servers) is a formula with no saved value. Open the workbook, let it calculate, save, and import again.',
        cell: 'Stations!C3',
      }],
    });
    expect(result).not.toHaveProperty('assumptionChanges');
    expect(result).not.toHaveProperty('titleChange');
  });

  it('gives missing-sheet when the Stations sheet is absent', async () => {
    const result = await tool().review({ planPath: example('plus-one-checkin'), workbookPath: sheet('missing-stations') });
    expect(result.status).toBe('blocked');
    expect(result.errors).toEqual([{ code: 'missing-sheet', message: 'The workbook has no sheet named "Stations". Sheets found: Arrivals, Settings.' }]);
    expect(Object.keys(result).sort()).toEqual(['errors', 'status']);
  });
});

describe('5 ignored data and limits', () => {
  it('lists an extra sheet by name only', async () => {
    const result = await tool().review({ planPath: example('baseline'), workbookPath: sheet('extra-sheet') });
    expect(result.status).toBe('ready');
    expect(result.ignoredSheets).toEqual(['Attendees']);
    const text = JSON.stringify(result);
    expect(text).not.toMatch(/rows?"/i);
    expect(Object.keys(result).sort()).toEqual(['assumptionChanges', 'formulaCells', 'ignoredSheets', 'status', 'titleChange']);
  });

  it('refuses a file of 2,097,153 bytes before parsing it', async () => {
    const big = scratch('too-big.xlsx', Buffer.alloc(2_097_153, 0x41));
    const result = await tool().review({ planPath: example('baseline'), workbookPath: big });
    expect(result.status).toBe('blocked');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].code).toBe('file-too-large');
    expect(result.errors[0].message).toContain('limit is 2 MiB');
    // The same limit holds for the plan.
    const bigPlan = scratch('too-big.json', Buffer.alloc(2_097_153, 0x20));
    const planResult = await tool().review({ planPath: bigPlan, workbookPath: sheet('formula-saved') });
    expect(planResult.status).toBe('blocked');
    expect(planResult.errors[0].code).toBe('file-too-large');
  });

  it('refuses a network path, a web address and a relative path without touching them', async () => {
    const share = await tool().review({ planPath: '\\\\server\\share\\plan.json', workbookPath: sheet('formula-saved') });
    expect(share.status).toBe('blocked');
    expect(share.errors[0].code).toBe('network-path-refused');
    const slashes = await tool().review({ planPath: example('baseline'), workbookPath: '//server/share/book.xlsx' });
    expect(slashes.errors[0].code).toBe('network-path-refused');
    const web = await tool().review({ planPath: 'https://example.com/plan.json', workbookPath: sheet('formula-saved') });
    expect(web.status).toBe('blocked');
    expect(web.errors[0].code).toBe('web-address-refused');
    const relative = await tool().review({ planPath: 'plan.json', workbookPath: sheet('formula-saved') });
    expect(relative.errors[0].code).toBe('path-not-absolute');
    const missing = await tool().review({ planPath: join(work, 'absent.json'), workbookPath: sheet('formula-saved') });
    expect(missing.errors[0].code).toBe('file-unreadable');
  });
});