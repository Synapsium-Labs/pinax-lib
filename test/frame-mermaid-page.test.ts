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
    "const site = (o) => { if (o?.layout != null) return; const d = { layout: 'dagre' }; if (o?.swimlane?.layout == null) d.swimlane = { layout: 'swimlane' }; m.mermaidAPI.updateSiteConfig(d); };",
    'site();',
    'm.startOnLoad = true;',
    'const api = Object.freeze({ ...m.mermaidAPI, initialize: (o) => { m.mermaidAPI.initialize(o); site(o); } });',
    'const own = { initialize: (o) => { m.initialize(o); site(o); }, init: (o, ...r) => { if (o) { try { m.initialize(o); } catch { return m.init(o, ...r); } site(o); } return m.init(o ? undefined : o, ...r); }, mermaidAPI: api };',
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
        "const site = (o) => { if (o?.layout != null) return; const d = { layout: 'dagre' }; if (o?.swimlane?.layout == null) d.swimlane = { layout: 'swimlane' }; m.mermaidAPI.updateSiteConfig(d); };\n" +
        'site();\n' +
        'm.startOnLoad = true;\n' +
        'const api = Object.freeze({ ...m.mermaidAPI, initialize: (o) => { m.mermaidAPI.initialize(o); site(o); } });\n' +
        'const own = { initialize: (o) => { m.initialize(o); site(o); }, init: (o, ...r) => { if (o) { try { m.initialize(o); } catch { return m.init(o, ...r); } site(o); } return m.init(o ? undefined : o, ...r); }, mermaidAPI: api };\n' +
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
 * module's `m` and the `export default` becomes the return value. The fake records each call it receives: the build's
 * own `initialize` and `init`, and `mermaidAPI.initialize` and `mermaidAPI.updateSiteConfig`.
 */
function load() {
  const calls: { door: string; arg: unknown }[] = [];
  const build: Record<string, unknown> = {
    initialize: (o: unknown) => calls.push({ door: 'initialize', arg: o }),
    init: (...a: unknown[]) => calls.push({ door: 'init', arg: a }),
    mermaidAPI: Object.freeze({
      initialize: (o: unknown) => calls.push({ door: 'api', arg: o }),
      updateSiteConfig: (d: unknown) => calls.push({ door: 'site', arg: d }),
      getConfig: () => 'cfg',
    }),
    parseError: undefined,
    toString: () => 'the build',
  };
  const text = mermaidPageModule('/m.mjs').replace(/^import m from '[^']*';\n/, '').replace('export default ', 'return ');
  const mermaid = new Function('m', text)(build) as Record<string, any>;
  return { mermaid, calls, build };
}

const BOTH = { layout: 'dagre', swimlane: { layout: 'swimlane' } };
const DAGRE_ONLY = { layout: 'dagre' };

/** The three doors that set configuration, each with the call the build's own door receives. */
const DOORS: readonly { name: string; call: (m: Record<string, any>, cfg: unknown) => void; build: string }[] = [
  { name: 'initialize', call: (m, cfg) => m['initialize'](cfg), build: 'initialize' },
  { name: 'init', call: (m, cfg) => m['init'](cfg, 'node', 'cb'), build: 'initialize' },
  { name: 'mermaidAPI.initialize', call: (m, cfg) => m['mermaidAPI'].initialize(cfg), build: 'api' },
];

