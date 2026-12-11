// The Mermaid module for a page (`mermaidPageModule`, src/frame/mermaid-page.ts). It returns the text of an ES module
// a host serves in front of the library's checked Mermaid build, so a page written for the open web (it imports
// Mermaid, names no layout, relies on drawing on load) still draws with a build that leaves ELK out. The whole text is
// pinned here; the page's behaviour is test/browser/mermaid-page.test.ts's. The specifier is spliced into a string
// literal inside a module a host may inline in a script element, so every character that could end either is refused.
import { describe, expect, it } from 'vitest';
import * as frame from '../src/frame/index.js';
import { mermaidPageModule } from '../src/frame/mermaid-page.js';

/** The module for a specifier: the text the function is held to, line by line. */
function expected(specifier: string): string {
  return [
    `import m from '${specifier}';`,
    "const fill = (o) => { const c = o ?? {}; const s = c.state; return { ...c, layout: c.layout ?? 'dagre', state: s === undefined || s === null || typeof s === 'object' ? { ...s, layout: s?.layout ?? c.layout ?? 'dagre' } : s }; };",
    'm.initialize(fill({}));',
    'm.startOnLoad = true;',
    'const api = Object.freeze({ ...m.mermaidAPI, initialize: (o) => m.mermaidAPI.initialize(fill(o)) });',
    'const own = { initialize: (o) => m.initialize(fill(o)), init: (o, ...r) => m.init(o ? fill(o) : o, ...r), mermaidAPI: api };',
    'export default new Proxy(m, { get: (t, k) => (Object.hasOwn(own, k) ? own[k] : Reflect.get(t, k)), set: (t, k, v) => (Object.hasOwn(own, k) ? ((own[k] = v), true) : Reflect.set(t, k, v)) });',
    '',
  ].join('\n');
}

describe('mermaidPageModule', () => {
  it('is listed by the ./frame entry', () => {
    expect(Object.keys(frame)).toContain('mermaidPageModule');
    expect(frame.mermaidPageModule).toBe(mermaidPageModule);
  });

  it('returns the whole module text for a URL path', () => {
    expect(mermaidPageModule('/static/pinax-lib/mermaid/mermaid.mjs')).toBe(expected('/static/pinax-lib/mermaid/mermaid.mjs'));
  });

  it('returns the whole module text for an import map name', () => {
    expect(mermaidPageModule('#lib/mermaid-build')).toBe(expected('#lib/mermaid-build'));
  });

  it('pins the text literally, not through the helper above', () => {
    expect(mermaidPageModule('/m.mjs')).toBe(
      "import m from '/m.mjs';\n" +
        "const fill = (o) => { const c = o ?? {}; const s = c.state; return { ...c, layout: c.layout ?? 'dagre', state: s === undefined || s === null || typeof s === 'object' ? { ...s, layout: s?.layout ?? c.layout ?? 'dagre' } : s }; };\n" +
        'm.initialize(fill({}));\n' +
        'm.startOnLoad = true;\n' +
        'const api = Object.freeze({ ...m.mermaidAPI, initialize: (o) => m.mermaidAPI.initialize(fill(o)) });\n' +
        'const own = { initialize: (o) => m.initialize(fill(o)), init: (o, ...r) => m.init(o ? fill(o) : o, ...r), mermaidAPI: api };\n' +
        'export default new Proxy(m, { get: (t, k) => (Object.hasOwn(own, k) ? own[k] : Reflect.get(t, k)), set: (t, k, v) => (Object.hasOwn(own, k) ? ((own[k] = v), true) : Reflect.set(t, k, v)) });\n',
    );
  });

  it('is plain ASCII with no "<" and no line terminator but "\\n"', () => {
    for (const s of ['/static/pinax-lib/mermaid/mermaid.mjs', '#lib/mermaid-build', 'https://example.test/a/b.mjs?x=1&y=2#z']) {
      const text = mermaidPageModule(s);
      expect(text).toMatch(/^[\x20-\x7e\n]*$/);
      expect(text).not.toContain('<');
      expect(text).not.toMatch(/[\r\u2028\u2029]/);
      expect(text.endsWith('\n')).toBe(true);
    }
  });

  it('accepts every allowed URL character, and 2048 characters', () => {
    const all = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~:/?#[]@!$&()*+,;=%";
    expect(mermaidPageModule(all)).toBe(expected(all));
    const long = '/'.repeat(2048);
    expect(mermaidPageModule(long)).toBe(expected(long));
  });

  const refused: readonly [string, string][] = [
    ['a single quote', "'"],
    ['a quote inside', "x'y"],
    ['a backslash', '\\'],
    ['a double quote', '"'],
    ['a backtick', '`'],
    ['a less-than sign', '<'],
    ['a script end tag', '</script>'],
    ['a greater-than sign', '>'],
    ['a space', '/a b.mjs'],
    ['a tab', '/a\tb.mjs'],
    ['a newline', '/a\nb.mjs'],
    ['a carriage return', '/a\rb.mjs'],
    ['U+2028', '/a\u2028b.mjs'],
    ['U+2029', '/a\u2029b.mjs'],
    ['a NUL', '/a\u0000b.mjs'],
    ['DEL', '/a\u007fb.mjs'],
    ['a non-ASCII letter', '/caf\u00e9.mjs'],
    ['a curly quote', '/\u2019.mjs'],
  ];
  for (const [name, s] of refused) {
    it(`refuses ${name} with a RangeError`, () => {
      expect(() => mermaidPageModule(s)).toThrow(RangeError);
    });
  }

  it('refuses the empty string and 2049 characters, each saying its rule', () => {
    expect(() => mermaidPageModule('')).toThrow(RangeError);
    expect(() => mermaidPageModule('')).toThrow(/empty/);
    expect(() => mermaidPageModule('/'.repeat(2049))).toThrow(RangeError);
    expect(() => mermaidPageModule('/'.repeat(2049))).toThrow(/2048/);
    expect(() => mermaidPageModule("x'y")).toThrow(/character/);
  });

  for (const [name, v] of [
    ['undefined', undefined],
    ['null', null],
    ['a number', 1],
    ['an object', {}],
    ['a String object', new String('/m.mjs')],
  ] as const) {
    it(`refuses ${name} with a TypeError`, () => {
      expect(() => mermaidPageModule(v as unknown as string)).toThrow(TypeError);
      expect(() => mermaidPageModule(v as unknown as string)).toThrow(/must be a string/);
    });
  }
});

