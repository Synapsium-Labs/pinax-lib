// The bridge protocol's single definition and its fixtures (docserver L3, Task 1; plan Reference §8, FD8, FD11; rows U9
// and the bridge cases). src/frame/protocol.ts is the one table both parsers read: the frame's (parent-to-frame) and
// `./host`'s (frame-to-parent). conformance/bridge-cases.json is the wire as fixtures, for the first consumer's own parser:
// labelled messages with a verdict each, and timed sequences for the bucket reading of the parent's limits (ruling R5).
//
// This file holds two references written here, independent of any shipped parser: a parser of Reference §6.3, §6.5 and
// §11.3 that must agree with every message verdict, and a token bucket that must agree with every timed sequence. Task 9's
// limiter and parser must agree with the same fixtures. Every non-ASCII character in a string is written as an escape
// (ruling R6), the section sign of a title excepted (test/frame-fragment.test.ts scans for one written raw).
import { readFileSync } from 'node:fs';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  BRIDGE_LIMITS,
  BRIDGE_PROTOCOL,
  DOC_FIELDS,
  ERROR_WHY,
  FRAME_ACCEPTS,
  isAnchorToken,
  isFragmentId,
  OP_KEYS,
  pngBytesOfBase64,
  PREF_KEYS,
  type BridgeStoreKey,
  type FrameToParent,
  type ParentToFrame,
} from '../src/frame/index.js';
// The wire helpers the frame runtime and `./host` read inside the package: never part of `./frame`'s public surface.
import { COMMAND_OPS, FRAME_OPS, FRAME_PREF_VALUES, isBridgeStoreKey, isFullSha, isProgressThousandths, PARENT_OPS, PLACE_KINDS, PROGRESS_SOURCE, READER_ACTS, READING_MODES } from '../src/frame/protocol.js';

const ROOT = new URL('../', import.meta.url);
const readText = (rel: string): string => readFileSync(new URL(rel, ROOT), 'utf8');

describe('tsconfig.frame.json: ./frame and ./highlight typecheck with no DOM (Reference §12)', () => {
  it('extends the base, includes src/frame and src/highlight, and has lib ES2022 alone and no ambient types', () => {
    const cfg = JSON.parse(readText('tsconfig.frame.json')) as { extends: string; compilerOptions: Record<string, unknown>; include: string[] };
    expect(cfg.extends).toBe('./tsconfig.json');
    expect(cfg.include).toEqual(['src/frame', 'src/highlight']);
    expect(cfg.compilerOptions['lib']).toEqual(['ES2022']);
    expect(cfg.compilerOptions['types']).toEqual([]);
  });
});

describe("./frame's entry: the wire names of Reference §1 and Task 1's Produces, and no internal helper (FD20)", () => {
  // Every export of the entry is semver surface from v1 (FD20: removing or reshaping one is a major). The helpers below
  // serve the frame runtime and `./host`, which import them from protocol.ts inside the package.
  const INTERNAL = ['FRAME_OPS', 'PARENT_OPS', 'FRAME_PREF_VALUES', 'FULL_SHA_SOURCE', 'isBridgeStoreKey', 'isFullSha', 'FramePrefValues', 'PrefKey'];

  it('exports the wire constants and the grammar that Reference §1 and Produces name', async () => {
    const entry = (await import('../src/frame/index.js')) as Record<string, unknown>;
    for (const name of ['BRIDGE_PROTOCOL', 'SEED_SCHEMA', 'BRIDGE_LIMITS', 'PREF_KEYS', 'DOC_FIELDS', 'OP_KEYS', 'FRAME_ACCEPTS', 'FRAGMENT_ID_GRAMMAR', 'isFragmentId']) {
      expect(Object.keys(entry), name).toContain(name);
    }
  });

  it('exports none of the internal wire helpers, as a value or as a type', async () => {
    const entry = (await import('../src/frame/index.js')) as Record<string, unknown>;
    expect(Object.keys(entry).filter((k) => INTERNAL.includes(k))).toEqual([]);
    const text = readText('src/frame/index.ts').replace(/^\/\/.*$/gm, '');
    expect(INTERNAL.filter((name) => new RegExp(`\\b${name}\\b`).test(text))).toEqual([]);
  });

  it('the scan sees a name the entry does export (its control)', () => {
    expect(/\bOP_KEYS\b/.test(readText('src/frame/index.ts'))).toBe(true);
  });
});

describe('U9 BRIDGE_LIMITS: exactly Reference §8.4 (ruling R5)', () => {
  it('the parent reads its limits as token buckets, and the frame paces by a sliding window that neither reading refuses', () => {
    expect(BRIDGE_LIMITS).toEqual({
      bucketCapacity: 40,
      bucketRefillPerSecond: 20,
      storeSetBucketCapacity: 10,
      storeSetRefillPerSecond: 10,
      changesInFlight: 1,
      coalesceMs: 250,
      progressWindowMs: 250,
      readerWindowMs: 250,
      readerActiveMs: 60000,
      refusalsToClose: 16,
      valueMaxBytes: 65536,
      copyMaxBytes: 65536,
      hashMaxCodeUnits: 256,
      hrefMaxChars: 4096,
      storeBudgetBytes: 1048576,
      mermaidMaxChars: 8388608,
      changesTimeoutMs: 30000,
      frameWindowMs: 1000,
      frameMaxPerWindow: 16,
      frameStoreSetMaxPerWindow: 8,
      frameCopyMaxPerWindow: 4,
      frameChangesTimeoutMs: 35000,
      printFiguresMax: 64,
      printFigurePngMaxBytes: 1048576,
      printFiguresTotalMaxBytes: 16777216,
      printFigureSideMaxPx: 2048,
    });
    expect(Object.isFrozen(BRIDGE_LIMITS)).toBe(true);
  });

  it('the frame window fits under the strict reading of both parent limits, and the frame outlasts the parent on changes', () => {
    const L = BRIDGE_LIMITS;
    expect(L.frameWindowMs).toBe(1000);
    expect(L.frameMaxPerWindow).toBeLessThanOrEqual(Math.min(L.bucketCapacity, L.bucketRefillPerSecond));
    expect(L.frameStoreSetMaxPerWindow).toBeLessThanOrEqual(Math.min(L.storeSetBucketCapacity, L.storeSetRefillPerSecond));
    expect(L.frameCopyMaxPerWindow).toBeLessThanOrEqual(L.frameMaxPerWindow);
    expect(L.frameChangesTimeoutMs).toBeGreaterThan(L.changesTimeoutMs);
  });

  it('the hash cap is the fragment grammar\'s', () => {
    expect(BRIDGE_LIMITS.hashMaxCodeUnits).toBe(256);
    expect(isFragmentId('x'.repeat(BRIDGE_LIMITS.hashMaxCodeUnits))).toBe(true);
    expect(isFragmentId('x'.repeat(BRIDGE_LIMITS.hashMaxCodeUnits + 1))).toBe(false);
  });
});

