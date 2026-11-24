// MCP server of the rehearsal-import-review power (bundled to power/rehearsal-import-review/server/review.cjs by `npm run build:power`).
// It speaks newline delimited JSON-RPC 2.0 over stdio and has one tool, review_workbook. The import itself is the app's own code:
// openScenarioJson, previewWorkbook with the dependencies the import dialog uses, and diffScenarios. Files are only read, never written.
import { readFile, stat } from 'node:fs/promises';
import { basename, isAbsolute } from 'node:path';
import { createInterface } from 'node:readline';
import { diffScenarios } from '../../src/comparison/diff';
import { scenarioHash } from '../../src/domain/hash';
import { validateScenario } from '../../src/domain/validate';
import { openScenarioJson } from '../../src/imports/scenarioJson';
import { MAX_IMPORT_BYTES, type CellRef, type ImportError } from '../../src/imports/preview';
import { previewWorkbook } from '../../src/imports/xlsx';
import { createPathCache } from '../../src/spatial/path-cache';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type BlockedError = { code: string; message: string; cell?: string };
type Review =
  | { status: 'blocked'; errors: BlockedError[] }
  | {
    status: 'ready';
    assumptionChanges: { path: string; before: string; after: string }[];
    titleChange: { before: string; after: string } | null;
    formulaCells: string[];
    ignoredSheets: string[];
  };

const SERVER_NAME = 'rehearsal-import-review';
const SERVER_VERSION = '0.1.0';
const LIMIT_TEXT = 'the limit is 2 MiB';

const TOOL = {
  name: 'review_workbook',
  description:
    'Preview a workbook import against a saved Rehearsal plan, without applying it. Returns the settings that would change (old value to new value), '
    + 'a changed title, the cells where a formula\'s saved value was used and the sheets that were not read, or the errors that block the import. '
    + 'Both files are only read.',
  inputSchema: {
    type: 'object',
    properties: {
      planPath: { type: 'string', description: 'Absolute local path of the saved plan: a Rehearsal scenario .json file, plain or exported.' },
      workbookPath: { type: 'string', description: 'Absolute local path of one .xlsx workbook with the Arrivals and Stations sheets.' },
    },
    required: ['planPath', 'workbookPath'],
    additionalProperties: false,
  },
};

const blocked = (code: string, message: string, cell?: string): Review => ({ status: 'blocked', errors: [cell === undefined ? { code, message } : { code, message, cell }] });
const cellText = (cell: CellRef): string => `${cell.sheet}!${cell.cell}`;
const mib = (bytes: number): string => (bytes / 1_048_576).toFixed(2);

/** Refuse a web address, a network share and a relative path before the file is touched. */
function refusePath(label: string, path: unknown): Review | null {
  if (typeof path !== 'string' || path.trim() === '') return blocked('bad-input', `${label} must be the absolute path of a local file.`);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return blocked('web-address-refused', `${label} is a web address. Only files on this computer are read.`);
  if (/^[\\/]{2}/.test(path)) return blocked('network-path-refused', `${label} is a network path. Only files on this computer are read.`);
  if (!isAbsolute(path)) return blocked('path-not-absolute', `${label} must be an absolute path.`);
  return null;
}

/** Stat first, refuse a file above the import limit, then read it. */
async function readLimited(label: string, path: string): Promise<{ ok: true; bytes: Buffer } | { ok: false; review: Review }> {
  try {
    const info = await stat(path);
    if (!info.isFile()) return { ok: false, review: blocked('file-unreadable', `${label} is not a file.`) };
    if (info.size > MAX_IMPORT_BYTES) {
      return { ok: false, review: blocked('file-too-large', `${basename(path)} is ${mib(info.size)} MiB; ${LIMIT_TEXT}.`) };
    }
    const bytes = await readFile(path);
    if (bytes.length > MAX_IMPORT_BYTES) {
      return { ok: false, review: blocked('file-too-large', `${basename(path)} is ${mib(bytes.length)} MiB; ${LIMIT_TEXT}.`) };
    }
    return { ok: true, bytes };
  } catch (error) {
    return { ok: false, review: blocked('file-unreadable', `${label} could not be read: ${error instanceof Error ? error.name : 'Error'}.`) };
  }
}

