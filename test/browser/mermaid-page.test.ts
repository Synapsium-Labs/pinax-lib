// The Mermaid module for a page in a real browser (`mermaidPageModule`, src/frame/mermaid-page.ts). The checked build
// (scripts/build-mermaid.mjs, built in memory as test/browser/mermaid-file.test.ts does) leaves ELK out and does not
// draw on load. Mermaid 12.1.0's own default configuration names `layout: 'elk'`, so a page written for the open web
// (it imports Mermaid, names no layout, relies on drawing on load) draws nothing with that file alone. A host puts the
// module `mermaidPageModule(specifier)` returns in front of the build, and the page imports that module. Here the
// page imports it from a path of the test origin, under the harness's `reader` policy, with the build at its own path;
// the last case names the build through an import map, as a host with opaque addresses does.
//
// Each case is its own page, its script reporting through two attributes of the root element, and says what the
// module is held to: the import alone draws on load under dagre; every door that sets configuration keeps the layout
// default; the page's own keys win (a layout it names, `startOnLoad: false`, a theme and a curve); and naming the
// left-out layout gets the build's own error, word for word.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildMermaid, OUT_FILE } from '../../scripts/build-mermaid.mjs';
import { ELK_LEFT_OUT } from '../../scripts/mermaid-elk-stub.mjs';
import { mermaidPageModule } from '../../src/frame/mermaid-page.js';
import { browserFor, closeBrowsers, describeBrowsers, ORIGIN, POLICIES, type BrowserName } from './harness.js';

const BUILD_PATH = `/${OUT_FILE}`;
const MODULE_PATH = '/page-module.mjs';
const OPAQUE = '#lib/mermaid-build';

const SOURCE_ONE = 'flowchart LR\n  A[Start here] --> B[Done]';
const SOURCE_TWO = 'flowchart LR\n  C[Second] --> D[Finished]';
const SOURCE_STATE = 'stateDiagram-v2\n  [*] --> Still\n  Still --> [*]';
// Two types with a layout of their own: a mindmap (cose-bilkent) and a swimlane-beta (swimlane). On the open web, with no
// layout named, each is drawn with its own; a page's explicit name of any layout is that layout's.
const MINDMAP = 'mindmap\n  root((Root))\n    One\n      Alpha\n      Beta\n    Two\n      Gamma\n    Three';
const SWIM = 'swimlane-beta LR\n  subgraph L1[Lane one]\n    A[Start] --> B[Middle]\n  end\n  subgraph L2[Lane two]\n    C[End]\n  end\n  B --> C';

/** Runs first, in the head: it records every policy violation the page reports. */
const WATCH = [
  'window.__violations = [];',
  "document.addEventListener('securitypolicyviolation', (e) => {",
  "  window.__violations.push(e.effectiveDirective + ' ' + (e.blockedURI === '' ? 'inline' : e.blockedURI));",
  '});',
  '',
].join('\n');

/** How long a page that must not draw is watched after its load event, in ms (a draw takes well under 1 s). */
const WATCH_MS = 4000;

/** What every case's script starts with, after its import of `mermaid`: the helpers it reports through. */
const PRELUDE = [
  'const html = document.documentElement;',
  "const pres = [...document.querySelectorAll('pre.mermaid')];",
  'const cfg = () => {',
  '  const c = mermaid.mermaidAPI.getConfig();',
  '  return { layout: c.layout, theme: c.theme, curve: c.flowchart?.curve, securityLevel: c.securityLevel };',
  '};',
  // A failed drawing leaves Mermaid's error figure in the node, so only a figure that is not the error one counts as drawn.
  "const roles = () => pres.map((p) => p.querySelector('svg')?.getAttribute('aria-roledescription') ?? null);",
  "const drawn = () => roles().map((r) => r !== null && r !== 'error');",
  "const touched = () => pres.map((p) => p.hasAttribute('data-processed') || p.querySelector('svg') !== null);",
  "const loaded = () => (document.readyState === 'complete' ? Promise.resolve() : new Promise((r) => addEventListener('load', r)));",
  'const until = async (f, ms) => {',
  '  const t = performance.now();',
  '  while (!f() && performance.now() - t < ms) await new Promise((r) => setTimeout(r, 50));',
  '  return f();',
  '};',
  `const watch = async () => { await loaded(); await new Promise((r) => setTimeout(r, ${String(WATCH_MS)})); };`,
  "const done = (o) => { html.setAttribute('data-result', JSON.stringify(o)); html.setAttribute('data-done', ''); };",
  '',
].join('\n');