describe('mermaidPageModule, run against a fake build', () => {
  it("adds the two defaults to the site configuration once at import, calls no initialize, and sets the build's own startOnLoad to true", () => {
    const { calls, build } = load();
    expect(calls).toEqual([{ door: 'site', arg: BOTH }]);
    expect(build['startOnLoad']).toBe(true);
  });

  for (const door of DOORS) {
    describe(`door ${door.name}`, () => {
      /** Run the door with `cfg` and return the build's configuration call, the site calls and the page's cfg. */
      function run(cfg: unknown) {
        const { mermaid, calls } = load();
        calls.length = 0;
        door.call(mermaid, cfg);
        return {
          init: calls.filter((c) => c.door === door.build),
          site: calls.filter((c) => c.door === 'site').map((c) => c.arg),
          order: calls.map((c) => c.door),
        };
      }

      it('hands the build the page\'s own object (the same reference), and adds both defaults to the site configuration', () => {
        const cfg = { theme: 'dark', flowchart: { curve: 'step' } };
        const r = run(cfg);
        expect(r.init).toHaveLength(1);
        expect(r.init[0]!.arg).toBe(cfg);
        expect(cfg).toEqual({ theme: 'dark', flowchart: { curve: 'step' } });
        expect(r.site).toEqual([BOTH]);
        // The default goes in after the build's own call, which resets the site configuration; before it, it would be lost.
        expect(r.order).toEqual(door.name === 'init' ? ['initialize', 'site', 'init'] : [door.build, 'site']);
      });

      for (const layout of ['elk', 'dagre', '']) {
        it(`a global layout the page names (${JSON.stringify(layout)}) is the page's: nothing is added`, () => {
          const cfg = { layout };
          const r = run(cfg);
          expect(r.init[0]!.arg).toBe(cfg);
          expect(r.site).toEqual([]);
        });
      }

      it('a global layout of null names nothing (Mermaid drops a null): both defaults are added, and the page\'s object is handed on', () => {
        const cfg = { layout: null };
        const r = run(cfg);
        expect(r.init[0]!.arg).toBe(cfg);
        expect(r.site).toEqual([BOTH]);
      });

      for (const [name, swimlane] of [
        ['null', null],
        ['an empty array', []],
        ['an object with layout null', { layout: null }],
        ['an object with no layout', { other: 1 }],
      ] as const) {
        it(`a swimlane that is ${name} still gets the swimlane default`, () => {
          const cfg = { swimlane };
          const r = run(cfg);
          expect(r.init[0]!.arg).toBe(cfg);
          expect(r.site).toEqual([BOTH]);
        });
      }

      it('a layout under swimlane the page names keeps that section: only the global default is added', () => {
        const cfg = { swimlane: { layout: 'x' } };
        const r = run(cfg);
        expect(r.init[0]!.arg).toBe(cfg);
        expect(r.site).toEqual([DAGRE_ONLY]);
      });

      it('a swimlane that is a string: the swimlane default is still sent (Mermaid\'s merge skips it onto a string)', () => {
        const cfg = { swimlane: 'str' };
        const r = run(cfg);
        expect(r.init[0]!.arg).toBe(cfg);
        expect(r.site).toEqual([BOTH]);
      });

      it('an array config reaches the build as the identical value, and the module reads no layout from its elements (a layout named inside it is overridden)', () => {
        const cfg = [{ layout: 'elk' }];
        const r = run(cfg);
        expect(r.init).toHaveLength(1);
        expect(r.init[0]!.arg).toBe(cfg);
        expect(r.site).toEqual([BOTH]);
      });

      it('a string config reaches the build as the identical value, and the module reads no layout from it', () => {
        const r = run('x');
        expect(r.init).toHaveLength(1);
        expect(r.init[0]!.arg).toBe('x');
        expect(r.site).toEqual([BOTH]);
      });
    });
  }

  for (const door of DOORS.filter((d) => d.name !== 'init')) {
    it(`door ${door.name}: no config at all (undefined) is handed on as undefined, and gets the defaults`, () => {
      const { mermaid, calls } = load();
      calls.length = 0;
      door.call(mermaid, undefined);
      expect(calls.filter((c) => c.door === door.build)).toEqual([{ door: door.build, arg: undefined }]);
      expect(calls.filter((c) => c.door === 'site').map((c) => c.arg)).toEqual([BOTH]);
    });
  }

  for (const [name, call] of [
    ['initialize()', (m: Record<string, any>) => m['initialize']()],
    ['mermaidAPI.initialize()', (m: Record<string, any>) => m['mermaidAPI'].initialize()],
    ['initialize(null)', (m: Record<string, any>) => m['initialize'](null)],
    ['mermaidAPI.initialize(null)', (m: Record<string, any>) => m['mermaidAPI'].initialize(null)],
  ] as const) {
    it(`${name} with no object does not throw, and adds both defaults`, () => {
      const { mermaid, calls } = load();
      calls.length = 0;
      expect(() => call(mermaid)).not.toThrow();
      expect(calls.filter((c) => c.door === 'site').map((c) => c.arg)).toEqual([BOTH]);
    });
  }

  it('init() with no config calls neither initialize nor updateSiteConfig, and hands the falsy value on as passed', () => {
    const { mermaid, calls } = load();
    calls.length = 0;
    mermaid['init'](undefined, 'node');
    mermaid['init'](null, 'node2');
    mermaid['init']('', 'node3');
    expect(calls).toEqual([
      { door: 'init', arg: [undefined, 'node'] },
      { door: 'init', arg: [null, 'node2'] },
      { door: 'init', arg: ['', 'node3'] },
    ]);
  });

  it('init(cfg, nodes, cb) is one initialize with cfg, one updateSiteConfig, then the build\'s init with no config', () => {
    const { mermaid, calls } = load();
    calls.length = 0;
    const cfg = { securityLevel: 'loose' };
    mermaid['init'](cfg, 'node', 'cb');
    expect(calls).toEqual([
      { door: 'initialize', arg: cfg },
      { door: 'site', arg: BOTH },
      { door: 'init', arg: [undefined, 'node', 'cb'] },
    ]);
  });

  it("init with a config the build's initialize refuses returns the build's own init of the page's arguments: a rejection with the build's error, nothing thrown synchronously", async () => {
    const { mermaid, calls, build } = load();
    calls.length = 0;
    const refused = new Error('Unsupported color format: "notacolor"');
    // As the build does: initialize throws on a config it refuses, and init is async (it logs its deprecation warning,
    // then calls initialize inside), so a refused config becomes a rejected promise.
    build['initialize'] = (o: unknown) => {
      calls.push({ door: 'initialize', arg: o });
      throw refused;
    };
    build['init'] = async (...a: unknown[]) => {
      calls.push({ door: 'init', arg: a });
      calls.push({ door: 'warn', arg: 'mermaid.init is deprecated. Please use run instead.' });
      if (a[0]) (build['initialize'] as (o: unknown) => void)(a[0]);
    };
    const cfg = { theme: 'base', themeVariables: { primaryColor: 'notacolor' } };
    let returned: unknown;
    expect(() => {
      returned = mermaid['init'](cfg, 'node', 'cb');
    }).not.toThrow();
    expect(returned).toBeInstanceOf(Promise);
    await expect(returned).rejects.toBe(refused);
    expect(calls).toEqual([
      { door: 'initialize', arg: cfg },
      { door: 'init', arg: [cfg, 'node', 'cb'] },
      { door: 'warn', arg: 'mermaid.init is deprecated. Please use run instead.' },
      { door: 'initialize', arg: cfg },
    ]);
  });

  it('a layout that is the empty string is kept as the page\'s own (the guard is `!= null`, not a falsy check)', () => {
    const { mermaid, calls } = load();
    calls.length = 0;
    mermaid['initialize']({ layout: '' });
    expect(calls.filter((c) => c.door === 'site')).toEqual([]);
  });

  it('the mermaidAPI the page reads is frozen', () => {
    const { mermaid } = load();
    expect(Object.isFrozen(mermaid['mermaidAPI'])).toBe(true);
  });

  it("the mermaidAPI the page reads keeps the build's other members", () => {
    const { mermaid } = load();
    expect(mermaid['mermaidAPI'].getConfig()).toBe('cfg');
  });

  it("answers only its own three names itself: every other property, an inherited one too, is the build's own", () => {
    const { mermaid, build } = load();
    expect(mermaid['toString']).toBe(build['toString']);
    expect(mermaid['hasOwnProperty']).toBe(Object.prototype.hasOwnProperty);
    expect(mermaid['initialize']).not.toBe(build['initialize']);
    expect(mermaid['init']).not.toBe(build['init']);
    expect(mermaid['mermaidAPI']).not.toBe(build['mermaidAPI']);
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