const appError = (error: ImportError): BlockedError => {
  const cell = error.location?.cell;
  return cell === undefined ? { code: error.code, message: error.message } : { code: error.code, message: error.message, cell: cellText(cell) };
};

export async function reviewWorkbook(args: unknown): Promise<Review> {
  const input = (typeof args === 'object' && args !== null ? args : {}) as Record<string, unknown>;
  const refused = refusePath('planPath', input.planPath) ?? refusePath('workbookPath', input.workbookPath);
  if (refused !== null) return refused;
  const planPath = input.planPath as string;
  const workbookPath = input.workbookPath as string;

  const planFile = await readLimited('The plan', planPath);
  if (!planFile.ok) return planFile.review;
  const workbookFile = await readLimited('The workbook', workbookPath);
  if (!workbookFile.ok) return workbookFile.review;

  const opened = await openScenarioJson({ size: planFile.bytes.length, text: async () => planFile.bytes.toString('utf8') });
  if (!opened.ok) return blocked(opened.code, opened.message);
  const current = opened.scenario;

  const bytes = workbookFile.bytes;
  const file = {
    name: basename(workbookPath),
    size: bytes.length,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  } as unknown as File;
  // The same dependencies as the import dialog (src/ui/import/ImportDialog.tsx, read()).
  const preview = await previewWorkbook(file, current, { validate: validateScenario, hash: scenarioHash, pathCache: createPathCache, maxBytes: MAX_IMPORT_BYTES });
  if (preview.errors.length > 0) return { status: 'blocked', errors: preview.errors.map(appError) };
  if (preview.candidate === null) return blocked('file-unreadable', 'The workbook gave no plan to compare.');

  const direct = diffScenarios(current, preview.candidate).changes.filter((change) => !change.derived);
  return {
    status: 'ready',
    assumptionChanges: direct.map((change) => ({ path: change.path, before: change.before, after: change.after })),
    // diffScenarios never lists the title (it is metadata), so the titles are compared here.
    titleChange: current.title === preview.candidate.title ? null : { before: current.title, after: preview.candidate.title },
    formulaCells: preview.formulaCells.map(cellText),
    ignoredSheets: [...preview.sheetsIgnored],
  };
}

type Request = { jsonrpc?: string; id?: number | string | null; method?: string; params?: Record<string, unknown> };

function reply(id: Request['id'], body: { result: Json } | { error: { code: number; message: string } }): void {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: id ?? null, ...body })}\n`);
}

async function handle(request: Request): Promise<void> {
  const { id, method } = request;
  if (id === undefined) return; // a notification such as notifications/initialized needs no answer
  switch (method) {
    case 'initialize': {
      const asked = request.params?.protocolVersion;
      reply(id, { result: {
        protocolVersion: typeof asked === 'string' ? asked : '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      } });
      return;
    }
    case 'ping':
      reply(id, { result: {} });
      return;
    case 'tools/list':
      reply(id, { result: { tools: [TOOL as unknown as Json] } });
      return;
    case 'tools/call': {
      if (request.params?.name !== TOOL.name) {
        reply(id, { error: { code: -32602, message: `Unknown tool: ${String(request.params?.name)}` } });
        return;
      }
      let review: Review;
      try {
        review = await reviewWorkbook(request.params?.arguments);
      } catch (error) {
        review = blocked('review-failed', `The review stopped: ${error instanceof Error ? error.name : 'Error'}.`);
      }
      reply(id, { result: { content: [{ type: 'text', text: JSON.stringify(review) }] } });
      return;
    }
    default:
      reply(id, { error: { code: -32601, message: `Method not found: ${String(method)}` } });
  }
}

let queue: Promise<void> = Promise.resolve();
const lines = createInterface({ input: process.stdin });
lines.on('line', (line) => {
  if (line.trim() === '') return;
  let request: Request;
  try {
    request = JSON.parse(line) as Request;
  } catch {
    reply(null, { error: { code: -32700, message: 'Parse error' } });
    return;
  }
  queue = queue.then(() => handle(request)).catch(() => undefined);
});