/** Draw on load: after the load event, wait for both diagrams, and report the live configuration. */
const ON_LOAD = [
  'await loaded();',
  'const ok = await until(() => drawn().every(Boolean), 30000);',
  'done({ ok, drawn: drawn(), roles: roles(), cfg: cfg(), startOnLoad: mermaid.startOnLoad });',
  '',
].join('\n');

/** A script for each case: the page's own calls, written as a page written for the open web would. */
const SCRIPTS = {
  importOnly: ON_LOAD,
  initializeOn: ['mermaid.initialize({ startOnLoad: true });', ON_LOAD].join('\n'),
  initializeOff: [
    'mermaid.initialize({ startOnLoad: false });',
    'await watch();',
    'const before = { drawn: drawn(), touched: touched(), text: pres.map((p) => p.textContent) };',
    'await mermaid.run();',
    'done({ before, after: drawn(), cfg: cfg() });',
    '',
  ].join('\n'),
  keys: [
    "mermaid.initialize({ startOnLoad: false, theme: 'dark', flowchart: { curve: 'step' } });",
    'const before = { cfg: cfg() };',
    'await mermaid.run();',
    'done({ before, after: drawn(), cfg: cfg() });',
    '',
  ].join('\n'),
  elk: [
    'const [one, two] = pres;',
    "mermaid.initialize({ startOnLoad: false, layout: 'elk' });",
    'let failed = null;',
    'try { await mermaid.run({ nodes: [one] }); } catch (e) { failed = String(e?.message ?? e); }',
    'const cfgElk = cfg();',
    'mermaid.initialize({ startOnLoad: false });',
    'await mermaid.run({ nodes: [two] });',
    'done({ failed, cfgElk, cfgAfter: cfg(), drawn: drawn() });',
    '',
  ].join('\n'),
  elkState: [
    'const [one, , state] = pres;',
    "mermaid.initialize({ startOnLoad: false, layout: 'elk' });",
    'let failed = null;',
    'try { await mermaid.run({ nodes: [state] }); } catch (e) { failed = String(e?.message ?? e); }',
    'const cfgElk = cfg();',
    'mermaid.initialize({ startOnLoad: false });',
    'await mermaid.run({ nodes: [one] });',
    'done({ failed, cfgElk, cfgAfter: cfg(), drawn: drawn() });',
    '',
  ].join('\n'),
  init: [
    'let error = null;',
    "try { await mermaid.init({ securityLevel: 'loose' }, pres[0]); } catch (e) { error = String(e?.message ?? e); }",
    'done({ error, drawn: drawn(), cfg: cfg() });',
    '',
  ].join('\n'),
  initRefused: [
    'mermaid.initialize({ startOnLoad: false });',
    'let sync = null;',
    'let p = null;',
    "try { p = mermaid.init({ theme: 'base', themeVariables: { primaryColor: 'notacolor' } }, pres[0]); } catch (e) { sync = String(e?.message ?? e); }",
    'let rejected = null;',
    'if (p !== null) { try { await p; } catch (e) { rejected = String(e?.message ?? e); } }',
    'done({ sync, isPromise: p instanceof Promise, rejected });',
    '',
  ].join('\n'),
  api: [
    'let error = null;',
    'try {',
    '  mermaid.mermaidAPI.initialize({ startOnLoad: false });',
    '  var before = { cfg: cfg() };',
    '  await mermaid.run();',
    '} catch (e) { error = String(e?.message ?? e); }',
    'done({ error, before, after: drawn(), cfg: cfg() });',
    '',
  ].join('\n'),
} as const;

/**
 * The mindmap and the swimlane-beta, each drawn first by one door with no layout named, then (after load, created by
 * script so the on-load draw never takes them) each drawn again with layouts the page names. A figure's identity is the
 * list of its `g[transform]` values, which differ between layouts.
 */
const OWN_TAIL = [
  "const shape = (p) => { const s = p.querySelector('svg'); return s === null ? null : { role: s.getAttribute('aria-roledescription'), t: [...s.querySelectorAll('g[transform]')].map((g) => g.getAttribute('transform')).join('|') }; };",
  'const first = pres.map(shape);',
  'const named = async (text, layout) => {',
  "  const p = document.createElement('pre'); p.className = 'mermaid'; p.textContent = text; document.body.append(p);",
  '  mermaid.initialize({ startOnLoad: false, layout });',
  '  let error = null;',
  '  try { await mermaid.run({ nodes: [p] }); } catch (e) { error = String(e?.message ?? e); }',
  '  return { error, shape: shape(p) };',
  '};',
  `const MINDMAP = ${JSON.stringify(MINDMAP)};`,
  `const SWIM = ${JSON.stringify(SWIM)};`,
  "await loaded();",
  'done({',
  '  first,',
  "  mindCose: await named(MINDMAP, 'cose-bilkent'), mindDagre: await named(MINDMAP, 'dagre'),",
  "  swimOwn: await named(SWIM, 'swimlane'), swimDagre: await named(SWIM, 'dagre'),",
  '});',
  '',
].join('\n');