/**
 * Run the module's text against a fake build, as a page would see it: the `import` line is dropped, the fake is the
 * module's `m` and the `export default` becomes the return value. The fake records each configuration it is given.
 */
function load() {
  const calls: { door: string; arg: unknown }[] = [];
  const build: Record<string, unknown> = {
    initialize: (o: unknown) => calls.push({ door: 'initialize', arg: o }),
    init: (...a: unknown[]) => calls.push({ door: 'init', arg: a }),
    mermaidAPI: Object.freeze({ initialize: (o: unknown) => calls.push({ door: 'api', arg: o }), getConfig: () => 'cfg' }),
    parseError: undefined,
  };
  const text = mermaidPageModule('/m.mjs').replace(/^import m from '[^']*';\n/, '').replace('export default ', 'return ');
  const mermaid = new Function('m', text)(build) as Record<string, any>;
  return { mermaid, calls, build };
}

describe('mermaidPageModule, run against a fake build', () => {
  it("sets the two layout defaults once at import, and the build's own startOnLoad to true", () => {
    const { calls, build } = load();
    expect(calls).toEqual([{ door: 'initialize', arg: { layout: 'dagre', state: { layout: 'dagre' } } }]);
    expect(build['startOnLoad']).toBe(true);
  });

  it('fills the layout on initialize, init (with a config) and mermaidAPI.initialize, and keeps every page key', () => {
    const { mermaid, calls } = load();
    calls.length = 0;
    mermaid['initialize']({ theme: 'dark', flowchart: { curve: 'step' } });
    mermaid['init']({ securityLevel: 'loose' }, 'node', 'cb');
    mermaid['mermaidAPI'].initialize({ startOnLoad: false });
    const filled = { layout: 'dagre', state: { layout: 'dagre' } };
    expect(calls).toEqual([
      { door: 'initialize', arg: { theme: 'dark', flowchart: { curve: 'step' }, ...filled } },
      { door: 'init', arg: [{ securityLevel: 'loose', ...filled }, 'node', 'cb'] },
      { door: 'api', arg: { startOnLoad: false, ...filled } },
    ]);
  });

  it('passes init a falsy config through, so Mermaid does not initialise', () => {
    const { mermaid, calls } = load();
    calls.length = 0;
    mermaid['init'](undefined, 'node');
    expect(calls).toEqual([{ door: 'init', arg: [undefined, 'node'] }]);
  });

  it('sends a global layout to state diagrams as Mermaid does; a state layout of its own wins; a non-object state is kept', () => {
    const { mermaid, calls } = load();
    calls.length = 0;
    mermaid['initialize']({ layout: 'elk' });
    mermaid['initialize']({ layout: 'elk', state: { layout: 'dagre', other: 1 } });
    mermaid['initialize']({ state: { other: 1 } });
    mermaid['initialize']({ state: 'x' });
    mermaid['initialize'](undefined);
    expect(calls.map((c) => c.arg)).toEqual([
      { layout: 'elk', state: { layout: 'elk' } },
      { layout: 'elk', state: { layout: 'dagre', other: 1 } },
      { layout: 'dagre', state: { other: 1, layout: 'dagre' } },
      { layout: 'dagre', state: 'x' },
      { layout: 'dagre', state: { layout: 'dagre' } },
    ]);
  });

  it('reads every other property from the build and writes it to the build', () => {
    const { mermaid, build } = load();
    const fn = () => undefined;
    mermaid['parseError'] = fn;
    mermaid['startOnLoad'] = false;
    expect(build['parseError']).toBe(fn);
    expect(build['startOnLoad']).toBe(false);
    expect(mermaid['startOnLoad']).toBe(false);
  });

  it('lets a page replace initialize, init or mermaidAPI: it reads back its own value, and the build keeps its own', () => {
    const { mermaid, build } = load();
    const buildInit = build['initialize'];
    const mine = () => 'mine';
    const api = { initialize: () => 'api' };
    mermaid['initialize'] = mine;
    mermaid['init'] = mine;
    mermaid['mermaidAPI'] = api;
    expect(mermaid['initialize']).toBe(mine);
    expect(mermaid['init']).toBe(mine);
    expect(mermaid['mermaidAPI']).toBe(api);
    expect(build['initialize']).toBe(buildInit);
    expect(build['mermaidAPI']).not.toBe(api);
  });
});