describe('the store key allow-list (Reference §8.3, FD8)', () => {
  it("PREF_KEYS is exactly ['prefs', 'ui'], frozen", () => {
    expect(PREF_KEYS).toEqual(['prefs', 'ui']);
    expect(Object.isFrozen(PREF_KEYS)).toBe(true);
  });

  it("DOC_FIELDS holds 'pos', is sorted, unique and frozen", () => {
    expect(DOC_FIELDS).toContain('pos');
    expect([...DOC_FIELDS].sort()).toEqual([...DOC_FIELDS]);
    expect(new Set(DOC_FIELDS).size).toBe(DOC_FIELDS.length);
    expect(Object.isFrozen(DOC_FIELDS)).toBe(true);
  });

  it('isBridgeStoreKey admits pref:<PREF_KEYS> and doc:<DOC_FIELDS> only', () => {
    for (const k of PREF_KEYS) expect(isBridgeStoreKey(`pref:${k}`)).toBe(true);
    for (const f of DOC_FIELDS) expect(isBridgeStoreKey(`doc:${f}`)).toBe(true);
    for (const k of ['pref:', 'pref:lens', 'doc:', 'doc:nope', 'prefs', 'pos', 'docreader:prefs', 'pref:prefs ', 'PREF:prefs', 'doc:pos:x']) {
      expect(isBridgeStoreKey(k), k).toBe(false);
    }
    for (const v of [null, undefined, 1, {}, ['pref:prefs']]) expect(isBridgeStoreKey(v)).toBe(false);
  });

  it("the types: BridgeStoreKey is pref:<name> or doc:<field>; store.set's key is one", () => {
    expectTypeOf<'pref:prefs'>().toExtend<BridgeStoreKey>();
    expectTypeOf<'pref:ui'>().toExtend<BridgeStoreKey>();
    expectTypeOf<'doc:pos'>().toExtend<BridgeStoreKey>();
    expectTypeOf<'pref:lens'>().not.toExtend<BridgeStoreKey>();
    expectTypeOf<'docreader:prefs'>().not.toExtend<BridgeStoreKey>();
    // doc:<field> is closed at compile time too: only a DOC_FIELDS member (the generated list is `as const`).
    expectTypeOf<'doc:folds'>().toExtend<BridgeStoreKey>();
    expectTypeOf<'doc:nope'>().not.toExtend<BridgeStoreKey>();
    expectTypeOf<'doc:'>().not.toExtend<BridgeStoreKey>();
    expectTypeOf<`doc:${(typeof DOC_FIELDS)[number]}`>().toExtend<BridgeStoreKey>();
    expectTypeOf<Extract<FrameToParent, { t: 'store.set' }>['key']>().toEqualTypeOf<BridgeStoreKey>();
  });
});

describe('isFullSha: full 40 or 64 lower-case hex (FD8, Reference §8.1)', () => {
  it('accepts 40 and 64 lower-case hex, refuses every other length, upper case and non-strings', () => {
    expect(isFullSha('a'.repeat(40))).toBe(true);
    expect(isFullSha('0'.repeat(64))).toBe(true);
    for (const s of ['', 'a'.repeat(7), 'a'.repeat(39), 'a'.repeat(41), 'a'.repeat(63), 'a'.repeat(65), 'A'.repeat(40), `${'a'.repeat(39)}g`, ` ${'a'.repeat(40)}`]) {
      expect(isFullSha(s), s).toBe(false);
    }
    for (const v of [null, 1, {}]) expect(isFullSha(v)).toBe(false);
  });
});

describe('OP_KEYS: the op key sets per t, one table for both parsers', () => {
  it('is exactly the key set of each op of Reference §1, frozen', () => {
    expect(OP_KEYS).toEqual({
      hello: ['t', 'v'],
      prefs: ['t', 'theme', 'width', 'font'],
      'changes.result': ['t', 'sha', 'ranges', 'removedAfter', 'unavailable'],
      mermaid: ['t', 'text', 'unavailable'],
      command: ['t', 'name', 'id', 'from', 'hold'],
      appearance: ['t', 'v', 'appearance'],
      reading: ['t', 'mode'],
      ready: ['t', 'v', 'nonce'],
      error: ['t', 'why'],
      'store.set': ['t', 'key', 'value'],
      navigate: ['t', 'href'],
      copy: ['t', 'text'],
      changes: ['t', 'sha'],
      hash: ['t', 'id', 'push', 'from'],
      version: ['t', 'sha', 'only'],
      progress: ['t', 'p'],
      place: ['t', 'kind'],
      'print-figure': ['t', 'i', 'n', 'png'],
      reader: ['t', 'act'],
    });
    expect(Object.isFrozen(OP_KEYS)).toBe(true);
    for (const keys of Object.values(OP_KEYS)) expect(Object.isFrozen(keys)).toBe(true);
  });

  it('FRAME_OPS and PARENT_OPS split it by direction, with no op in both', () => {
    expect([...FRAME_OPS]).toEqual(['ready', 'error', 'store.set', 'navigate', 'copy', 'changes', 'hash', 'version', 'progress', 'place', 'print-figure', 'reader']);
    expect([...PARENT_OPS]).toEqual(['hello', 'prefs', 'changes.result', 'mermaid', 'command', 'appearance', 'reading']);
    expect([...FRAME_OPS, ...PARENT_OPS].sort()).toEqual(Object.keys(OP_KEYS).sort());
  });

  it("the table agrees with the message types: each op's keys are exactly its type's keys", () => {
    type Keys<U> = U extends unknown ? keyof U : never;
    expectTypeOf<keyof typeof OP_KEYS>().toEqualTypeOf<FrameToParent['t'] | ParentToFrame['t']>();
    expectTypeOf<(typeof OP_KEYS)['version'][number]>().toEqualTypeOf<Keys<Extract<FrameToParent, { t: 'version' }>>>();
    expectTypeOf<(typeof OP_KEYS)['changes.result'][number]>().toEqualTypeOf<Keys<Extract<ParentToFrame, { t: 'changes.result' }>>>();
    expectTypeOf<(typeof OP_KEYS)['prefs'][number]>().toEqualTypeOf<Keys<Extract<ParentToFrame, { t: 'prefs' }>>>();
    expectTypeOf<(typeof OP_KEYS)['mermaid'][number]>().toEqualTypeOf<Keys<Extract<ParentToFrame, { t: 'mermaid' }>>>();
    expectTypeOf<(typeof OP_KEYS)['command'][number]>().toEqualTypeOf<Keys<Extract<ParentToFrame, { t: 'command' }>>>();
    expectTypeOf<(typeof OP_KEYS)['appearance'][number]>().toEqualTypeOf<Keys<Extract<ParentToFrame, { t: 'appearance' }>>>();
    expectTypeOf<(typeof OP_KEYS)['progress'][number]>().toEqualTypeOf<Keys<Extract<FrameToParent, { t: 'progress' }>>>();
    expectTypeOf<(typeof OP_KEYS)['ready'][number]>().toEqualTypeOf<Keys<Extract<FrameToParent, { t: 'ready' }>>>();
    expectTypeOf<(typeof OP_KEYS)['hash'][number]>().toEqualTypeOf<Keys<Extract<FrameToParent, { t: 'hash' }>>>();
    expectTypeOf<(typeof OP_KEYS)['place'][number]>().toEqualTypeOf<Keys<Extract<FrameToParent, { t: 'place' }>>>();
    expectTypeOf<(typeof OP_KEYS)['print-figure'][number]>().toEqualTypeOf<Keys<Extract<FrameToParent, { t: 'print-figure' }>>>();
    expectTypeOf<(typeof OP_KEYS)['reading'][number]>().toEqualTypeOf<Keys<Extract<ParentToFrame, { t: 'reading' }>>>();
    expectTypeOf<(typeof OP_KEYS)['reader'][number]>().toEqualTypeOf<Keys<Extract<FrameToParent, { t: 'reader' }>>>();
  });

  it("FRAME_ACCEPTS is the port parser's list: the four ops of 1.1.0, `appearance` and `reading`, frozen, with no `hello`, and inside PARENT_OPS", () => {
    expect([...FRAME_ACCEPTS]).toEqual(['prefs', 'changes.result', 'mermaid', 'command', 'appearance', 'reading']);
    expect(Object.isFrozen(FRAME_ACCEPTS)).toBe(true);
    expect(FRAME_ACCEPTS).not.toContain('hello');
    for (const op of FRAME_ACCEPTS) expect(PARENT_OPS, op).toContain(op);
    expect(FRAME_OPS.filter((op) => (FRAME_ACCEPTS as readonly string[]).includes(op))).toEqual([]);
  });

  it("FRAME_PREF_VALUES: the prefs op's enums (theme, width, font; the lens stays frame-local)", () => {
    expect(FRAME_PREF_VALUES).toEqual({ theme: ['auto', 'light', 'dark'], width: ['standard', 'wide'], font: ['serif', 'sans'] });
    expect(Object.isFrozen(FRAME_PREF_VALUES)).toBe(true);
    expect(OP_KEYS.prefs.filter((k) => k !== 't')).toEqual(Object.keys(FRAME_PREF_VALUES));
  });
});