/** The own-layout cases' scripts, one per door that sets configuration (and the import alone, drawing on load). */
const OWN_SCRIPTS = {
  ownOnLoad: ['await loaded();', 'await until(() => drawn().every(Boolean), 30000);', OWN_TAIL].join('\n'),
  ownInitialize: ['mermaid.initialize({ startOnLoad: false });', 'await mermaid.run();', OWN_TAIL].join('\n'),
  ownInit: ["await mermaid.init({ startOnLoad: false }, pres);", OWN_TAIL].join('\n'),
  ownApi: ['mermaid.mermaidAPI.initialize({ startOnLoad: false });', 'await mermaid.run();', OWN_TAIL].join('\n'),
  siteCall: [
    'mermaid.initialize({ startOnLoad: false });',
    "mermaid.mermaidAPI.updateSiteConfig({ layout: 'elk' });",
    'const [, swim] = pres;',
    'const add = (text) => { const p = document.createElement(\'pre\'); p.className = \'mermaid\'; p.textContent = text; document.body.append(p); return p; };',
    'const attempt = async (p) => { try { await mermaid.run({ nodes: [p] }); return null; } catch (e) { return String(e?.message ?? e); } };',
    `const flowError = await attempt(add(${JSON.stringify(SOURCE_ONE)}));`,
    'const swimError = await attempt(swim);',
    "const swimRole = swim.querySelector('svg')?.getAttribute('aria-roledescription') ?? null;",
    "mermaid.mermaidAPI.updateSiteConfig({ swimlane: { layout: 'elk' } });",
    `const namedError = await attempt(add(${JSON.stringify(SWIM)}));`,
    'done({ flowError, swimError, swimRole, namedError });',
    '',
  ].join('\n'),
} as const;

type ScriptName = keyof typeof SCRIPTS | keyof typeof OWN_SCRIPTS;

const isOwn = (name: ScriptName | 'opaque'): name is keyof typeof OWN_SCRIPTS => name in OWN_SCRIPTS;

/** The page's own inline probe: the policy must refuse it, so a page served without the policy fails the case. */
const PROBE_SCRIPT = "<script>document.documentElement.setAttribute('data-inline-ran', '');</script>";