describe('B7: the command op and the progress op (batch 1.1, C108)', () => {
  it("COMMAND_OPS is the four command names in the bar's order and the three of the parity wire, frozen; the type follows it", () => {
    expect([...COMMAND_OPS]).toEqual(['jump', 'settings', 'contents', 'outline', 'close-overlay', 'goto', 'print-figures']);
    expect(Object.isFrozen(COMMAND_OPS)).toBe(true);
    expectTypeOf<Extract<ParentToFrame, { t: 'command' }>['name']>().toEqualTypeOf<(typeof COMMAND_OPS)[number]>();
    expectTypeOf<Extract<ParentToFrame, { t: 'command'; name: 'goto' }>>().toEqualTypeOf<{ t: 'command'; name: 'goto'; id: string; from?: string; hold?: 'false' }>();
    expectTypeOf<Extract<FrameToParent, { t: 'progress' }>['p']>().toEqualTypeOf<string>();
  });

  it("the progress window is 250 ms, beside coalesceMs, and a progress share is at most 4 messages a second", () => {
    expect(BRIDGE_LIMITS.progressWindowMs).toBe(250);
    expect(Math.floor(BRIDGE_LIMITS.frameWindowMs / BRIDGE_LIMITS.progressWindowMs)).toBe(4);
  });

  it("the progress grammar: a string of thousandths, '0' to '1000', no sign, point, exponent, space or leading zero", () => {
    expect(PROGRESS_SOURCE).toBe('^(?:0|[1-9][0-9]{0,2}|1000)$');
    for (let n = 0; n <= 1000; n++) expect(isProgressThousandths(String(n)), String(n)).toBe(true);
    for (const bad of ['1001', '1100', '9999', '-1', '-0', '5.5', '05', '00', '+5', '1e2', ' 5', '5 ', '0x10', '', '\u0665', '10000']) {
      expect(isProgressThousandths(bad), JSON.stringify(bad)).toBe(false);
    }
    for (const v of [5, null, undefined, {}, ['5'], true]) expect(isProgressThousandths(v)).toBe(false);
  });
});

// ───────── conformance/bridge-cases.json ─────────

type Verdict = { verdict: 'accept' } | { verdict: 'refuse'; reason: string };
interface Fill {
  readonly prefix?: string;
  readonly unit: string;
  readonly times: number;
  readonly suffix?: string;
}
interface MessageCase {
  readonly label: string;
  readonly direction: 'frame-to-parent' | 'parent-to-frame';
  readonly channel?: 'window' | 'port';
  readonly ports?: number;
  readonly message: unknown;
  readonly fill?: Readonly<Record<string, Fill>>;
  readonly given?: Given;
  readonly verdict: 'accept' | 'refuse';
  readonly reason?: string;
  readonly note?: string;
}
/** What a case says the parent holds besides a valid ready (bridge-cases.json's `given`). */
interface Given {
  readonly places?: boolean;
  readonly run?: { readonly n: number | null; readonly seen: readonly number[]; readonly bytes: number };
}
interface Step {
  readonly at: number;
  readonly count?: number;
  readonly message: Record<string, unknown>;
  readonly verdict: 'accept' | 'refuse';
  readonly reason?: string;
  readonly closes?: boolean;
}
interface Sequence {
  readonly label: string;
  readonly steps: readonly Step[];
}
interface BridgeCases {
  readonly bridgeProtocol: number;
  readonly about: readonly string[];
  readonly reasons: readonly string[];
  readonly context: { readonly nonce: string; readonly inFlightSha: string };
  readonly messages: readonly MessageCase[];
  readonly sequenceRules: readonly string[];
  readonly sequences: readonly Sequence[];
}

const RAW = readText('conformance/bridge-cases.json');
const CASES = JSON.parse(RAW) as BridgeCases;

/** The closed list of refusal reasons, as Reference §6.3, §6.5, §8.1 and §11.3 name the faults. */
const REASONS = [
  'not-plain',
  'proto-key',
  'port',
  'unknown-op',
  'keys',
  'type',
  'oversize',
  'store-key',
  'json',
  'sha',
  'hash',
  'href',
  'why',
  'pref',
  'nonce',
  'protocol',
  'rate',
];

/** A case's message with its fills applied: each filled key gets prefix + unit repeated `times` + suffix. */
function messageOf(c: MessageCase): unknown {
  if (c.fill === undefined) return c.message;
  const m = { ...(c.message as Record<string, unknown>) };
  for (const [k, f] of Object.entries(c.fill)) m[k] = `${f.prefix ?? ''}${f.unit.repeat(f.times)}${f.suffix ?? ''}`;
  return m;
}

const utf8Bytes = (s: string): number => Buffer.byteLength(s, 'utf8');

const isPlain = (v: unknown): v is Record<string, unknown> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const p: unknown = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};

const REQUIRED: Readonly<Record<string, readonly string[]>> = {
  ready: ['v', 'nonce'],
  error: ['why'],
  'store.set': ['key', 'value'],
  navigate: ['href'],
  copy: ['text'],
  changes: ['sha'],
  hash: ['id'],
  version: [],
  progress: ['p'],
  place: ['kind'],
  'print-figure': ['i', 'n', 'png'],
  hello: ['v'],
  prefs: [],
  command: ['name'],
  appearance: ['v', 'appearance'],
  reading: ['mode'],
  reader: ['act'],
};

const refuse = (reason: string): Verdict => ({ verdict: 'refuse', reason });
const ACCEPT: Verdict = { verdict: 'accept' };