function pageHtml(importMap: string | null, own: boolean): string {
  const diagramPres = [SOURCE_ONE, SOURCE_TWO, SOURCE_STATE].map((t) => `<pre class="mermaid">${t.replace(/>/g, '&gt;')}</pre>`).join('\n');
  const ownPres = [MINDMAP, SWIM].map((t) => `<pre class="mermaid">${t.replace(/>/g, '&gt;')}</pre>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Mermaid page module test page</title>
<script src="/watch.js"></script>
${importMap === null ? '' : `<script type="importmap">${importMap}</script>\n`}</head>
<body>
${own ? ownPres : diagramPres}
${PROBE_SCRIPT}
<script type="module" src="/draw.mjs"></script>
</body>
</html>
`;
}

let build: Uint8Array = new Uint8Array();

beforeAll(async () => {
  build = (await buildMermaid()).contents;
}, 300_000);

afterAll(closeBrowsers);

interface Opened {
  readonly result: Record<string, unknown>;
  readonly inlineRan: boolean;
  readonly violations: readonly string[];
  readonly aborted: readonly string[];
  readonly missing: readonly string[];
}

/** The page's own probe's violation. */
const PROBE = /^script-src(?:-elem)? inline$/;

/**
 * Open a page whose module script is `script`, importing `mermaid` from the page module, in a fresh context under the
 * `reader` policy (with the import map's hash added when the page holds one), and read what the script reported.
 */
async function open(browser: BrowserName, name: ScriptName | 'opaque'): Promise<Opened> {
  const opaque = name === 'opaque';
  const importMap = opaque ? JSON.stringify({ imports: { [OPAQUE]: BUILD_PATH, mermaid: MODULE_PATH } }) : null;
  const specifier = opaque ? 'mermaid' : MODULE_PATH;
  const body = opaque ? SCRIPTS.importOnly : isOwn(name) ? OWN_SCRIPTS[name] : SCRIPTS[name];
  const policy =
    importMap === null
      ? POLICIES.reader
      : POLICIES.reader.replace(`script-src ${ORIGIN}`, `script-src ${ORIGIN} 'sha256-${createHash('sha256').update(importMap).digest('base64')}'`);
  const files = new Map<string, { body: string | Uint8Array; type: string }>([
    ['/', { body: pageHtml(importMap, !opaque && isOwn(name)), type: 'text/html; charset=utf-8' }],
    ['/watch.js', { body: WATCH, type: 'text/javascript; charset=utf-8' }],
    ['/draw.mjs', { body: `import mermaid from '${specifier}';\n${PRELUDE}${body}`, type: 'text/javascript; charset=utf-8' }],
    [MODULE_PATH, { body: mermaidPageModule(opaque ? OPAQUE : BUILD_PATH), type: 'text/javascript; charset=utf-8' }],
    [BUILD_PATH, { body: build, type: 'text/javascript; charset=utf-8' }],
  ]);
  const context = await (await browserFor(browser)).newContext({ viewport: { width: 1000, height: 800 }, serviceWorkers: 'block' });
  const aborted: string[] = [];
  const missing: string[] = [];
  try {
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      const f = url.origin === ORIGIN ? files.get(url.pathname) : undefined;
      if (url.origin !== ORIGIN) {
        aborted.push(url.href);
        await route.abort('blockedbyclient');
      } else if (f === undefined) {
        missing.push(url.pathname);
        await route.fulfill({ status: 404, body: '' });
      } else {
        const headers: Record<string, string> = { 'content-type': f.type };
        if (url.pathname === '/') headers['content-security-policy'] = policy;
        await route.fulfill({ status: 200, headers, body: Buffer.from(f.body) });
      }
    });
    const page = await context.newPage();
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-done'), null, { timeout: 45_000 });
    const got = await page.evaluate(() => ({
      result: document.documentElement.getAttribute('data-result') ?? 'null',
      inlineRan: document.documentElement.hasAttribute('data-inline-ran'),
      violations: [...(window as unknown as { __violations: string[] }).__violations],
    }));
    return { result: JSON.parse(got.result) as Record<string, unknown>, inlineRan: got.inlineRan, violations: got.violations, aborted, missing };
  } finally {
    await context.close();
  }
}

/** The policy held, nothing but the probe was refused, and nothing was asked of any other origin or path. */
function expectQuiet(got: Opened): void {
  expect(got.inlineRan).toBe(false);
  expect(got.violations.filter((v) => PROBE.test(v)).length).toBeGreaterThan(0);
  expect(got.violations.filter((v) => !PROBE.test(v))).toEqual([]);
  expect({ aborted: got.aborted, missing: got.missing }).toEqual({ aborted: [], missing: [] });
}

const DAGRE = { layout: 'dagre' };

interface Shape {
  readonly role: string | null;
  readonly t: string;
}
interface Named {
  readonly error: string | null;
  readonly shape: Shape | null;
}

/**
 * A mindmap and a swimlane-beta drawn with no layout named are laid out as they are with their own layout named
 * (cose-bilkent, swimlane), and not as with dagre: the module's default must not take their own away.
 */
function expectOwnLayouts(result: Record<string, unknown>): void {
  const r = result as { first: (Shape | null)[]; mindCose: Named; mindDagre: Named; swimOwn: Named; swimDagre: Named };
  for (const n of [r.mindCose, r.mindDagre, r.swimOwn, r.swimDagre]) {
    expect(n.error).toBeNull();
    expect(n.shape).not.toBeNull();
    expect(n.shape?.role).not.toBe('error');
    expect(n.shape?.t).not.toBe('');
  }
  const [mind, swim] = r.first;
  expect(mind).not.toBeNull();
  expect(swim).not.toBeNull();
  expect(mind?.role).not.toBe('error');
  expect(swim?.role).not.toBe('error');
  expect(mind?.role).toBe(r.mindCose.shape?.role);
  expect(swim?.role).toBe(r.swimOwn.shape?.role);
  expect(mind?.t).toBe(r.mindCose.shape?.t);
  expect(mind?.t).not.toBe(r.mindDagre.shape?.t);
  expect(swim?.t).toBe(r.swimOwn.shape?.t);
  expect(swim?.t).not.toBe(r.swimDagre.shape?.t);
}