/** The common checks of both parsers: plain, no proto key, an op of this direction, its keys, its required keys. */
function common(m: unknown, ops: readonly string[]): { fail: Verdict } | { msg: Record<string, unknown> } {
  if (!isPlain(m)) return { fail: refuse('not-plain') };
  for (const k of ['__proto__', 'constructor', 'prototype']) if (Object.hasOwn(m, k)) return { fail: refuse('proto-key') };
  const t = m['t'];
  if (typeof t !== 'string' || !ops.includes(t)) return { fail: refuse('unknown-op') };
  const allowed = (OP_KEYS as Readonly<Record<string, readonly string[]>>)[t] ?? [];
  if (Object.keys(m).some((k) => !allowed.includes(k))) return { fail: refuse('keys') };
  if ((REQUIRED[t] ?? []).some((k) => !Object.hasOwn(m, k))) return { fail: refuse('keys') };
  return { msg: m };
}

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/** `./host`'s reading of a frame-to-parent message (Reference §8.1, §11.3), once a valid ready is held, and `given` its state. */
function parentReads(m: unknown, ports: number, ctx: BridgeCases['context'], given: Given = {}): Verdict {
  if (ports !== 0) return refuse('port');
  const c = common(m, FRAME_OPS);
  if ('fail' in c) return c.fail;
  const msg = c.msg;
  const t = msg['t'];
  if (t === 'ready') {
    if (typeof msg['v'] !== 'number') return refuse('type');
    if (typeof msg['nonce'] !== 'string') return refuse('type');
    if (msg['v'] !== BRIDGE_PROTOCOL) return refuse('protocol');
    return msg['nonce'] === ctx.nonce ? ACCEPT : refuse('nonce');
  }
  for (const v of Object.values(msg)) if (typeof v !== 'string') return refuse('type');
  switch (t) {
    case 'error':
      return (ERROR_WHY as readonly string[]).includes(msg['why'] as string) ? ACCEPT : refuse('why');
    case 'store.set': {
      if (!isBridgeStoreKey(msg['key'])) return refuse('store-key');
      const value = msg['value'] as string;
      if (utf8Bytes(value) > BRIDGE_LIMITS.valueMaxBytes) return refuse('oversize');
      try {
        JSON.parse(value);
      } catch {
        return refuse('json');
      }
      return ACCEPT;
    }
    case 'navigate': {
      const href = msg['href'] as string;
      return href.length >= 1 && href.length <= BRIDGE_LIMITS.hrefMaxChars && !CONTROL.test(href) ? ACCEPT : refuse('href');
    }
    case 'copy':
      return utf8Bytes(msg['text'] as string) <= BRIDGE_LIMITS.copyMaxBytes ? ACCEPT : refuse('oversize');
    case 'changes':
      return isFullSha(msg['sha']) ? ACCEPT : refuse('sha');
    case 'hash': {
      // push and from are the parent's own request (bridge.places): without it they are keys the op does not have.
      if (given.places !== true && (Object.hasOwn(msg, 'push') || Object.hasOwn(msg, 'from'))) return refuse('keys');
      if (!isFragmentId(msg['id'])) return refuse('hash');
      if (Object.hasOwn(msg, 'push') && msg['push'] !== 'true') return refuse('type');
      if (Object.hasOwn(msg, 'from')) {
        const from = msg['from'] as string;
        if (from.length > 4096) return refuse('oversize');
        if (!isAnchorToken(from)) return refuse('type');
      }
      return ACCEPT;
    }
    case 'place':
      if (given.places !== true) return refuse('unknown-op');
      return (PLACE_KINDS as readonly string[]).includes(msg['kind'] as string) ? ACCEPT : refuse('type');
    case 'print-figure': {
      const run = given.run;
      if (run === undefined) return refuse('unknown-op');
      const num = /^(?:0|[1-9][0-9]{0,2})$/;
      const [iText, nText] = [msg['i'] as string, msg['n'] as string];
      if (!num.test(iText) || !num.test(nText)) return refuse('type');
      const [i, n] = [Number(iText), Number(nText)];
      if (i >= n || n > BRIDGE_LIMITS.printFiguresMax) return refuse('type');
      if (run.n !== null && run.n !== n) return refuse('type');
      if (run.seen.includes(i)) return refuse('type');
      const text = msg['png'] as string;
      if (text.length > 4 * Math.ceil(BRIDGE_LIMITS.printFigurePngMaxBytes / 3)) return refuse('oversize');
      if (text === '') return refuse('type');
      if (!text.startsWith('iVBORw0KGgo')) return refuse('type'); // a PNG's signature, as base64 text (docserver parity T6)
      const bytes = pngBytesOfBase64(text);
      if (bytes === null) return refuse('type');
      if (bytes > BRIDGE_LIMITS.printFigurePngMaxBytes) return refuse('oversize');
      return run.bytes + bytes > BRIDGE_LIMITS.printFiguresTotalMaxBytes ? refuse('oversize') : ACCEPT;
    }
    case 'version':
      for (const k of ['sha', 'only']) if (Object.hasOwn(msg, k) && !isFullSha(msg[k])) return refuse('sha');
      return ACCEPT;
    case 'reader':
      // reader mode (LX6.1): one act of the closed set; an unknown act is 'type'.
      return (READER_ACTS as readonly string[]).includes(msg['act'] as string) ? ACCEPT : refuse('type');
    case 'progress': {
      // thousandths of the share, 0 to 1000: no sign, no point, no leading zero.
      const p = msg['p'] as string;
      return /^(?:0|[1-9][0-9]{0,2}|1000)$/.test(p) ? ACCEPT : refuse('type');
    }
    default:
      return refuse('unknown-op');
  }
}

/** The frame's reading of a parent-to-frame message (Reference §6.3 on the window, §6.5 on the port). */
function frameReads(m: unknown, ports: number, channel: 'window' | 'port', ctx: BridgeCases['context']): Verdict {
  const c = common(m, channel === 'window' ? ['hello'] : ['prefs', 'changes.result', 'mermaid', 'command', 'appearance', 'reading']);
  if ('fail' in c) return c.fail;
  const o = c.msg;
  const t = o['t'];
  if (t === 'hello') {
    const v = o['v'];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) return refuse('type');
    return ports === 1 ? ACCEPT : refuse('port');
  }
  if (ports !== 0) return refuse('port');
  if (t === 'prefs') {
    for (const [k, v] of Object.entries(o)) {
      if (k === 't') continue;
      const allowed = (FRAME_PREF_VALUES as Readonly<Record<string, readonly string[]>>)[k] ?? [];
      if (!allowed.includes(v as string)) return refuse('pref');
    }
    return ACCEPT;
  }
  if (t === 'mermaid') {
    // mermaid: exactly one of `text` (a string of at most mermaidMaxChars UTF-16 code units) or `unavailable: true`.
    const hasText = Object.hasOwn(o, 'text');
    const hasNone = Object.hasOwn(o, 'unavailable');
    if (hasText === hasNone) return refuse('keys');
    if (hasNone) return o['unavailable'] === true ? ACCEPT : refuse('type');
    const text = o['text'];
    if (typeof text !== 'string') return refuse('type');
    return text.length <= BRIDGE_LIMITS.mermaidMaxChars ? ACCEPT : refuse('oversize');
  }
  if (t === 'command') {
    // command: {name}, a string that is one of the seven command names; `goto` alone carries `id` (required, the fragment
    // grammar), `from` (optional, a string of at most 4096 code units) and `hold` (optional, the string 'false'); every other name carries none.
    const name = o['name'];
    if (typeof name !== 'string') return refuse('type');
    if (!(COMMAND_OPS as readonly string[]).includes(name)) return refuse('type');
    if (name !== 'goto') return Object.hasOwn(o, 'id') || Object.hasOwn(o, 'from') || Object.hasOwn(o, 'hold') ? refuse('keys') : ACCEPT;
    if (!Object.hasOwn(o, 'id')) return refuse('keys');
    if (typeof o['id'] !== 'string') return refuse('type');
    if (!isFragmentId(o['id'])) return refuse('hash');
    // `hold` (wave 127): optional, its one value the string 'false'; any other value refuses the whole message as a type fault.
    if (Object.hasOwn(o, 'hold') && o['hold'] !== 'false') return refuse('type');
    if (!Object.hasOwn(o, 'from')) return ACCEPT;
    if (typeof o['from'] !== 'string') return refuse('type');
    return o['from'].length <= 4096 ? ACCEPT : refuse('oversize');
  }
  if (t === 'reading') {
    // reading (reader mode, LX6.1): `mode`, one of the three; the frame ignores any other, which the fixtures call a 'type' refusal.
    return typeof o['mode'] === 'string' && (READING_MODES as readonly string[]).includes(o['mode']) ? ACCEPT : refuse('type');
  }
  if (t === 'appearance') {
    // appearance: exactly {v: 1, appearance}, where `appearance` is a plain object with no proto key at its top level
    // (the outer shape only: the reader's parseAppearance judges every value).
    const app = o['appearance'];
    if (o['v'] !== 1) return refuse('type');
    if (!isPlain(app)) return refuse('type');
    return ['__proto__', 'constructor', 'prototype'].some((k) => Object.hasOwn(app, k)) ? refuse('proto-key') : ACCEPT;
  }
  // changes.result: {sha, ranges, removedAfter?} or {sha, unavailable: true}, never both shapes.
  if (!Object.hasOwn(o, 'sha')) return refuse('keys');
  if (typeof o['sha'] !== 'string') return refuse('type');
  const hasRanges = Object.hasOwn(o, 'ranges');
  const hasUnavailable = Object.hasOwn(o, 'unavailable');
  if (hasRanges === hasUnavailable) return refuse('keys');
  if (hasUnavailable && Object.hasOwn(o, 'removedAfter')) return refuse('keys');
  if (hasUnavailable && o['unavailable'] !== true) return refuse('type');
  if (hasRanges && !Array.isArray(o['ranges'])) return refuse('type');
  if (Object.hasOwn(o, 'removedAfter') && !Array.isArray(o['removedAfter'])) return refuse('type');
  return o['sha'] === ctx.inFlightSha ? ACCEPT : refuse('sha');
}