describeBrowsers((browser) => {
  it('the import alone draws every pre.mermaid on load, with layout dagre, state diagrams included', async () => {
    const got = await open(browser, 'importOnly');
    expect(got.result).toMatchObject({ ok: true, drawn: [true, true, true], roles: ['flowchart-v2', 'flowchart-v2', 'stateDiagram'], startOnLoad: true, cfg: DAGRE });
    expectQuiet(got);
  });

  it('initialize({ startOnLoad: true }) with no layout draws on load', async () => {
    const got = await open(browser, 'initializeOn');
    expect(got.result).toMatchObject({ ok: true, drawn: [true, true, true], cfg: DAGRE });
    expectQuiet(got);
  });

  it('initialize({ startOnLoad: false }) draws nothing on load, and run() then draws, under dagre', async () => {
    const got = await open(browser, 'initializeOff');
    expect(got.result).toMatchObject({
      before: { drawn: [false, false, false], touched: [false, false, false], text: [SOURCE_ONE, SOURCE_TWO, SOURCE_STATE] },
      after: [true, true, true],
      cfg: DAGRE,
    });
    expectQuiet(got);
  });

  it("keeps the page's theme and curve, adds only the layout default, and draws on run()", async () => {
    const got = await open(browser, 'keys');
    expect(got.result).toMatchObject({
      before: { cfg: { theme: 'dark', curve: 'step', ...DAGRE } },
      after: [true, true, true],
      cfg: { theme: 'dark', curve: 'step', ...DAGRE },
    });
    expectQuiet(got);
  });

  it("a page that names the left-out layout gets the build's own error, then goes on with the default", async () => {
    const got = await open(browser, 'elk');
    expect(got.result).toMatchObject({
      failed: ELK_LEFT_OUT,
      cfgElk: { layout: 'elk' },
      cfgAfter: DAGRE,
      drawn: [false, true, false],
    });
    expectQuiet(got);
  });

  it('a page that names the left-out layout and draws a state diagram gets the build\'s own error too, then goes on', async () => {
    const got = await open(browser, 'elkState');
    expect(got.result).toMatchObject({
      failed: ELK_LEFT_OUT,
      cfgElk: { layout: 'elk' },
      cfgAfter: DAGRE,
      drawn: [true, false, false],
    });
    expectQuiet(got);
  });

  it('the deprecated init with a config that names no layout draws, and the layout reads dagre', async () => {
    const got = await open(browser, 'init');
    expect(got.result).toMatchObject({ error: null, cfg: { securityLevel: 'loose', ...DAGRE } });
    expect((got.result['drawn'] as boolean[])[0]).toBe(true);
    expectQuiet(got);
  });

  it("the deprecated init with a config the build refuses rejects with the build's own error, and throws nothing synchronously", async () => {
    const got = await open(browser, 'initRefused');
    expect(got.result).toEqual({ sync: null, isPromise: true, rejected: 'Unsupported color format: "notacolor"' });
    expectQuiet(got);
  });

  it('mermaidAPI.initialize with no layout keeps the default: run() draws, and the layout reads dagre', async () => {
    const got = await open(browser, 'api');
    expect(got.result).toMatchObject({ error: null, before: { cfg: DAGRE }, after: [true, true, true], cfg: DAGRE });
    expectQuiet(got);
  });

  it('a host that names the build through an import map (an opaque specifier) gets the same page, drawing on load', async () => {
    const got = await open(browser, 'opaque');
    expect(got.result).toMatchObject({ ok: true, drawn: [true, true, true], startOnLoad: true, cfg: DAGRE });
    expectQuiet(got);
  });

  it('a mindmap and a swimlane-beta keep their own layouts behind the module, drawn on load', async () => {
    const got = await open(browser, 'ownOnLoad');
    expectOwnLayouts(got.result);
    expectQuiet(got);
  });

  it('a mindmap and a swimlane-beta keep their own layouts after initialize with no layout', async () => {
    const got = await open(browser, 'ownInitialize');
    expectOwnLayouts(got.result);
    expectQuiet(got);
  });

  it('a mindmap and a swimlane-beta keep their own layouts after the deprecated init with a config that names none', async () => {
    const got = await open(browser, 'ownInit');
    expectOwnLayouts(got.result);
    expectQuiet(got);
  });

  it("after the page's own mermaidAPI.updateSiteConfig({ layout }), a swimlane-beta keeps the module's swimlane default until the page names swimlane.layout (the disclosed exception)", async () => {
    const got = await open(browser, 'siteCall');
    expect(got.result).toEqual({ flowError: ELK_LEFT_OUT, swimError: null, swimRole: 'swimlane', namedError: ELK_LEFT_OUT });
    expectQuiet(got);
  });

  it('a mindmap and a swimlane-beta keep their own layouts after mermaidAPI.initialize with no layout', async () => {
    const got = await open(browser, 'ownApi');
    expectOwnLayouts(got.result);
    expectQuiet(got);
  });
});