describe('conformance/bridge-cases.json: its shape', () => {
  it('parses as JSON, names protocol 1, and is written with ASCII only (non-ASCII as visible escapes, ruling R6)', () => {
    expect(CASES.bridgeProtocol).toBe(BRIDGE_PROTOCOL);
    expect([...RAW].filter((ch) => ch.charCodeAt(0) > 0x7e)).toEqual([]);
    expect(RAW.endsWith('\n')).toBe(true);
  });

  it('declares exactly the closed list of reasons, and every verdict names one of them', () => {
    expect(CASES.reasons).toEqual(REASONS);
    const named = [...CASES.messages.map((c) => c), ...CASES.sequences.flatMap((s) => s.steps)];
    for (const c of named) {
      if (c.verdict === 'accept') expect(c.reason, JSON.stringify(c).slice(0, 120)).toBeUndefined();
      else {
        expect(c.verdict).toBe('refuse');
        expect(REASONS, JSON.stringify(c).slice(0, 120)).toContain(c.reason);
      }
    }
  });

  it('every message case has a unique label, a direction, and a channel exactly when it goes parent to frame', () => {
    const labels = CASES.messages.map((c) => c.label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const c of CASES.messages) {
      expect(['frame-to-parent', 'parent-to-frame']).toContain(c.direction);
      if (c.direction === 'parent-to-frame') expect(['window', 'port'], c.label).toContain(c.channel);
      else expect(c.channel, c.label).toBeUndefined();
      if (c.fill !== undefined) {
        for (const [k, f] of Object.entries(c.fill)) {
          expect(Object.hasOwn(c.message as object, k), `${c.label}: a filled key is absent from the message`).toBe(false);
          expect(Number.isInteger(f.times) && f.times > 0, c.label).toBe(true);
        }
      }
    }
  });

  it('a label that states a size states the size of the value it carries (UTF-8 bytes, code units)', () => {
    let stated = 0;
    for (const c of CASES.messages) {
      const bytes = /(\d+) UTF-8 bytes/.exec(c.label);
      const units = /(\d+) code units/.exec(c.label);
      if (bytes === null && units === null) continue;
      stated += 1;
      const m = messageOf(c) as Record<string, unknown>;
      const values = Object.entries(m).filter(([k, v]) => k !== 't' && typeof v === 'string').map(([, v]) => v as string);
      const fits = values.some((v) => (bytes === null || Buffer.byteLength(v, 'utf8') === Number(bytes[1])) && (units === null || v.length === Number(units[1])));
      expect(fits, c.label).toBe(true);
    }
    expect(stated).toBeGreaterThanOrEqual(10);
  });

  it('every timed sequence is monotone in time, with integer times from 0', () => {
    expect(CASES.sequences.length).toBeGreaterThanOrEqual(5);
    for (const s of CASES.sequences) {
      let last = 0;
      for (const step of s.steps) {
        expect(Number.isInteger(step.at) && step.at >= last, `${s.label} at ${step.at}`).toBe(true);
        expect(step.count === undefined || (Number.isInteger(step.count) && step.count >= 1), s.label).toBe(true);
        last = step.at;
      }
    }
  });

  it('a given names only places (a boolean) and a run (n, seen as distinct indexes below n, bytes), and only a frame-to-parent case has one', () => {
    for (const c of CASES.messages) {
      if (c.given === undefined) continue;
      expect(c.direction, c.label).toBe('frame-to-parent');
      expect(Object.keys(c.given).every((k) => k === 'places' || k === 'run'), c.label).toBe(true);
      if (c.given.places !== undefined) expect(typeof c.given.places, c.label).toBe('boolean');
      const run = c.given.run;
      if (run === undefined) continue;
      expect(Object.keys(run).sort(), c.label).toEqual(['bytes', 'n', 'seen']);
      expect(Number.isInteger(run.bytes) && run.bytes >= 0, c.label).toBe(true);
      expect(new Set(run.seen).size, c.label).toBe(run.seen.length);
      const n = run.n;
      if (n !== null) expect(Number.isInteger(n) && run.seen.every((i) => i >= 0 && i < n), c.label).toBe(true);
    }
  });

  it("the context's nonce and in-flight sha are in their grammars", () => {
    expect(CASES.context.nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(isFullSha(CASES.context.inFlightSha)).toBe(true);
  });
});

describe('conformance/bridge-cases.json: the M8.5 battery is present', () => {
  const f2p = CASES.messages.filter((c) => c.direction === 'frame-to-parent');
  const has = (pred: (c: MessageCase, m: Record<string, unknown>) => boolean): boolean =>
    CASES.messages.some((c) => isPlain(messageOf(c)) && pred(c, messageOf(c) as Record<string, unknown>));

  it('hashes: a footnote, a slug, an anchor and D2.1a accepted; the empty id and each Reference §9 refusal refused', () => {
    for (const id of ['fnref1:1', 'fn1', 'heading-two', 'anchor_1', 'D2.1a', '\u4e2d\u6587']) {
      expect(has((c, m) => m['t'] === 'hash' && m['id'] === id && c.verdict === 'accept'), id).toBe(true);
    }
    for (const id of ['', '#x', 'a b', 'a/b', 'x'.repeat(257), '\u{1D400}'.repeat(129)]) {
      expect(has((c, m) => m['t'] === 'hash' && m['id'] === id && c.reason === 'hash'), JSON.stringify(id.slice(0, 8))).toBe(true);
    }
    expect(has((c, m) => m['t'] === 'hash' && m['id'] === 'x'.repeat(256) && c.verdict === 'accept')).toBe(true);
  });

  it("a delete is the store.set value 'null'; both pref:<name> keys and a doc:<field> key are accepted; others refused", () => {
    expect(has((c, m) => m['t'] === 'store.set' && m['value'] === 'null' && c.verdict === 'accept')).toBe(true);
    for (const k of PREF_KEYS) expect(has((c, m) => m['key'] === `pref:${k}` && c.verdict === 'accept'), k).toBe(true);
    expect(has((c, m) => m['key'] === 'doc:pos' && c.verdict === 'accept')).toBe(true);
    expect(has((c, m) => typeof m['key'] === 'string' && (m['key'] as string).startsWith('doc:') && m['key'] !== 'doc:pos' && c.verdict === 'accept')).toBe(true);
    expect(f2p.filter((c) => c.reason === 'store-key').length).toBeGreaterThanOrEqual(3);
  });

  it('changes.result with and without removedAfter, and unavailable, are accepted', () => {
    expect(has((c, m) => m['t'] === 'changes.result' && Object.hasOwn(m, 'removedAfter') && c.verdict === 'accept')).toBe(true);
    expect(has((c, m) => m['t'] === 'changes.result' && Object.hasOwn(m, 'ranges') && !Object.hasOwn(m, 'removedAfter') && c.verdict === 'accept')).toBe(true);
    expect(has((c, m) => m['t'] === 'changes.result' && m['unavailable'] === true && c.verdict === 'accept')).toBe(true);
  });

  it('each frame-to-parent op has an accepted case, and every reason but rate has a refused message case', () => {
    for (const t of FRAME_OPS) expect(has((c, m) => m['t'] === t && c.verdict === 'accept'), t).toBe(true);
    for (const t of PARENT_OPS) expect(has((c, m) => m['t'] === t && c.verdict === 'accept'), t).toBe(true);
    const used = new Set(CASES.messages.map((c) => c.reason));
    expect(REASONS.filter((r) => r !== 'rate' && !used.has(r))).toEqual([]);
  });

  it('a value cap is measured in UTF-8 bytes, not code units (a multi-byte case on each side of it)', () => {
    const copies = CASES.messages.filter((c) => isPlain(c.message) && c.message['t'] === 'copy' && c.fill !== undefined);
    const sizes = copies.map((c) => [utf8Bytes((messageOf(c) as { text: string }).text), (messageOf(c) as { text: string }).text.length, c.verdict] as const);
    expect(sizes.some(([b, u, v]) => b === BRIDGE_LIMITS.copyMaxBytes && u < b && v === 'accept')).toBe(true);
    expect(sizes.some(([b, u, v]) => b > BRIDGE_LIMITS.copyMaxBytes && u < BRIDGE_LIMITS.copyMaxBytes && v === 'refuse')).toBe(true);
  });
});

describe('B7.1 conformance/bridge-cases.json: the progress and command battery, with the existing reasons only', () => {
  const find = (pred: (c: MessageCase, m: Record<string, unknown>) => boolean): MessageCase[] =>
    CASES.messages.filter((c) => isPlain(messageOf(c)) && pred(c, messageOf(c) as Record<string, unknown>));

  it("progress is accepted for '0', '500' and '1000', and refused as 'type' for each string outside the grammar and for a number", () => {
    for (const p of ['0', '500', '1000']) {
      expect(find((c, m) => m['t'] === 'progress' && m['p'] === p && c.verdict === 'accept' && c.direction === 'frame-to-parent'), p).toHaveLength(1);
    }
    for (const p of ['1001', '-1', '5.5', '05']) {
      expect(find((c, m) => m['t'] === 'progress' && m['p'] === p && c.reason === 'type' && c.direction === 'frame-to-parent'), p).toHaveLength(1);
    }
    expect(find((c, m) => m['t'] === 'progress' && m['p'] === 500 && c.reason === 'type')).toHaveLength(1);
  });

  it("progress without p, and with another key, is refused as 'keys'", () => {
    expect(find((c, m) => m['t'] === 'progress' && !Object.hasOwn(m, 'p') && c.reason === 'keys')).toHaveLength(1);
    expect(find((c, m) => m['t'] === 'progress' && Object.hasOwn(m, 'p') && Object.keys(m).length === 3 && c.reason === 'keys')).toHaveLength(1);
  });

  it("command is accepted for each of the four names on the port; an unknown or non-string name is 'type', an extra key or a missing name 'keys'", () => {
    for (const name of ['jump', 'settings', 'contents', 'outline', 'close-overlay', 'print-figures']) {
      expect(find((c, m) => m['t'] === 'command' && m['name'] === name && c.verdict === 'accept' && c.channel === 'port'), name).toHaveLength(1);
    }
    expect(find((c, m) => m['t'] === 'command' && m['name'] === 'goto' && c.verdict === 'accept' && c.channel === 'port').length).toBeGreaterThanOrEqual(4);
    expect(find((c, m) => m['t'] === 'command' && typeof m['name'] === 'string' && !(COMMAND_OPS as readonly string[]).includes(m['name']) && c.reason === 'type').length).toBeGreaterThanOrEqual(1);
    expect(find((c, m) => m['t'] === 'command' && Object.hasOwn(m, 'name') && typeof m['name'] !== 'string' && c.reason === 'type').length).toBeGreaterThanOrEqual(1);
    expect(find((c, m) => m['t'] === 'command' && m['name'] === 'jump' && Object.keys(m).length === 3 && !Object.hasOwn(m, 'hold') && c.reason === 'keys')).toHaveLength(1);
    expect(find((c, m) => m['t'] === 'command' && !Object.hasOwn(m, 'name') && c.reason === 'keys')).toHaveLength(1);
    expect(find((c, m) => m['t'] === 'command' && c.channel === 'window' && c.reason === 'unknown-op')).toHaveLength(1);
    expect(find((c, m) => m['t'] === 'command' && (c.ports ?? 0) === 1 && c.reason === 'port')).toHaveLength(1);
  });

  it('B7.5: the command fixture says that a protocol-1 frame older than this release ignores it, as it ignores every op it does not know', () => {
    const [c] = find((x, m) => m['t'] === 'command' && m['name'] === 'jump' && x.verdict === 'accept');
    expect(c?.note ?? '').toMatch(/older than this release ignore it, as they ignore every op they do not know/);
    // The pin of that behaviour: an op the frame does not know is 'unknown-op' on the port.
    expect(find((x) => x.direction === 'parent-to-frame' && x.channel === 'port' && x.reason === 'unknown-op').length).toBeGreaterThanOrEqual(1);
  });
});

describe('the parity wire (docserver parity T1): the places, the print figures and the goto command', () => {
  it('PLACE_KINDS is overlay and overlay-closed, frozen, and place carries exactly one of them', () => {
    expect([...PLACE_KINDS]).toEqual(['overlay', 'overlay-closed']);
    expect(Object.isFrozen(PLACE_KINDS)).toBe(true);
    expectTypeOf<Extract<FrameToParent, { t: 'place' }>>().toEqualTypeOf<{ t: 'place'; kind: (typeof PLACE_KINDS)[number] }>();
    expectTypeOf<Extract<FrameToParent, { t: 'place' }>['kind']>().toEqualTypeOf<'overlay' | 'overlay-closed'>();
  });

  it('print-figure is flat: i, n and png are strings; hash gains push (only the string true) and from', () => {
    expectTypeOf<Extract<FrameToParent, { t: 'print-figure' }>>().toEqualTypeOf<{ t: 'print-figure'; i: string; n: string; png: string }>();
    expectTypeOf<Extract<FrameToParent, { t: 'hash' }>>().toEqualTypeOf<{ t: 'hash'; id: string; push?: 'true'; from?: string }>();
  });

  it('the print limits are the design\'s, and the caps fit together: 64 figures of at most 1 MiB, 16 MiB in all, 2048 px a side', () => {
    const L = BRIDGE_LIMITS;
    expect([L.printFiguresMax, L.printFigurePngMaxBytes, L.printFiguresTotalMaxBytes, L.printFigureSideMaxPx]).toEqual([64, 1048576, 16777216, 2048]);
    expect(L.printFiguresTotalMaxBytes).toBeLessThan(L.printFiguresMax * L.printFigurePngMaxBytes);
    expect(L.printFiguresTotalMaxBytes % L.printFigurePngMaxBytes).toBe(0);
  });

  it('FRAME_ACCEPTS did not grow for the parity wire: place and print-figure go to the parent, and goto is a command (P1d); reader mode adds `reading` only', () => {
    expect([...FRAME_ACCEPTS]).toEqual(['prefs', 'changes.result', 'mermaid', 'command', 'appearance', 'reading']);
    for (const op of ['place', 'print-figure']) {
      expect(FRAME_OPS as readonly string[]).toContain(op);
      expect(FRAME_ACCEPTS as readonly string[]).not.toContain(op);
      expect(PARENT_OPS as readonly string[]).not.toContain(op);
    }
  });

  it('the goto fixtures are in the corpus: an id alone, with a footnote id, at 256 code units, with a token, with a from of exactly 4096', () => {
    const goto = CASES.messages.filter((c) => isPlain(c.message) && c.message['t'] === 'command' && c.message['name'] === 'goto');
    const accepted = goto.filter((c) => c.verdict === 'accept');
    expect(accepted.length).toBeGreaterThanOrEqual(5);
    expect(accepted.some((c) => c.fill !== undefined && c.fill['from']?.times === 4096)).toBe(true);
    expect(accepted.some((c) => c.fill !== undefined && c.fill['id']?.times === 256)).toBe(true);
    expect(goto.some((c) => c.reason === 'oversize' && c.fill?.['from']?.times === 4097)).toBe(true);
    expect(goto.some((c) => c.reason === 'hash' && c.fill?.['id']?.times === 257)).toBe(true);
  });

  it('every command without id or from has a refused case that carries one (close-overlay and print-figures take no other key)', () => {
    for (const name of ['close-overlay', 'print-figures']) {
      const refused = CASES.messages.filter((c) => isPlain(c.message) && c.message['name'] === name && c.verdict === 'refuse');
      expect(refused.filter((c) => c.reason === 'keys' && Object.hasOwn(c.message as object, 'id')), name).toHaveLength(1);
      expect(refused.filter((c) => c.reason === 'keys' && Object.hasOwn(c.message as object, 'from')), name).toHaveLength(1);
    }
  });

  it('the goto hold fixtures are in the corpus (wave 127): hold false alone and with a from accepted; the boolean, \'true\', \'\' and 1 are type faults; jump and close-overlay refuse it as keys', () => {
    const holds = CASES.messages.filter((c) => isPlain(c.message) && c.message['t'] === 'command' && Object.hasOwn(c.message, 'hold'));
    const by = (pred: (m: Record<string, unknown>) => boolean): Verdict[] =>
      holds.filter((c) => pred(c.message as Record<string, unknown>)).map((c) => (c.verdict === 'accept' ? ACCEPT : refuse(c.reason as string)));
    expect(by((m) => m['name'] === 'goto' && m['hold'] === 'false' && !Object.hasOwn(m, 'from'))).toEqual([ACCEPT]);
    expect(by((m) => m['name'] === 'goto' && m['hold'] === 'false' && typeof m['from'] === 'string')).toEqual([ACCEPT]);
    for (const bad of [false, 'true', '', 1]) expect(by((m) => m['name'] === 'goto' && m['hold'] === bad), String(bad)).toEqual([refuse('type')]);
    for (const name of ['jump', 'close-overlay']) expect(by((m) => m['name'] === name), name).toEqual([refuse('keys')]);
  });

  it('the ./frame entry exports the anchor helpers, the place kinds and the new limits (semver surface)', async () => {
    const entry = (await import('../src/frame/index.js')) as Record<string, unknown>;
    for (const name of ['ANCHOR_LIMITS', 'isAnchorToken', 'pngBytesOfBase64', 'PLACE_KINDS']) expect(Object.keys(entry), name).toContain(name);
    expect((entry['BRIDGE_LIMITS'] as Record<string, unknown>)['printFiguresMax']).toBe(64);
  });
});

describe('the appearance op: its fixtures, with the existing reasons only', () => {
  const find = (pred: (c: MessageCase, m: Record<string, unknown>) => boolean): MessageCase[] =>
    CASES.messages.filter((c) => isPlain(messageOf(c)) && pred(c, messageOf(c) as Record<string, unknown>));
  const appearance = find((_c, m) => m['t'] === 'appearance');

  it('is accepted on the port with exactly t, v 1 and a plain object, an empty one and a full one included', () => {
    const accepted = appearance.filter((c) => c.verdict === 'accept');
    expect(accepted.length).toBeGreaterThanOrEqual(3);
    for (const c of accepted) {
      expect(c.direction, c.label).toBe('parent-to-frame');
      expect(c.channel, c.label).toBe('port');
      expect(Object.keys(c.message as object).sort(), c.label).toEqual(['appearance', 't', 'v']);
      expect((c.message as { v: unknown }).v, c.label).toBe(1);
    }
    expect(accepted.some((c) => Object.keys((c.message as { appearance: object }).appearance).length === 0)).toBe(true);
    expect(accepted.some((c) => Object.hasOwn((c.message as { appearance: object }).appearance, 'colour'))).toBe(true);
  });

  it("refuses a missing v and a missing appearance as 'keys', another key as 'keys', a v that is not 1 and a value that is not a plain object as 'type'", () => {
    const refused = appearance.filter((c) => c.verdict === 'refuse' && c.direction === 'parent-to-frame' && c.channel === 'port' && (c.ports ?? 0) === 0);
    const reasonOf = (pred: (m: Record<string, unknown>) => boolean): (string | undefined)[] => refused.filter((c) => pred(c.message as Record<string, unknown>)).map((c) => c.reason);
    expect(reasonOf((m) => !Object.hasOwn(m, 'v'))).toEqual(['keys']);
    expect(reasonOf((m) => !Object.hasOwn(m, 'appearance'))).toEqual(['keys']);
    expect(reasonOf((m) => Object.keys(m).length === 4)).toEqual(['keys']);
    expect(reasonOf((m) => m['v'] === 2)).toEqual(['type']);
    expect(reasonOf((m) => m['v'] === '1')).toEqual(['type']);
    expect(reasonOf((m) => Array.isArray(m['appearance']))).toEqual(['type']);
    expect(reasonOf((m) => m['appearance'] === null)).toEqual(['type']);
    expect(reasonOf((m) => typeof m['appearance'] === 'string')).toEqual(['type']);
    expect(reasonOf((m) => typeof m['appearance'] === 'number')).toEqual(['type']);
    expect(reasonOf((m) => isPlain(m['appearance']) && Object.hasOwn(m['appearance'], '__proto__'))).toEqual(['proto-key']);
  });

  it("is refused on the window as 'unknown-op' and with a transferred port as 'port'", () => {
    expect(appearance.filter((c) => c.channel === 'window').map((c) => c.reason)).toEqual(['unknown-op']);
    expect(appearance.filter((c) => (c.ports ?? 0) === 1).map((c) => c.reason)).toEqual(['port']);
  });

  it('says in a note that the frame older than this release ignores it, and that the port parser judges the outer shape only', () => {
    const [c] = appearance.filter((x) => x.verdict === 'accept');
    expect(c?.note ?? '').toMatch(/older than this release ignore it, as they ignore every op they do not know/);
    expect(appearance.map((x) => x.note ?? '').join(' ')).toMatch(/outer shape only/);
  });
});

describe('conformance/bridge-cases.json: every message verdict agrees with the reference parser written here', () => {
  for (const c of CASES.messages) {
    it(c.label, () => {
      const m = messageOf(c);
      const got =
        c.direction === 'frame-to-parent'
          ? parentReads(m, c.ports ?? 0, CASES.context, c.given)
          : frameReads(m, c.ports ?? 0, c.channel ?? 'port', CASES.context);
      expect(got).toEqual(c.verdict === 'accept' ? ACCEPT : refuse(c.reason ?? ''));
    });
  }
});

// ───────── the reference bucket ─────────

/**
 * The parent's limits as token buckets (ruling R5), in integer milli-tokens so no rounding enters: a general bucket of
 * 40 refilled at 20 a second and a store.set bucket of 10 refilled at 10 a second, both full at ready (time 0), each
 * refilled continuously by the whole milliseconds elapsed. Every message takes one general token; a store.set also takes
 * one store token; a message is accepted only when every bucket it draws on holds a whole token, and a refused message
 * takes none. Each refusal counts toward refusalsToClose; the one that reaches it closes the bridge.
 */
function createBucket(): (at: number, t: string) => { accepted: boolean; closes: boolean } {
  const L = BRIDGE_LIMITS;
  let general = L.bucketCapacity * 1000;
  let store = L.storeSetBucketCapacity * 1000;
  let last = 0;
  let refusals = 0;
  return (at, t) => {
    const dt = at - last;
    last = at;
    general = Math.min(L.bucketCapacity * 1000, general + dt * L.bucketRefillPerSecond);
    store = Math.min(L.storeSetBucketCapacity * 1000, store + dt * L.storeSetRefillPerSecond);
    const isStore = t === 'store.set';
    if (general >= 1000 && (!isStore || store >= 1000)) {
      general -= 1000;
      if (isStore) store -= 1000;
      return { accepted: true, closes: false };
    }
    refusals += 1;
    return { accepted: false, closes: refusals === L.refusalsToClose };
  };
}

/** The strict sliding-window reading: at most bucketRefillPerSecond messages and storeSetRefillPerSecond store.set in any 1000 ms. */
function createStrictWindow(): (at: number, t: string) => boolean {
  const all: number[] = [];
  const stores: number[] = [];
  return (at, t) => {
    const recent = (xs: number[]): number => xs.filter((x) => at - x < 1000).length;
    if (recent(all) >= BRIDGE_LIMITS.bucketRefillPerSecond) return false;
    if (t === 'store.set' && recent(stores) >= BRIDGE_LIMITS.storeSetRefillPerSecond) return false;
    all.push(at);
    if (t === 'store.set') stores.push(at);
    return true;
  };
}

describe('conformance/bridge-cases.json: every timed sequence replays through the reference bucket', () => {
  it('states the bucket rules the reference implements', () => {
    const rules = CASES.sequenceRules.join(' ');
    for (const word of ['milli', 'continuous', 'refused message takes no token', 'refusalsToClose', 'store.set also takes']) {
      expect(rules, word).toContain(word);
    }
  });

  for (const s of CASES.sequences) {
    it(s.label, () => {
      const bucket = createBucket();
      for (const step of s.steps) {
        for (let i = 0; i < (step.count ?? 1); i += 1) {
          const t = String(step.message['t']);
          const r = bucket(step.at, t);
          const where = `${s.label}: ${t} at ${step.at} (#${i + 1})`;
          expect(r.accepted ? 'accept' : 'refuse', where).toBe(step.verdict);
          if (!r.accepted) expect(step.reason, where).toBe('rate');
          expect(r.closes, where).toBe(step.closes === true && i === (step.count ?? 1) - 1);
        }
      }
    });
  }

  it('every message of every sequence is itself an accepted message (only the rate refuses)', () => {
    for (const s of CASES.sequences) {
      for (const step of s.steps) expect(parentReads(step.message, 0, CASES.context), s.label).toEqual(ACCEPT);
    }
  });

  it("the frame's pacing sequence is accepted under the strict sliding-window reading too (FD11)", () => {
    const pacing = CASES.sequences.filter((s) => s.label.startsWith('frame pacing'));
    expect(pacing.length).toBeGreaterThanOrEqual(1);
    for (const s of pacing) {
      const strict = createStrictWindow();
      for (const step of s.steps) {
        expect(step.verdict).toBe('accept');
        for (let i = 0; i < (step.count ?? 1); i += 1) expect(strict(step.at, String(step.message['t'])), `${s.label} at ${step.at}`).toBe(true);
      }
    }
  });
});

describe("U9 16 in a window fits under both readings: the frame's worst case, simulated", () => {
  // The pacer (Reference §8.4) sends the next message as soon as the oldest of the last 16 is more than 1000 ms old, and
  // a store.set as soon as the oldest of the last 8 store.set is. Its densest legal output: 16 messages, 8 of them
  // store.set, every 1001 ms, all at one instant. Ten windows of that never meet a refusal under either reading.
  it('ten saturated windows: no refusal from the bucket or the strict window', () => {
    const L = BRIDGE_LIMITS;
    const bucket = createBucket();
    const strict = createStrictWindow();
    for (let w = 0; w < 10; w += 1) {
      const at = w * (L.frameWindowMs + 1);
      for (let i = 0; i < L.frameMaxPerWindow; i += 1) {
        const t = i < L.frameStoreSetMaxPerWindow ? 'store.set' : 'hash';
        expect(bucket(at, t).accepted, `window ${w} message ${i}`).toBe(true);
        expect(strict(at, t), `window ${w} message ${i}`).toBe(true);
      }
    }
  });

  it('the strict reading accepts a 17th message and a 9th store.set at one instant, and refuses the 21st and the 11th', () => {
    // The control: the frame's limits sit strictly below the parent's refusal points, so the margin above is real, not an
    // artefact of a simulation that refuses nothing.
    const L = BRIDGE_LIMITS;
    expect(L.frameMaxPerWindow).toBeLessThan(L.bucketRefillPerSecond);
    expect(L.frameStoreSetMaxPerWindow).toBeLessThan(L.storeSetRefillPerSecond);

    const messages = createStrictWindow();
    for (let i = 0; i < L.frameMaxPerWindow + 1; i += 1) expect(messages(0, 'hash'), `message ${i + 1}`).toBe(true);
    for (let i = L.frameMaxPerWindow + 1; i < L.bucketRefillPerSecond; i += 1) expect(messages(0, 'hash'), `message ${i + 1}`).toBe(true);
    expect(messages(0, 'hash'), `message ${L.bucketRefillPerSecond + 1}`).toBe(false);

    const stores = createStrictWindow();
    for (let i = 0; i < L.frameStoreSetMaxPerWindow + 1; i += 1) expect(stores(0, 'store.set'), `store.set ${i + 1}`).toBe(true);
    for (let i = L.frameStoreSetMaxPerWindow + 1; i < L.storeSetRefillPerSecond; i += 1) expect(stores(0, 'store.set'), `store.set ${i + 1}`).toBe(true);
    expect(stores(0, 'store.set'), `store.set ${L.storeSetRefillPerSecond + 1}`).toBe(false);
  });
});
