// @vitest-environment jsdom
// Navigation and the reading position (docserver L2, Task 14): the entry's goToHash and its option types, the
// delegated click (a hash link with its `from` token, onLink, a hash link this root cannot resolve), initialHash and
// the stored position (LD7, LD8), RF1's names and RF4's stored values, the position written behind, position.keep, the
// pin and what releases it, the flash, goToHash, `j` and `k`, and the section link.
//
// jsdom has no layout: a stage gives every element a top in a page of its own (`tops`, from the page's start), a
// scroll position (`y`) that window.scrollTo and scrollIntoView move, a viewport height, and the element a point
// lookup answers (`hit`). The feature list is the real one with probes: `before` runs just before the position feature
// (to define IDs it lands on), `after` after every feature.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  destroyEnhancement,
  enhance,
  goToHash,
  runEnhancementCommand,
  type ChromeOptions,
  type CommitEntry,
  type EnhanceOptions,
  type MermaidOptions,
  type VocabularyOptions,
} from '../src/enhance/index.js';
import type { Feature } from '../src/enhance/features.js';
import { CHROME_ATTR } from '../src/enhance/journal.js';
import { contextOf } from '../src/enhance/lifecycle.js';
import { checkAnchor, createPosition, FLASH_MS, HEAD_GAP, ID_GAP, parseToken, PIN_MS, PIN_RELEASE, placeOf, SMOOTH_MS, TOKEN, tokenOf } from '../src/enhance/nav.js';
import type { IndexEntry } from '../src/enhance/registry.js';
import { docKey, posKeyOf } from '../src/enhance/state.js';
import type { FeatureContext } from '../src/enhance/types.js';
import { render } from '../src/render/index.js';

const hooks = vi.hoisted(() => ({ before: [] as unknown[], after: [] as unknown[] }));

vi.mock('../src/enhance/features.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/enhance/features.js')>();
  const features = (): Feature[] => {
    const list = [...real.features()];
    const at = list.findIndex((f) => f.name === 'position');
    return [...list.slice(0, at), ...(hooks.before as Feature[]), ...list.slice(at), ...(hooks.after as Feature[])];
  };
  return { ...real, features };
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DOC = [
  '# Navigation sample',
  '',
  '**Spec** · 2026-10-20 · Status: Draft',
  '',
  '## In short',
  '',
  '- One line.',
  '',
  '## 1. Scope',
  '',
  'What this covers: [the design](#2-design), [a sibling](other.md), [a missing one](#nowhere) and [the first row](#R1).',
  '',
  '## 2. Design',
  '',
  '| ID | What | Status |',
  '|---|---|---|',
  '| R1 | First | Agreed |',
  '| R2 | Second | Pending |',
  '',
  '### Details',
  '',
  'Detail text.',
  '',
  '### Details',
  '',
  'A second heading of the same text, so its id repeats with a suffix.',
  '',
  '## 3. Plan',
  '',
  'Plan text.',
  '',
  '## Where things stand',
  '',
  '### Agreed',
  '',
  '- One thing',
  '',
].join('\n');

const mounted: HTMLElement[] = [];

function mount(md = DOC): HTMLElement {
  const parsed = new DOMParser().parseFromString(`<!doctype html><body>${render(md).html}`, 'text/html');
  const root = document.createElement('main');
  root.append(...Array.from(parsed.body.childNodes).map((n) => document.importNode(n, true)));
  document.body.append(root);
  mounted.push(root);
  return root;
}

function ctxOf(root: HTMLElement): FeatureContext {
  const ctx = contextOf(root);
  if (ctx === undefined) throw new Error('no context: the root is not enhanced');
  return ctx;
}

/** The element of `root` with this tag and id (a walk, never an id lookup). */
function el(root: Element, tag: string, id: string): HTMLElement {
  const found = Array.from(root.querySelectorAll(tag)).find((c) => c.id === id);
  if (found === undefined) throw new Error(`no ${tag}#${id}`);
  return found as HTMLElement;
}

/** The first element in `root` matching a static selector. */
function find(root: Element, selector: string): HTMLElement {
  const found = root.querySelector(selector);
  if (found === null) throw new Error(`nothing matches ${selector}`);
  return found as HTMLElement;
}

/** The first block after the heading `id` that is the document's (folds put a chrome note right after a heading). */
function blockAfter(root: Element, id: string): HTMLElement {
  for (let n = el(root, 'h2', id).nextElementSibling; n !== null; n = n.nextElementSibling) if (!n.hasAttribute(CHROME_ATTR)) return n as HTMLElement;
  throw new Error(`nothing after ${id}`);
}

/** The body row of the document's table that holds `id` in its first cell. */
function row(root: Element, id: string): HTMLElement {
  const found = Array.from(root.querySelectorAll('tbody tr')).find((r) => r.firstElementChild?.textContent === id);
  if (found === undefined) throw new Error(`no row ${id}`);
  return found as HTMLElement;
}

/** Define the ID `id` on its row, just before the position feature builds (as ids.ts will). */
function defineRow(id: string): void {
  hooks.before.push({
    name: 'define',
    build: (ctx: FeatureContext) => {
      const r = row(ctx.root, id);
      const entry: IndexEntry = { id, kind: 'row', title: id, status: null, group: 'Design', target: r, row: r, heads: ['ID', 'What', 'Status'] };
      ctx.index.define(entry);
    },
  } satisfies Feature);
}

/** Click `el`; whether the root's handlers prevented the default (the browser's own is stopped after). */
function click(target: Element, init: MouseEventInit = {}): boolean {
  let prevented = false;
  const after = (e: Event): void => {
    prevented = e.defaultPrevented;
    e.preventDefault(); // jsdom would try to navigate
  };
  document.addEventListener('click', after);
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }));
  document.removeEventListener('click', after);
  return prevented;
}

/** Every element that holds the mark of a jump (the class `flash`), the root itself included. */
const marked = (root: Element): Element[] => [root, ...Array.from(root.querySelectorAll('*'))].filter((e) => e.classList.contains('flash'));

/**
 * Every way besides `scrollTo` and `scrollIntoView` that a script moves the page: `window.scroll`, `window.scrollBy` and the `scrollTop` and
 * `scrollLeft` setters of an element (the root's and the document element's included). `calls` names each one called; `restore` puts them back.
 */
function scrollSpies(): { readonly calls: string[]; restore(): void } {
  const calls: string[] = [];
  const spies = [
    vi.spyOn(window, 'scroll').mockImplementation((() => void calls.push('window.scroll')) as never),
    vi.spyOn(window, 'scrollBy').mockImplementation((() => void calls.push('window.scrollBy')) as never),
    vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(() => void calls.push('scrollTop')),
    vi.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation(() => void calls.push('scrollLeft')),
  ];
  return { calls, restore: () => spies.forEach((s) => s.mockRestore()) };
}

const key = (target: EventTarget, k: string): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
};

/** A page of the stage's own: tops from the page's start, a scroll position, a viewport, a point lookup. */
interface Stage {
  y: number;
  h: number;
  readonly tops: Map<Element, number>;
  /** An element's left and width, where they are not 0 and 900. */
  readonly boxes: Map<Element, readonly [number, number]>;
  /** An element's height, where it is not 20. */
  readonly heights: Map<Element, number>;
  hit: Element | null;
  readonly points: [number, number][];
  /** scrollIntoView calls: the element and its behavior. */
  readonly intoView: [Element, string][];
  /** window.scrollTo calls: the top and the behavior. */
  readonly scrolled: [number, string][];
}

const DESCRIPTORS = ['scrollY', 'innerHeight'].map((name) => [name, Object.getOwnPropertyDescriptor(window, name)] as const);

let current: Stage | null = null;

function stage(): Stage {
  const s: Stage = { y: 0, h: 800, tops: new Map(), boxes: new Map(), heights: new Map(), hit: null, points: [], intoView: [], scrolled: [] };
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => s.y });
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => s.h });
  (document as unknown as { elementFromPoint: (x: number, y: number) => Element | null }).elementFromPoint = (x, y) => {
    s.points.push([x, y]);
    return s.hit;
  };
  (HTMLElement.prototype as unknown as { scrollIntoView: (o?: ScrollIntoViewOptions) => void }).scrollIntoView = function (this: Element, o) {
    s.intoView.push([this, o?.behavior ?? 'auto']);
    s.y = Math.max(0, s.tops.get(this) ?? 0);
  };
  vi.spyOn(window, 'scrollTo').mockImplementation(((o: ScrollToOptions) => {
    s.scrolled.push([o.top ?? 0, o.behavior ?? 'auto']);
    s.y = Math.max(0, o.top ?? 0);
  }) as never);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = (s.tops.get(this) ?? 0) - s.y;
    const [left, width] = s.boxes.get(this) ?? [0, 900];
    const height = s.heights.get(this) ?? 20;
    return { top, bottom: top + height, left, right: left + width, width, height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
  });
  current = s;
  return s;
}

/** The window's timers, run by hand: each with its delay. */
function timers() {
  const queue: { id: number; fn: () => void; ms: number }[] = [];
  let next = 1;
  vi.spyOn(window, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
    queue.push({ id: next, fn, ms: ms ?? 0 });
    next += 1;
    return next - 1;
  }) as never);
  vi.spyOn(window, 'clearTimeout').mockImplementation(((id: number) => {
    const at = queue.findIndex((t) => t.id === id);
    if (at >= 0) queue.splice(at, 1);
  }) as never);
  return {
    queue,
    /** Run every queued timer of a delay of at most `ms` (and those they queue), in the order queued. */
    run(ms = Number.POSITIVE_INFINITY): void {
      for (let at = queue.findIndex((t) => t.ms <= ms); at >= 0; at = queue.findIndex((t) => t.ms <= ms)) {
        const [t] = queue.splice(at, 1);
        t?.fn();
      }
    },
    /** The delays queued now. */
    delays: (): number[] => queue.map((t) => t.ms),
  };
}

/** A storage that records what is read and written. */
function recording(values: Record<string, string> = {}) {
  const reads: string[] = [];
  const calls: [string, string | null][] = [];
  const snapshot = new Proxy(values, {
    get(t, k) {
      reads.push(String(k));
      return t[String(k)];
    },
  });
  return { storage: { snapshot, set: (k: string, v: string | null) => void calls.push([k, v]) }, reads, calls };
}

beforeEach(() => {
  current = null;
});

afterEach(async () => {
  for (const root of mounted.splice(0)) await destroyEnhancement(root).catch(() => undefined);
  document.body.replaceChildren();
  hooks.before.length = 0;
  hooks.after.length = 0;
  vi.restoreAllMocks();
  for (const [name, d] of DESCRIPTORS) if (d !== undefined) Object.defineProperty(window, name, d);
  delete (document as unknown as { elementFromPoint?: unknown }).elementFromPoint;
  delete (HTMLElement.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  current = null;
});

describe('the entry: goToHash and the option types by name (C47, C52)', () => {
  it('goToHash is a runtime export; ChromeOptions, MermaidOptions, CommitEntry and VocabularyOptions are type exports', () => {
    expect(typeof goToHash).toBe('function');
    const file = path.join(ROOT, 'src', 'enhance', 'index.ts');
    const program = ts.createProgram([file], { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'], noEmit: true, types: [] });
    const checker = program.getTypeChecker();
    const sf = program.getSourceFile(file);
    const mod = sf === undefined ? undefined : checker.getSymbolAtLocation(sf);
    const names = mod === undefined ? [] : checker.getExportsOfModule(mod).map((s) => s.getName());
    expect(names.filter((n) => ['goToHash', 'ChromeOptions', 'MermaidOptions', 'CommitEntry', 'VocabularyOptions'].includes(n)).sort()).toEqual([
      'ChromeOptions',
      'CommitEntry',
      'MermaidOptions',
      'VocabularyOptions',
      'goToHash',
    ]);
    // And they type what the options take (a compile error under npm run typecheck otherwise).
    const chrome: ChromeOptions = { bar: false, rail: true, settings: true };
    const mermaid: MermaidOptions = { load: () => Promise.resolve(null), maxEdges: 10, secure: ['themeCSS'] };
    const commit: CommitEntry = { sha: 'abcdef1', subject: 'A change', date: '2026-10-20', parents: [] };
    const vocabulary: VocabularyOptions = { status: { ok: ['done'] }, plan: { task: ['Task'] } };
    const options: EnhanceOptions = { chrome, mermaid, vocabulary, info: { commits: [commit] } };
    expect(Object.keys(options)).toEqual(['chrome', 'mermaid', 'vocabulary', 'info']);
  });
});

describe('the delegated click (LD7)', () => {
  it('a hash link reveals, brings the target up, flashes and focuses it, and calls onHash with push and the place left', async () => {
    const s = stage();
    const onHash = vi.fn();
    defineRow('R1');
    const root = mount();
    await enhance(root, { onHash, storageKey: 'k', storage: { snapshot: { [docKey('k', 'folds')]: '["2-design"]' } } });
    const para = blockAfter(root, '1-scope');
    s.y = 900;
    s.tops.set(para, 930);
    s.hit = para;
    const r1 = row(root, 'R1');
    s.tops.set(r1, 1200);
    expect(el(root, 'h2', '2-design').classList.contains('folded')).toBe(true);
    expect(click(find(root, 'a[href="#R1"]'))).toBe(true);
    expect(el(root, 'h2', '2-design').classList.contains('folded')).toBe(false); // the row's section unfolded
    expect(r1.classList.contains('flash')).toBe(true);
    expect(document.activeElement).toBe(r1);
    expect(r1.getAttribute('tabindex')).toBe('-1');
    expect(onHash.mock.calls).toEqual([['R1', { push: true, from: JSON.stringify({ line: para.getAttribute('data-line'), offset: 30, y: 900 }) }]]);
    expect(s.scrolled).toEqual([[1200 - HEAD_GAP, 'smooth']]); // a row with no id: below the bar (none here) and a head of HEAD_GAP
  });

  it('a modified click on a hash link, and a sibling document\'s link, go to onLink with newTab; without onLink the browser follows', async () => {
    stage();
    const onLink = vi.fn();
    const onHash = vi.fn();
    const root = mount();
    await enhance(root, { onLink, onHash });
    const toDesign = find(root, 'a[href="#2-design"]');
    expect(click(toDesign, { ctrlKey: true })).toBe(true);
    expect(click(toDesign, { metaKey: true })).toBe(true);
    expect(click(toDesign, { shiftKey: true })).toBe(true);
    expect(click(toDesign, { altKey: true })).toBe(true);
    expect(click(find(root, 'a[href="other.md"]'))).toBe(true);
    expect(onLink.mock.calls).toEqual([
      ['#2-design', { newTab: true }],
      ['#2-design', { newTab: true }],
      ['#2-design', { newTab: true }],
      ['#2-design', { newTab: false }],
      ['other.md', { newTab: false }],
    ]);
    expect(onHash).not.toHaveBeenCalled();
    const plain = mount();
    await enhance(plain, { onHash });
    expect(click(find(plain, 'a[href="#2-design"]'), { ctrlKey: true })).toBe(false);
    expect(click(find(plain, 'a[href="other.md"]'))).toBe(false);
  });

  it('a hash link this root cannot resolve goes to onLink when the host gave it; otherwise the browser follows it', async () => {
    stage();
    const onLink = vi.fn();
    const root = mount();
    await enhance(root, { onLink });
    expect(click(find(root, 'a[href="#nowhere"]'))).toBe(true);
    expect(onLink.mock.calls).toEqual([['#nowhere', { newTab: false }]]);
    const plain = mount();
    await enhance(plain);
    expect(click(find(plain, 'a[href="#nowhere"]'))).toBe(false);
  });

  it('without onHash no place is measured; a target with no id makes no onHash', async () => {
    const s = stage();
    const root = mount();
    await enhance(root);
    s.y = 500;
    s.hit = el(root, 'h2', '3-plan');
    expect(click(find(root, 'a[href="#2-design"]'))).toBe(true);
    expect(s.points).toEqual([]);
    const onHash = vi.fn();
    const other = mount();
    await enhance(other, { onHash });
    ctxOf(other).nav.goTo(find(other, 'li'));
    expect(s.points).toEqual([]);
    expect(onHash).not.toHaveBeenCalled();
  });
});

describe('initialHash and the stored position (LD7, LD8)', () => {
  it('initialHash resolves a heading id: its fold opened, brought to the top at once and pinned, and marked once (the wave 127 mark); no focus, no onHash', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount();
    const details = (): HTMLElement => el(root, 'h3', 'details');
    await enhance(root, { onHash, initialHash: 'details', storageKey: 'k', storage: { snapshot: { [docKey('k', 'folds')]: '["2-design"]' } } });
    expect(el(root, 'h2', '2-design').classList.contains('folded')).toBe(false); // the section it sits in unfolded
    expect(s.intoView).toEqual([[details(), 'auto']]);
    expect(details().classList.contains('flash')).toBe(true); // the mark at the opening hash
    expect(document.activeElement).not.toBe(details());
    expect(onHash).not.toHaveBeenCalled();
    ctxOf(root).position.keep(() => undefined); // a relayout holds the pin
    expect(s.intoView).toEqual([
      [details(), 'auto'],
      [details(), 'auto'],
    ]);
  });

  it('initialHash resolves an index ID: a row or a paragraph with no id goes to the stylesheet\'s margin, by the window', async () => {
    const s = stage();
    defineRow('R2');
    hooks.before.push({
      name: 'rule',
      build: (ctx: FeatureContext) => {
        const p = blockAfter(ctx.root, '3-plan');
        ctx.index.define({ id: 'P-ONE', kind: 'rule', title: 'One', status: null, group: 'Plan', target: p, row: null, heads: [] });
      },
    } satisfies Feature);
    // The stylesheet's values: a heading's [id] margin is --bar-h + 14px, resolved; --thead-h on one table only.
    let thead = '';
    vi.spyOn(window, 'getComputedStyle').mockImplementation(((target: Element) => ({
      getPropertyValue: (prop: string) => {
        if (prop === 'scroll-margin-top') return /^H[1-6]$/.test(target.tagName) ? '62px' : '0px';
        if (prop === '--thead-h') return thead;
        if (prop === '--bar-h') return '3rem';
        return '';
      },
    })) as never);
    const root = mount();
    s.tops.set(root, 0);
    const r2 = row(root, 'R2');
    s.tops.set(r2, 5000);
    await enhance(root, { initialHash: 'R2' });
    expect(s.scrolled).toEqual([[5000 - 48 - HEAD_GAP, 'auto']]);
    thead = '31px';
    s.y = 0;
    goToHash(root, 'R2');
    expect(s.scrolled.at(-1)).toEqual([5000 - 48 - 31, 'auto']);
    const p = blockAfter(root, '3-plan');
    s.tops.set(p, 7000);
    s.y = 0;
    goToHash(root, 'P-ONE');
    expect(s.scrolled.at(-1)).toEqual([7000 - 48 - ID_GAP, 'auto']);
  });

  it('with no stylesheet in force (every margin 0), a paragraph lands at the top, and a row below the head\'s room', async () => {
    const s = stage();
    vi.spyOn(window, 'getComputedStyle').mockImplementation((() => ({ getPropertyValue: (prop: string) => (prop === 'scroll-margin-top' ? '0px' : '') })) as never);
    hooks.before.push({
      name: 'rule',
      build: (ctx: FeatureContext) => {
        ctx.index.define({ id: 'P-ONE', kind: 'rule', title: 'One', status: null, group: 'Plan', target: blockAfter(ctx.root, '3-plan'), row: null, heads: [] });
      },
    } satisfies Feature);
    defineRow('R1');
    const root = mount();
    s.tops.set(blockAfter(root, '3-plan'), 7000);
    s.tops.set(row(root, 'R1'), 5000);
    await enhance(root, { initialHash: 'P-ONE' });
    expect(s.scrolled).toEqual([[7000, 'auto']]);
    s.y = 0;
    goToHash(root, 'R1');
    expect(s.scrolled.at(-1)).toEqual([5000 - HEAD_GAP, 'auto']);
  });

  it('the [id] margin is read off the first heading, past an anchor that comes before it', async () => {
    const s = stage();
    vi.spyOn(window, 'getComputedStyle').mockImplementation(((target: Element) => ({
      getPropertyValue: (prop: string) => (prop === 'scroll-margin-top' ? (/^H[1-6]$/.test(target.tagName) ? '62px' : '0px') : ''),
    })) as never);
    const root = mount('<!-- id:top -->\n\n# T\n\n| ID | What |\n|---|---|\n| R1 | One |\n');
    s.tops.set(row(root, 'R1'), 3000);
    defineRow('R1');
    await enhance(root, { initialHash: 'R1' });
    expect(s.scrolled).toEqual([[3000 - 48 - HEAD_GAP, 'auto']]);
  });

  it('with no heading to read the bar from, a margin is --bar-h in px, else no bar', async () => {
    const s = stage();
    let bar = '52px';
    vi.spyOn(window, 'getComputedStyle').mockImplementation((() => ({ getPropertyValue: (prop: string) => (prop === '--bar-h' ? bar : '') })) as never);
    const root = mount('Text.\n\n| ID | What |\n|---|---|\n| R1 | One |\n');
    const r1 = row(root, 'R1');
    s.tops.set(r1, 3000);
    defineRow('R1');
    await enhance(root, { initialHash: 'R1' });
    expect(s.scrolled).toEqual([[3000 - 52 - HEAD_GAP, 'auto']]);
    bar = 'calc(10px + 1em)';
    goToHash(root, 'R1');
    expect(s.scrolled.at(-1)).toEqual([3000 - HEAD_GAP, 'auto']);
  });

  it('a row with no id counts the head at its computed top when that is a length and past the bar (FR2), and at the bar when it is auto', async () => {
    const s = stage();
    let top = '50px';
    let bar = '0px';
    vi.spyOn(window, 'getComputedStyle').mockImplementation(((target: Element) => ({
      getPropertyValue: (prop: string) => (prop === 'top' && target.tagName === 'TH' ? top : prop === '--bar-h' ? bar : ''),
    })) as never);
    const root = mount('Text.\n\n| ID | What |\n|---|---|\n| R1 | One |\n');
    s.tops.set(row(root, 'R1'), 3000);
    defineRow('R1');
    await enhance(root, { initialHash: 'R1' });
    expect(s.scrolled).toEqual([[3000 - 50 - HEAD_GAP, 'auto']]); // the head sticks at 50px on a root with no bar: below it
    top = 'auto';
    goToHash(root, 'R1');
    expect(s.scrolled.at(-1)).toEqual([3000 - HEAD_GAP, 'auto']); // a head that does not stick: the bar's height (0)
    top = '20px';
    goToHash(root, 'R1');
    expect(s.scrolled.at(-1)).toEqual([3000 - 20 - HEAD_GAP, 'auto']);
    // A head whose computed top is BELOW the bar's height (a bar-on root with a table that does not fit, or with the bar slid
    // away, computes `top: 0px`): the bar's height still counts, so the row is not left under the bar (review F1).
    bar = '52px';
    top = '0px';
    goToHash(root, 'R1');
    expect(s.scrolled.at(-1)).toEqual([3000 - 52 - HEAD_GAP, 'auto']);
  });

  it('a revealer that destroys the instance while it lands stops it: no pin, and enhance() rejects', async () => {
    const s = stage();
    hooks.before.push({
      name: 'destroying',
      build: (ctx: FeatureContext) => {
        ctx.onReveal(() => {
          void destroyEnhancement(ctx.root);
        });
      },
    } satisfies Feature);
    const add = vi.spyOn(document, 'addEventListener');
    const root = mount();
    await expect(enhance(root, { initialHash: 'details' })).rejects.toMatchObject({ code: 'aborted' });
    expect(s.intoView).toEqual([]);
    expect(add.mock.calls.filter(([type]) => type === 'wheel')).toEqual([]);
  });

  it('initialHash wins over a stored position; without it the stored position is restored and pinned', async () => {
    const s = stage();
    const pos = JSON.stringify({ line: '30-30', offset: 50, y: 4000 });
    const root = mount();
    await enhance(root, { initialHash: '1-scope', storageKey: 'k', storage: { snapshot: { [posKeyOf('k')]: pos } } });
    expect(s.intoView).toEqual([[el(root, 'h2', '1-scope'), 'auto']]);
    expect(s.scrolled).toEqual([]);
    const again = mount();
    const plan = blockAfter(again, '3-plan');
    expect(plan.getAttribute('data-line')).toBe('30-30');
    s.tops.set(plan, 6000);
    await enhance(again, { storageKey: 'k', storage: { snapshot: { [posKeyOf('k')]: pos } } });
    expect(s.scrolled).toEqual([[6000 - 50, 'auto']]);
    s.tops.set(plan, 6100); // a block above grew
    ctxOf(again).position.keep(() => undefined);
    expect(s.scrolled.at(-1)).toEqual([6100 - 50, 'auto']);
  });

  it('a stored position whose block is gone, or hidden, goes to its scroll position; one naming an id finds it by id', async () => {
    const s = stage();
    const root = mount();
    await enhance(root, { storageKey: 'k', storage: { snapshot: { [posKeyOf('k')]: JSON.stringify({ line: '999-999', offset: 0, y: 1234 }) } } });
    expect(s.scrolled).toEqual([[1234, 'auto']]);
    const folded = mount();
    const plan = blockAfter(folded, '3-plan');
    await enhance(folded, {
      storageKey: 'k',
      storage: { snapshot: { [posKeyOf('k')]: JSON.stringify({ line: plan.getAttribute('data-line'), offset: 10, y: 2222 }), [docKey('k', 'folds')]: '["3-plan"]' } },
    });
    expect(plan.hasAttribute('hidden')).toBe(true);
    expect(s.scrolled.at(-1)).toEqual([2222, 'auto']);
    const byId = mount();
    s.tops.set(el(byId, 'h2', '2-design'), 3000);
    await enhance(byId, { storageKey: 'k', storage: { snapshot: { [posKeyOf('k')]: JSON.stringify({ line: '2-design', offset: 70, y: 1 }) } } });
    expect(s.scrolled.at(-1)).toEqual([3000 - 70, 'auto']);
  });

  it('RF1: __proto__, constructor and an id named like chrome are document ids; an id the document lacks lands nowhere, by initialHash or goToHash', async () => {
    const s = stage();
    const md = '# Names\n\n## \\_\\_proto\\_\\_\n\nOne.\n\n## constructor\n\nTwo.\n\n## jump\n\nThree.\n\n## toc-contents\n\nFour.\n';
    for (const [hash, id] of [['__proto__', '__proto__'], ['constructor', 'constructor'], ['jump', 'jump'], ['toString', null], ['xcard', null]] as const) {
      const root = mount(md);
      await enhance(root, { initialHash: hash });
      expect(s.intoView.at(-1)?.[0].id ?? null, hash).toBe(id);
      s.intoView.length = 0;
      expect(Array.from(root.querySelectorAll('a.h-anchor')).map((a) => a.getAttribute('href'))).toEqual(['#__proto__', '#constructor', '#jump', '#toc-contents']);
      // And through goToHash, from the top: the same answer.
      s.y = 0;
      goToHash(root, hash);
      expect(s.intoView.at(-1)?.[0].id ?? null, `goToHash ${hash}`).toBe(id);
      s.intoView.length = 0;
      await destroyEnhancement(root);
    }
    expect(Object.getPrototypeOf({}) === Object.prototype && !Object.hasOwn(Object.prototype, 'line')).toBe(true);
  });

  it('RF4: a stored position of the wrong shape, oversized, or with selector characters is ignored', async () => {
    const s = stage();
    const good = { line: '5-5', offset: 10, y: 100 };
    const bad: unknown[] = [
      null,
      7,
      'x',
      [good],
      { offset: 10, y: 100 },
      { line: '5-5', y: 100 },
      { line: '5-5', offset: 10 },
      { ...good, line: 5 },
      { ...good, line: ['5-5'] },
      { ...good, line: '' },
      { ...good, line: 'a'.repeat(TOKEN.line + 1) },
      { ...good, line: 'h2#x' },
      { ...good, line: '[id="x"]' },
      { ...good, line: 'a b' },
      { ...good, line: '.flash' },
      { ...good, line: 'a"]' },
      { ...good, offset: Number.NaN },
      { ...good, offset: TOKEN.coord + 1 },
      { ...good, offset: '10' },
      { ...good, y: -1 },
      { ...good, y: TOKEN.coord + 1 },
      { ...good, y: Number.POSITIVE_INFINITY },
      { ...good, y: '100' },
    ];
    for (const v of bad) {
      const root = mount();
      await enhance(root, { storageKey: 'k', storage: { snapshot: { [posKeyOf('k')]: JSON.stringify(v) ?? 'undefined' } } });
      expect(s.scrolled, JSON.stringify(v)).toEqual([]);
      await destroyEnhancement(root);
    }
    for (const v of [good, { ...good, line: null }, { ...good, line: 'R2' }, { ...good, line: 'já-2' }, { ...good, offset: -TOKEN.coord, y: TOKEN.coord }]) {
      expect(checkAnchor(v), JSON.stringify(v)).toEqual(v);
    }
    expect([parseToken(tokenOf(good)), parseToken('{'), parseToken(null), parseToken(` ${JSON.stringify(good)}`.padEnd(TOKEN.from + 1))]).toEqual([good, null, null, null]);
    expect(parseToken(JSON.stringify(good).padEnd(TOKEN.from))).toEqual(good);
  });
});

describe('the position written behind (LD8)', () => {
  it('once scrolling stops for 250 ms the place is written under <namespace>:pos:<posKey>; the same place is not written again', async () => {
    const s = stage();
    const t = timers();
    const { storage, calls, reads } = recording();
    const root = mount();
    await enhance(root, { storage, storageKey: 'k', posKey: 'p', namespace: 'notes' });
    expect(reads).toContain('notes:pos:p');
    const para = blockAfter(root, '1-scope');
    s.y = 300;
    s.tops.set(para, 320);
    s.hit = para;
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('scroll'));
    expect(t.delays().filter((ms) => ms === 250)).toHaveLength(1); // a burst is one wait
    t.run(250);
    const place = JSON.stringify({ line: para.getAttribute('data-line'), offset: 20, y: 300 });
    expect(calls).toEqual([['notes:pos:p', place]]);
    window.dispatchEvent(new Event('scroll'));
    t.run(250);
    expect(calls).toHaveLength(1);
    s.y = 0;
    s.hit = null;
    window.dispatchEvent(new Event('pagehide'));
    expect(calls).toEqual([
      ['notes:pos:p', place],
      ['notes:pos:p', null],
    ]);
  });

  it('a stored place the reader is still at is not written again; with no position key nothing is read or written', async () => {
    const s = stage();
    const t = timers();
    const root = mount();
    const para = blockAfter(root, '1-scope');
    const place = { line: para.getAttribute('data-line'), offset: 20, y: 300 };
    s.tops.set(para, 320);
    const { storage, calls } = recording({ [posKeyOf('k')]: JSON.stringify(place) });
    await enhance(root, { storage, storageKey: 'k' });
    s.hit = para;
    window.dispatchEvent(new Event('pagehide'));
    expect(calls).toEqual([]);
    const none = recording();
    await enhance(mount(), { storage: none.storage });
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('pagehide'));
    t.run();
    expect(none.reads.filter((k) => k.includes(':pos:'))).toEqual([]);
    expect(none.calls).toEqual([]);
  });

  it('two roots in one window: only the root under the reading line keeps a place with no block; the other keeps none', async () => {
    const s = stage();
    const t = timers();
    const { storage, calls } = recording();
    const a = mount();
    const b = mount();
    // Laid out, one under the other: a from 0 to 3000, b from 3000 to 6000 (the page's own tops).
    s.tops.set(a, 0);
    s.heights.set(a, 3000);
    s.tops.set(b, 3000);
    s.heights.set(b, 3000);
    const real = Element.prototype.getClientRects;
    vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
      return this === a || this === b ? ([this.getBoundingClientRect()] as unknown as DOMRectList) : real.call(this);
    });
    await enhance(a, { storage, storageKey: 'a' });
    await enhance(b, { storage, storageKey: 'b' });
    const pa = blockAfter(a, '1-scope');
    s.y = 900;
    s.tops.set(pa, 930);
    s.hit = pa;
    window.dispatchEvent(new Event('scroll'));
    t.run(250);
    expect(calls).toEqual([[posKeyOf('a'), JSON.stringify({ line: pa.getAttribute('data-line'), offset: 30, y: 900 })]]);
    // Nothing hit in a: still a's place (the reading line is in its box), and none of b's.
    s.hit = null;
    window.dispatchEvent(new Event('scroll'));
    t.run(250);
    expect(calls.slice(1)).toEqual([[posKeyOf('a'), JSON.stringify({ line: null, offset: 0, y: 900 })]]);
    // The reader goes down into b: b's place; a, above the reading line now, deletes its own.
    const pb = blockAfter(b, '1-scope');
    s.y = 4000;
    s.tops.set(pb, 4030);
    s.hit = pb;
    window.dispatchEvent(new Event('scroll'));
    t.run(250);
    expect(calls.slice(2)).toEqual([
      [posKeyOf('a'), null],
      [posKeyOf('b'), JSON.stringify({ line: pb.getAttribute('data-line'), offset: 30, y: 4000 })],
    ]);
    // And a keep in a, with the reader in b, restores nothing.
    s.hit = null;
    ctxOf(a).position.keep(() => undefined);
    expect(s.scrolled).toEqual([]);
  });

  it('destroy cancels the pending write and the pin', async () => {
    const s = stage();
    const t = timers();
    const { storage, calls } = recording();
    const root = mount();
    await enhance(root, { storage, storageKey: 'k', initialHash: '3-plan' });
    ctxOf(root).position.keep(() => undefined); // as a relayout does
    const plan = el(root, 'h2', '3-plan');
    expect(s.intoView.map(([e]) => e)).toEqual([plan, plan]);
    s.y = 400;
    s.hit = plan;
    window.dispatchEvent(new Event('scroll'));
    await destroyEnhancement(root);
    t.run();
    expect(calls).toEqual([]);
    expect(t.queue).toEqual([]);
    expect(s.intoView).toHaveLength(2);
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const again = mount();
    await enhance(again, { initialHash: '3-plan' });
    /** The pin's listeners: in the capture phase (the keyboard layer's keydown listens in the bubble phase). */
    const pins = (calls: unknown[][]): unknown[] => calls.filter(([type, , o]) => (PIN_RELEASE as readonly string[]).includes(type as string) && (o as { capture?: boolean } | undefined)?.capture === true).map(([type]) => type);
    expect(pins(add.mock.calls)).toEqual([...PIN_RELEASE]);
    await destroyEnhancement(again);
    expect(pins(remove.mock.calls)).toEqual([...PIN_RELEASE]);
  });
});

describe('position.keep', () => {
  it('anchors the block at the reading line and brings it back to the same offset; at the top nothing; a keep inside a keep only runs', async () => {
    const s = stage();
    const root = mount();
    await enhance(root);
    const { position } = ctxOf(root);
    const para = blockAfter(root, '3-plan');
    s.tops.set(para, 1000);
    s.y = 940;
    s.hit = para;
    expect(
      position.keep(() => {
        s.tops.set(para, 1300); // a block above grew by 300
        return position.keep(() => 'inner');
      }),
    ).toBe('inner');
    expect(s.scrolled).toEqual([[1240, 'auto']]);
    expect(s.points[0]).toEqual([240, 12]);
    s.y = 0;
    s.points.length = 0;
    position.keep(() => undefined);
    expect([s.scrolled.length, s.points]).toEqual([1, []]);
  });

  it('an engine that keeps whole pixels and drops the fraction of a scroll (as WebKit does): a run of keeps leaves the block within 1 px of where it was, never a fraction lost per keep (fix round FR1, F1)', async () => {
    const s = stage();
    let whole = true;
    vi.spyOn(window, 'scrollTo').mockImplementation(((o: ScrollToOptions) => {
      s.scrolled.push([o.top ?? 0, o.behavior ?? 'auto']);
      s.y = Math.max(0, whole ? Math.trunc(o.top ?? 0) : (o.top ?? 0));
    }) as never);
    const root = mount();
    await enhance(root);
    const { position } = ctxOf(root);
    const para = blockAfter(root, '3-plan');
    let top = 1150.75;
    s.tops.set(para, top);
    s.y = 1000;
    s.hit = para;
    const offset = (): number => (s.tops.get(para) ?? 0) - s.y;
    for (let i = 0; i < 6; i += 1) {
      position.keep(() => {
        top += 10.75; // a figure above drawn, its height a fraction of a pixel off the whole
        s.tops.set(para, top);
      });
    }
    expect(s.scrolled).toHaveLength(6);
    expect(Math.abs(offset() - 150.75)).toBeLessThan(1);
    expect(offset()).toBe(151.25);
    // On an engine that keeps fractions, the reader scrolls a quarter of a pixel: the next keep keeps the block where the
    // reader put it, not where the keeps before aimed.
    whole = false;
    s.y += 0.25;
    position.keep(() => undefined);
    expect(offset()).toBe(151);
    // A block moved by a pixel or more with the page not scrolled (a change no keep made): the next keep keeps it there.
    top += 30;
    s.tops.set(para, top);
    position.keep(() => undefined);
    expect(offset()).toBe(181);
    // Another block at the reading line, less than a pixel from where the last keep aimed: it keeps its own offset.
    const other = el(root, 'h2', '3-plan');
    s.tops.set(other, s.y + 181.5);
    s.hit = other;
    position.keep(() => undefined);
    expect((s.tops.get(other) ?? 0) - s.y).toBe(181.5);
  });

  it('nothing hit: back to the scroll position; a throwing fn still restores, then throws', async () => {
    const s = stage();
    const root = mount();
    await enhance(root);
    const { position } = ctxOf(root);
    s.y = 777;
    expect(() =>
      position.keep(() => {
        s.y = 10;
        throw new Error('changed');
      }),
    ).toThrow('changed');
    expect(s.scrolled).toEqual([[777, 'auto']]);
    expect(s.points).toHaveLength(10); // every 24 px down to 240
  });

  it('the reading line is below the bar: a hit is looked for from its bottom', async () => {
    const s = stage();
    const root = mount();
    await enhance(root);
    const bar = find(root, 'nav.topbar');
    s.tops.set(bar, 1000);
    s.y = 990; // the bar's bottom is 30 px down the viewport
    placeOf(ctxOf(root).nav).anchor();
    expect(s.points[0]).toEqual([240, 42]);
    root.classList.add('bar-hidden');
    s.points.length = 0;
    placeOf(ctxOf(root).nav).anchor();
    expect(s.points[0]).toEqual([240, 12]);
  });

  it('the reading line is read a third into the reading column: the first of the document\'s blocks with a box, at most 240 px in', async () => {
    const s = stage();
    const root = mount();
    await enhance(root);
    const title = find(root, 'h1');
    s.boxes.set(root, [0, 1440]);
    s.boxes.set(title, [370, 300]);
    s.y = 500;
    const { anchor } = placeOf(ctxOf(root).nav);
    anchor();
    expect(s.points[0]).toEqual([470, 12]);
    s.boxes.set(title, [370, 900]);
    s.points.length = 0;
    anchor();
    expect(s.points[0]).toEqual([610, 12]);
    s.boxes.set(title, [370, 0]); // the title and the hidden meta line have no box: the next block has
    s.boxes.set(find(root, 'p[data-line]'), [0, 0]);
    s.boxes.set(find(root, 'h2'), [100, 30]);
    s.points.length = 0;
    anchor();
    expect(s.points[0]).toEqual([110, 12]);
    s.boxes.set(find(root, 'h2'), [-500, 600]); // clamped to the viewport, 4 px in
    s.points.length = 0;
    anchor();
    expect(s.points[0]).toEqual([4, 12]);
    s.boxes.set(find(root, 'h2'), [2000, 900]);
    s.points.length = 0;
    anchor();
    expect(s.points[0]).toEqual([window.innerWidth - 4, 12]);
  });

  it('the column is looked for in the document\'s first 16 blocks only; past them the root stands for it', async () => {
    const s = stage();
    const md = ['# T', '', ...Array.from({ length: 20 }, (_, i) => [`Paragraph ${String(i + 1)}.`, '']).flat()].join('\n');
    const root = mount(md);
    await enhance(root);
    const blocks = Array.from(root.querySelectorAll('[data-line]'));
    for (const b of blocks) s.boxes.set(b, [0, 0]);
    s.boxes.set(blocks[16] as Element, [500, 300]); // the 17th
    s.boxes.set(root, [30, 600]);
    s.y = 100;
    placeOf(ctxOf(root).nav).anchor();
    expect(s.points[0]).toEqual([230, 12]);
    s.boxes.set(blocks[15] as Element, [500, 300]); // the 16th
    s.points.length = 0;
    placeOf(ctxOf(root).nav).anchor();
    expect(s.points[0]).toEqual([600, 12]);
  });

  it('for SMOOTH_MS after a smooth jump began, keep restores no place (it would stop the jump); a pin ends that wait', async () => {
    const s = stage();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const root = mount();
    await enhance(root);
    const { nav, position } = ctxOf(root);
    const design = el(root, 'h2', '2-design');
    s.tops.set(design, 300);
    s.y = 100;
    s.hit = design;
    nav.goTo(design, { focus: false });
    expect(s.intoView.at(-1)).toEqual([design, 'smooth']);
    s.points.length = 0;
    now.mockReturnValue(1_000_000 + SMOOTH_MS - 1);
    position.keep(() => undefined);
    expect([s.points, s.scrolled]).toEqual([[], []]);
    now.mockReturnValue(1_000_000 + SMOOTH_MS);
    position.keep(() => undefined);
    expect(s.points.length).toBeGreaterThan(0);
    nav.goTo(design, { focus: false });
    goToHash(root, '3-plan');
    now.mockReturnValue(1_000_000 + SMOOTH_MS + 1);
    position.keep(() => undefined);
    expect(s.intoView.at(-1)?.[0]).toBe(el(root, 'h2', '3-plan')); // the pin held
    // a jump made at once ends the wait: once its pin is released, keep anchors again
    now.mockReturnValue(2_000_000);
    nav.goTo(design, { focus: false });
    now.mockReturnValue(2_000_100);
    goToHash(root, '3-plan');
    document.dispatchEvent(new Event('wheel'));
    s.y = 50;
    s.points.length = 0;
    position.keep(() => undefined);
    expect(s.points.length).toBeGreaterThan(0);
    // and so does going to the top
    now.mockReturnValue(3_000_000);
    nav.goTo(design, { focus: false });
    goToHash(root, null);
    s.y = 50;
    s.points.length = 0;
    position.keep(() => undefined);
    expect(s.points.length).toBeGreaterThan(0);
  });

  it('a footnote reference\'s id holds a colon: the paragraph around it is the anchor', async () => {
    const s = stage();
    const root = mount('# T\n\nA[^1] and again[^1].\n\n[^1]: Note.\n');
    await enhance(root);
    const refs = Array.from(root.querySelectorAll('sup a'));
    const para = refs[1]?.closest('p') as HTMLElement;
    expect(refs.map((a) => a.id)).toEqual(['fnref1', 'fnref1:1']);
    s.tops.set(para, 300);
    s.y = 280;
    s.hit = refs[1] as Element;
    expect(placeOf(ctxOf(root).nav).anchor()).toEqual({ line: para.getAttribute('data-line'), offset: 20, y: 280 });
    s.hit = refs[0] as Element;
    s.tops.set(refs[0] as Element, 310);
    expect(placeOf(ctxOf(root).nav).anchor()).toEqual({ line: 'fnref1', offset: 30, y: 280 });
  });

  it('a block that left the root since is no place to restore: back to the scroll position', async () => {
    const s = stage();
    const root = mount();
    await enhance(root);
    const para = blockAfter(root, '3-plan');
    s.tops.set(para, 2000);
    const { restore } = placeOf(ctxOf(root).nav);
    restore({ line: para.getAttribute('data-line'), offset: 30, y: 1500 });
    expect(s.scrolled.at(-1)).toEqual([1970, 'auto']);
    para.remove();
    restore({ line: para.getAttribute('data-line'), offset: 30, y: 1500 });
    expect(s.scrolled.at(-1)).toEqual([1500, 'auto']);
  });

  it('a chrome element and an element the document did not have are no anchors; the block holding them is', async () => {
    const s = stage();
    const root = mount();
    await enhance(root);
    const para = blockAfter(root, '3-plan');
    const inner = document.createElement('span');
    inner.setAttribute('data-line', '1-1');
    inner.id = 'late';
    const mark = document.createElement('span');
    mark.setAttribute(CHROME_ATTR, '');
    mark.id = 'docreader.9.x';
    mark.append(inner);
    para.append(mark);
    s.tops.set(para, 500);
    s.y = 450;
    s.hit = inner;
    expect(placeOf(ctxOf(root).nav).anchor()).toEqual({ line: para.getAttribute('data-line'), offset: 50, y: 450 });
    s.hit = find(root, 'nav.topbar');
    expect(placeOf(ctxOf(root).nav).anchor()).toEqual({ line: null, offset: 0, y: 450 });
  });
});

describe('the pin', () => {
  it('holds after every relayout and every keep until the reader acts: a wheel, a touch, a key or a pointer press', async () => {
    const s = stage();
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
      const root = mount();
      await enhance(root, { initialHash: '3-plan' });
      const { position } = ctxOf(root);
      position.keep(() => undefined);
      expect(s.intoView, type).toHaveLength(2);
      document.body.dispatchEvent(new Event(type, { bubbles: true }));
      position.keep(() => undefined);
      expect(s.intoView, type).toHaveLength(2);
      s.intoView.length = 0;
      await destroyEnhancement(root);
    }
  });

  it('a reader act inside another root ends it too; another pin replaces it; it ends after PIN_MS', async () => {
    const s = stage();
    const t = timers();
    const root = mount();
    await enhance(root, { initialHash: '3-plan' });
    const other = mount();
    await enhance(other);
    ctxOf(root).position.keep(() => undefined); // as a relayout does: the pin holds
    expect(s.intoView.map(([e]) => e.id)).toEqual(['3-plan', '3-plan']);
    find(other, 'p').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    ctxOf(root).position.keep(() => undefined);
    expect(s.intoView).toHaveLength(2);
    goToHash(root, '2-design');
    expect(s.intoView.at(-1)?.[0]).toBe(el(root, 'h2', '2-design'));
    ctxOf(root).position.keep(() => undefined);
    expect(s.intoView.map(([e]) => e.id)).toEqual(['3-plan', '3-plan', '2-design', '2-design']);
    expect(t.delays()).toContain(PIN_MS);
    t.run(PIN_MS - 1);
    ctxOf(root).position.keep(() => undefined);
    expect(s.intoView).toHaveLength(5);
    t.run(PIN_MS);
    ctxOf(root).position.keep(() => undefined);
    expect(s.intoView).toHaveLength(5);
  });

  it('a smooth goTo releases a pin; one made at once (reduced motion, or more than two screens away) pins', async () => {
    const s = stage();
    const root = mount();
    await enhance(root, { initialHash: '3-plan' });
    const { nav, position } = ctxOf(root);
    const design = el(root, 'h2', '2-design');
    s.tops.set(design, 100);
    nav.goTo(design, { focus: false });
    expect(s.intoView.at(-1)).toEqual([design, 'smooth']);
    position.keep(() => undefined);
    expect(s.intoView).toHaveLength(2);
    s.y = 0;
    s.tops.set(design, 2 * s.h + 1);
    nav.goTo(design, { focus: false });
    expect(s.intoView.at(-1)).toEqual([design, 'auto']);
    position.keep(() => undefined);
    expect(s.intoView).toHaveLength(4);
    (window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({ matches: q.includes('reduce') });
    try {
      s.y = 0;
      s.tops.set(design, 100);
      nav.goTo(design, { focus: false });
      expect(s.intoView.at(-1)).toEqual([design, 'auto']);
      position.keep(() => undefined);
      expect(s.intoView).toHaveLength(6);
    } finally {
      delete (window as unknown as { matchMedia?: unknown }).matchMedia;
    }
  });

  it('a pinned target that left the root is not scrolled to; a pin after destroy listens for nothing', async () => {
    const s = stage();
    defineRow('R2');
    const root = mount();
    const r2 = row(root, 'R2');
    s.tops.set(r2, 4000);
    await enhance(root, { initialHash: 'R2' });
    expect(s.scrolled).toHaveLength(1);
    r2.remove();
    ctxOf(root).position.keep(() => undefined);
    expect(s.scrolled).toHaveLength(1);
    const place = placeOf(ctxOf(root).nav);
    await destroyEnhancement(root);
    const add = vi.spyOn(document, 'addEventListener');
    place.pin(() => undefined);
    expect(add).not.toHaveBeenCalled();
  });

  it('a destroy asked for inside a keep while a pin holds: the pin is not applied after it, nor is a place restored', async () => {
    const s = stage();
    const root = mount();
    await enhance(root, { initialHash: '3-plan' });
    expect(s.intoView).toHaveLength(1);
    const ctx = ctxOf(root);
    ctx.operate(() =>
      ctx.position.keep(() => {
        void destroyEnhancement(root); // the teardown waits for the operation to unwind
      }),
    );
    expect(s.intoView).toHaveLength(1);
    // And with no pin: the place anchored before is not restored after.
    const again = mount();
    await enhance(again);
    const para = blockAfter(again, '3-plan');
    s.tops.set(para, 1000);
    s.y = 940;
    s.hit = para;
    const actx = ctxOf(again);
    actx.operate(() =>
      actx.position.keep(() => {
        s.tops.set(para, 1300);
        void destroyEnhancement(again);
      }),
    );
    expect(s.scrolled).toEqual([]);
  });

  it('a relayout listener that destroys the instance while the landing pin holds: nothing scrolls after it', async () => {
    const s = stage();
    hooks.after.push({
      name: 'killer',
      build: (ctx: FeatureContext) => {
        ctx.onRelayout(() => {
          void destroyEnhancement(ctx.root);
        });
      },
    } satisfies Feature);
    const root = mount();
    await enhance(root, { initialHash: '3-plan' });
    expect(s.intoView).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 100)); // the first relayout's frame
    expect(contextOf(root)).toBeUndefined();
    expect(s.intoView).toHaveLength(1);
  });

  it('the release listeners are on the document only while a pin holds: an instance with no pin adds none', async () => {
    stage();
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const root = mount();
    await enhance(root);
    /** The pin's listeners: in the capture phase (the keyboard layer's keydown listens in the bubble phase). */
    const pins = (calls: unknown[][]): unknown[] => calls.filter(([type, , o]) => (PIN_RELEASE as readonly string[]).includes(type as string) && (o as { capture?: boolean } | undefined)?.capture === true).map(([type]) => type);
    expect(pins(add.mock.calls)).toEqual([]);
    goToHash(root, '3-plan');
    expect(pins(add.mock.calls)).toEqual([...PIN_RELEASE]);
    document.body.dispatchEvent(new Event('wheel', { bubbles: true }));
    expect(pins(remove.mock.calls)).toEqual([...PIN_RELEASE]);
  });

  it('a new pin cancels the old one\'s timer: it holds its own PIN_MS', async () => {
    const s = stage();
    const t = timers();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const root = mount();
    await enhance(root, { initialHash: '1-scope' });
    expect(t.delays().filter((ms) => ms === PIN_MS)).toHaveLength(1);
    now.mockReturnValue(1_005_000);
    goToHash(root, '3-plan');
    expect(t.delays().filter((ms) => ms === PIN_MS)).toHaveLength(1);
    t.run(FLASH_MS);
    s.y = 500;
    ctxOf(root).position.keep(() => undefined);
    expect(s.intoView.at(-1)?.[0]).toBe(el(root, 'h2', '3-plan'));
    expect(s.points).toEqual([]); // with a pin, keep reads no place, wherever the page is
  });

  it('placeOf takes only the navigation of an instance; createPosition answers its position seam', async () => {
    expect(() => placeOf({ byId: () => null, idOf: () => null, goTo: () => undefined, goToHash: () => undefined })).toThrow(/navigation of an instance/);
    stage();
    const root = mount();
    await enhance(root);
    const ctx = ctxOf(root);
    expect(createPosition({ nav: ctx.nav, position: ctx.position })).toBe(ctx.position);
  });

  it('a pin whose scroll throws ends there, and the throw goes no further', async () => {
    stage();
    const root = mount();
    await enhance(root, { initialHash: '3-plan' });
    let calls = 0;
    (HTMLElement.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = () => {
      calls += 1;
      throw new Error('cannot scroll');
    };
    expect(() => {
      ctxOf(root).position.keep(() => undefined);
    }).not.toThrow();
    ctxOf(root).position.keep(() => undefined);
    expect(calls).toBe(1);
  });

  it('the pin observer holds its position while the root-width observer lives through destroy', async () => {
    const s = stage();
    const original = Object.getOwnPropertyDescriptor(window, 'ResizeObserver');
    const observers: { instance: object; callback: (entries: unknown[]) => void; targets: Element[]; disconnects: number }[] = [];
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      private readonly record: (typeof observers)[number];

      constructor(callback: (entries: unknown[]) => void) {
        this.record = { instance: this, callback, targets: [], disconnects: 0 };
        observers.push(this.record);
      }
      observe(target: Element): void {
        this.record.targets.push(target);
      }
      unobserve(): void {}
      disconnect(): void {
        this.record.disconnects += 1;
      }
    };
    try {
      const root = mount();
      const plan = el(root, 'h2', '3-plan');
      const title = el(root, 'h1', 'navigation-sample');
      s.tops.set(title, 900);
      s.tops.set(plan, 3000);
      await enhance(root, { initialHash: '3-plan' });
      expect(observers).toHaveLength(2);
      expect(observers[0]?.instance).not.toBe(observers[1]?.instance);
      for (const observer of observers) {
        expect(observer.callback).toEqual(expect.any(Function));
        expect(observer.targets).toEqual([root]);
      }
      const pin = observers.find((observer) => {
        const beforeHold = s.intoView.length;
        observer.callback([]);
        return s.intoView.length === beforeHold + 1;
      });
      const rootWidth = observers.find((observer) => observer !== pin);
      expect(pin).toBeDefined();
      expect(rootWidth).toBeDefined();
      expect(s.intoView).toEqual([[plan, 'auto'], [plan, 'auto']]);
      expect(s.intoView).not.toContainEqual([title, 'auto']);
      expect(s.y).toBe(3000);
      document.dispatchEvent(new Event('wheel'));
      expect(pin?.disconnects).toBe(1);
      expect(rootWidth?.disconnects).toBe(0);
      await destroyEnhancement(root);
      expect(rootWidth?.disconnects).toBe(1);
      expect(pin?.disconnects).toBe(1);
    } finally {
      if (original === undefined) delete (window as unknown as { ResizeObserver?: unknown }).ResizeObserver;
      else Object.defineProperty(window, 'ResizeObserver', original);
    }
  });
});

describe('the flash', () => {
  it('goTo flashes its target for FLASH_MS; a second flash starts it again; flash: false does not; destroy removes it', async () => {
    stage();
    const t = timers();
    const root = mount();
    await enhance(root);
    const { nav } = ctxOf(root);
    const design = el(root, 'h2', '2-design');
    nav.goTo(design, { focus: false });
    expect(design.classList.contains('flash')).toBe(true);
    expect(t.delays()).toContain(FLASH_MS);
    nav.goTo(design, { focus: false });
    expect(t.delays().filter((ms) => ms === FLASH_MS)).toHaveLength(1); // the first one's timer went
    t.run(FLASH_MS - 1);
    expect(design.classList.contains('flash')).toBe(true);
    t.run(FLASH_MS);
    expect(design.classList.contains('flash')).toBe(false);
    const plan = el(root, 'h2', '3-plan');
    nav.goTo(plan, { focus: false, flash: false });
    expect(plan.classList.contains('flash')).toBe(false);
    nav.goTo(plan, { focus: false });
    await destroyEnhancement(root);
    expect(plan.classList.contains('flash')).toBe(false);
    expect(plan.hasAttribute('class')).toBe(false);
  });
});

describe('goToHash (LD7)', () => {
  it('a from token: back to its place, pinned; it calls no onHash', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount();
    await enhance(root, { onHash });
    const para = blockAfter(root, '1-scope');
    s.tops.set(para, 600);
    s.y = 560;
    s.hit = para;
    click(find(root, 'a[href="#2-design"]'));
    const from = onHash.mock.calls[0]?.[1]?.from as string;
    expect(parseToken(from)).toEqual({ line: para.getAttribute('data-line'), offset: 40, y: 560 });
    s.tops.set(para, 900);
    s.y = 3000;
    goToHash(root, null, from);
    expect(s.scrolled.at(-1)).toEqual([860, 'auto']);
    ctxOf(root).position.keep(() => undefined);
    expect(s.scrolled).toHaveLength(2);
    expect(onHash).toHaveBeenCalledTimes(1);
  });

  it('an id: revealed, brought up at once and flashed, not focused; null or empty: the top; a bad from is no token', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount();
    await enhance(root, { onHash, storageKey: 'k', storage: { snapshot: { [docKey('k', 'folds')]: '["2-design"]' } } });
    const details = el(root, 'h3', 'details');
    goToHash(root, 'details', '{"line": "x y", "offset": 0, "y": 0}');
    expect(el(root, 'h2', '2-design').classList.contains('folded')).toBe(false);
    expect(s.intoView).toEqual([[details, 'auto']]);
    expect(details.classList.contains('flash')).toBe(true);
    expect(document.activeElement).not.toBe(details);
    s.y = 900;
    goToHash(root, null);
    goToHash(root, '');
    expect(s.scrolled).toEqual([
      [0, 'auto'],
      [0, 'auto'],
    ]);
    goToHash(root, 'nowhere');
    goToHash(root, 7 as never);
    goToHash(root, '3-plan', 7 as never);
    expect([s.intoView.length, s.scrolled.length]).toEqual([2, 2]);
    // A from that is not a string is no token, even one that JSON.parse would read as one (an array holding a token).
    const token = tokenOf({ line: null, offset: 0, y: 10 });
    goToHash(root, '2-design', [token] as never);
    goToHash(root, '2-design', { toString: () => token } as never);
    expect(s.intoView.slice(2).map(([e]) => e.id)).toEqual(['2-design', '2-design']);
    expect(s.scrolled).toHaveLength(2);
    expect(onHash).not.toHaveBeenCalled();
  });

  it('it holds the bar; null ends a pin; a revealer that destroys the instance stops it', async () => {
    const s = stage();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const root = mount();
    await enhance(root, { initialHash: '3-plan' });
    const { position, onReveal } = ctxOf(root);
    goToHash(root, null, tokenOf({ line: null, offset: 0, y: 10 }));
    expect(position.barHeld()).toBe(true);
    now.mockReturnValue(1_000_000 + 5000);
    goToHash(root, '2-design');
    expect(position.barHeld()).toBe(true);
    goToHash(root, null);
    s.intoView.length = 0;
    s.y = 0;
    position.keep(() => undefined);
    expect(s.intoView).toEqual([]);
    const enhanced: boolean[] = [];
    onReveal(() => {
      void destroyEnhancement(root);
      enhanced.push(root.hasAttribute('data-docreader-root')); // inside goToHash's operation, the teardown waits
    });
    now.mockReturnValue(1_000_000 + 60_000); // the bar's hold is long over
    goToHash(root, 'details');
    expect(enhanced).toEqual([true]);
    expect(s.intoView).toEqual([]);
    expect(el(root, 'h3', 'details').classList.contains('flash')).toBe(false);
    expect(position.barHeld()).toBe(false); // nothing after the destroy, the bar's hold included
  });

  describe('a jump that does not hold the bar (wave 127, part 4): how.holdBar false', () => {
    const TOP = tokenOf({ line: null, offset: 0, y: 10 });

    it('the id jump: no hold of the phone bar, while the jump, the flash and the pin are those of the default', async () => {
      const s = stage();
      vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
      const root = mount();
      await enhance(root, {});
      const { position } = ctxOf(root);
      const design = el(root, 'h2', '2-design');
      goToHash(root, '2-design', null, { holdBar: false });
      expect(position.barHeld()).toBe(false);
      expect(s.intoView).toEqual([[design, 'auto']]);
      expect(design.classList.contains('flash')).toBe(true);
      expect(document.activeElement).not.toBe(design);
      // the pin is the default's: a drift is brought back by the next keep
      s.y = 3000;
      position.keep(() => undefined);
      expect(s.intoView.map(([e]) => e.id)).toEqual(['2-design', '2-design']);
      // the default, and a how that says nothing, still hold it
      goToHash(root, '3-plan');
      expect(position.barHeld()).toBe(true);
    });

    it('the from restore: no hold either, and the restore itself is the default\'s', async () => {
      const s = stage();
      const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
      const root = mount();
      await enhance(root, {});
      const { position } = ctxOf(root);
      goToHash(root, null, TOP, { holdBar: false });
      expect(position.barHeld()).toBe(false);
      const quiet = s.scrolled.slice();
      expect(quiet.length).toBeGreaterThan(0);
      now.mockReturnValue(2_000_000);
      s.scrolled.length = 0;
      goToHash(root, null, TOP);
      expect(position.barHeld()).toBe(true);
      expect(s.scrolled).toEqual(quiet);
    });

    it('only holdBar === false skips the hold: true, {}, an absent how and anything that is no how or no boolean keep today\'s hold', async () => {
      stage();
      const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
      const root = mount();
      await enhance(root, {});
      const { position } = ctxOf(root);
      const wrong: unknown[] = [undefined, null, 7, 'x', true, [], {}, { holdBar: true }, { holdBar: undefined }, { holdBar: 'false' }, { holdBar: 0 }, { holdBar: null }, { holdBar: [false] }];
      for (const [i, how] of wrong.entries()) {
        now.mockReturnValue(10_000_000 * (i + 1)); // each call starts with the bar free
        expect(position.barHeld(), `before ${String(i)}`).toBe(false);
        goToHash(root, '2-design', null, how as never);
        expect(position.barHeld(), JSON.stringify(how) ?? 'undefined').toBe(true);
        now.mockReturnValue(10_000_000 * (i + 1) + 5000);
        goToHash(root, null, TOP, how as never);
        expect(position.barHeld(), `from ${JSON.stringify(how) ?? 'undefined'}`).toBe(true);
      }
    });

    it('an id that names nothing, and a root not enhanced, still do nothing', async () => {
      const s = stage();
      vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
      const root = mount();
      await enhance(root, {});
      goToHash(root, 'nowhere', null, { holdBar: false });
      goToHash(mount(), '2-design', null, { holdBar: false });
      expect(s.intoView).toEqual([]);
      expect(ctxOf(root).position.barHeld()).toBe(false);
    });
  });

  it('a root not enhanced, still starting or destroyed: nothing', async () => {
    const s = stage();
    const root = mount();
    goToHash(root, '3-plan');
    goToHash(document.createTextNode('x') as never, '3-plan');
    hooks.after.push({
      name: 'early',
      build: (ctx: FeatureContext) => {
        goToHash(ctx.root, '3-plan');
      },
    } satisfies Feature);
    await enhance(root);
    expect(s.intoView).toEqual([]);
    await destroyEnhancement(root);
    goToHash(root, '3-plan');
    expect(s.intoView).toEqual([]);
  });
});

describe('j and k', () => {
  function sections(root: HTMLElement, s: Stage): Record<string, HTMLElement> {
    const out: Record<string, HTMLElement> = {};
    for (const [id, top] of [['in-short', 100], ['1-scope', 400], ['2-design', 1000], ['3-plan', 2000], ['where-things-stand', 3000]] as const) {
      out[id] = el(root, 'h2', id);
      s.tops.set(out[id], top);
    }
    return out;
  }

  it('j: the next section; k: this section\'s start, or the previous one within 40 px; nothing past either end; no push', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount();
    await enhance(root, { onHash });
    const h = sections(root, s);
    const at = (): HTMLElement => h['1-scope'] as HTMLElement;
    expect(key(at(), 'j').defaultPrevented).toBe(true);
    expect(s.intoView.at(-1)?.[0]).toBe(h['1-scope']); // from In short, read at the reading line
    expect(key(at(), 'j').defaultPrevented).toBe(true);
    expect(s.intoView.at(-1)?.[0]).toBe(h['2-design']);
    expect(s.y).toBe(1000);
    expect(key(at(), 'k').defaultPrevented).toBe(true); // at its start: the previous section
    expect(s.intoView.at(-1)?.[0]).toBe(h['1-scope']);
    s.y = 1041; // 41 px into Design
    expect(key(at(), 'k').defaultPrevented).toBe(true);
    expect(s.intoView.at(-1)?.[0]).toBe(h['2-design']);
    s.y = 1040; // 40 px: still its start
    expect(key(at(), 'k').defaultPrevented).toBe(true);
    expect(s.intoView.at(-1)?.[0]).toBe(h['1-scope']);
    s.y = 0;
    const before = s.intoView.length;
    expect(key(at(), 'k').defaultPrevented).toBe(false); // In short, at its start: nothing before it
    s.y = 3000;
    expect(key(at(), 'j').defaultPrevented).toBe(false); // the last section: nothing after it
    expect(s.intoView).toHaveLength(before);
    expect(onHash.mock.calls.map(([id, e]) => [id, (e as { push: boolean }).push])).toEqual([
      ['1-scope', false],
      ['2-design', false],
      ['1-scope', false],
      ['2-design', false],
      ['1-scope', false],
    ]);
    expect(ctxOf(root).keys.bindings().filter((b) => b.key === 'j' || b.key === 'k')).toEqual([
      { key: 'j', label: 'Next section' },
      { key: 'k', label: 'Previous section' },
    ]);
  });

  it('the current section is the last spy event\'s once one has come; before the first section, j goes to it', async () => {
    const s = stage();
    const root = mount();
    await enhance(root);
    const h = sections(root, s);
    const { events } = ctxOf(root);
    events.emit('spy', { section: h['3-plan'] as HTMLElement, unit: null });
    key(h['1-scope'] as HTMLElement, 'j');
    expect(s.intoView.at(-1)?.[0]).toBe(h['where-things-stand']);
    events.emit('spy', { section: null, unit: null });
    key(h['1-scope'] as HTMLElement, 'j');
    expect(s.intoView.at(-1)?.[0]).toBe(h['in-short']);
    events.emit('spy', { section: null, unit: null });
    expect(key(h['1-scope'] as HTMLElement, 'k').defaultPrevented).toBe(false);
  });

  it('the reading line is 30% down the viewport, but never above 150 px', async () => {
    const s = stage();
    const root = mount();
    await enhance(root);
    const h = sections(root, s);
    s.h = 300; // 30% would be 90 px
    s.y = 280; // Scope is 120 px down
    key(h['1-scope'] as HTMLElement, 'j');
    expect(s.intoView.at(-1)?.[0]).toBe(h['2-design']);
    s.h = 1000; // 300 px
    s.y = 150; // Scope is 250 px down
    key(h['1-scope'] as HTMLElement, 'j');
    expect(s.intoView.at(-1)?.[0]).toBe(h['2-design']);
  });

  it('k measures from the bar\'s bottom: within 40 px below it is still a section\'s start', async () => {
    const s = stage();
    const root = mount();
    await enhance(root);
    const h = sections(root, s);
    const bar = find(root, 'nav.topbar');
    s.y = 1020; // Design is 20 px above the viewport's top
    s.tops.set(bar, s.y + 10); // the bar's bottom is 30 px down
    key(h['1-scope'] as HTMLElement, 'k');
    expect(s.intoView.at(-1)?.[0]).toBe(h['2-design']);
  });

  it('a document with no sections lists neither key', async () => {
    stage();
    const root = mount('Just text.\n');
    await enhance(root);
    expect(ctxOf(root).keys.bindings().filter((b) => b.key === 'j' || b.key === 'k')).toEqual([]);
    expect(key(find(root, 'p'), 'j').defaultPrevented).toBe(false);
  });
});

describe('the section link', () => {
  it('each level-2 and level-3 heading with its own id gets a # link in the anchor slot; In short gets none, and a repeated heading\'s suffixed id gets its own', async () => {
    stage();
    const root = mount();
    await enhance(root);
    const links = Array.from(root.querySelectorAll('a.h-anchor')).map((a) => [
      a.parentElement?.parentElement?.id,
      a.getAttribute('href'),
      a.textContent,
      a.getAttribute('title'),
      a.getAttribute('aria-label'),
      a.hasAttribute(CHROME_ATTR),
      a.parentElement?.className,
      a === a.parentElement?.firstElementChild,
    ]);
    expect(links).toEqual([
      ['1-scope', '#1-scope', '#', 'Link to this section', 'Link to Scope', true, 'h-ctl', true],
      ['2-design', '#2-design', '#', 'Link to this section', 'Link to Design', true, 'h-ctl', true],
      ['details', '#details', '#', 'Link to this section', 'Link to Details', true, 'h-ctl', true],
      ['details-1', '#details-1', '#', 'Link to this section', 'Link to Details', true, 'h-ctl', true],
      ['3-plan', '#3-plan', '#', 'Link to this section', 'Link to Plan', true, 'h-ctl', true],
      ['where-things-stand', '#where-things-stand', '#', 'Link to this section', 'Link to Where things stand', true, 'h-ctl', true],
      ['agreed', '#agreed', '#', 'Link to this section', 'Link to Agreed', true, 'h-ctl', true],
    ]);
    expect(el(root, 'h2', 'in-short').querySelector('a.h-anchor')).toBeNull();
    expect(el(root, 'h2', '2-design').getAttribute('aria-label')).toBe('2. Design');
    await destroyEnhancement(root);
    expect(root.querySelectorAll('a.h-anchor, .h-ctl')).toHaveLength(0);
  });

  it('a control a feature put in a heading before it (a chrome button) is no part of the link\'s name', async () => {
    stage();
    hooks.before.push({
      name: 'button',
      build: (ctx: FeatureContext) => {
        const b = document.createElement('button');
        b.setAttribute(CHROME_ATTR, '');
        b.textContent = 'Outline';
        ctx.journal.insert(b, el(ctx.root, 'h3', 'details'), null);
      },
    } satisfies Feature);
    const root = mount();
    await enhance(root);
    expect(find(el(root, 'h3', 'details'), 'a.h-anchor').getAttribute('aria-label')).toBe('Link to Details');
  });

  it('a heading whose id an earlier anchor holds gets none; a click on the link goes to its heading with push', async () => {
    stage();
    const onHash = vi.fn();
    const root = mount('# T\n\n## One\n\nText.\n\n<!-- id:two -->\n\n## Two\n\nMore.\n\n## Three\n\nEnd.\n');
    await enhance(root, { onHash });
    expect(Array.from(root.querySelectorAll('a.h-anchor')).map((a) => a.getAttribute('href'))).toEqual(['#one', '#three']);
    click(find(root, 'a.h-anchor'));
    expect(onHash.mock.calls).toEqual([['one', { push: true, from: null }]]);
    expect(document.activeElement).toBe(el(root, 'h2', 'one'));
    expect(current?.intoView.at(-1)?.[0]).toBe(el(root, 'h2', 'one'));
  });
});

describe('the goto command (docserver parity T3): what Back sends the frame', () => {
  it("a real jump's from, passed back through goto, lands on the place left and calls no onHash", async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount();
    await enhance(root, { onHash });
    const para = blockAfter(root, '1-scope');
    s.tops.set(para, 600);
    s.y = 560;
    s.hit = para;
    click(find(root, 'a[href="#2-design"]'));
    expect(onHash).toHaveBeenCalledTimes(1);
    const entry = onHash.mock.calls[0]?.[1] as { push: boolean; from: string };
    expect(entry.push).toBe(true);
    s.tops.set(para, 900);
    s.y = 3000;
    expect(runEnhancementCommand(root, 'goto', { id: '2-design', from: entry.from })).toBe(true);
    expect(s.scrolled.at(-1)).toEqual([860, 'auto']);
    expect(onHash).toHaveBeenCalledTimes(1);
  });

  it('a from the reader rejects goes to id alone; no from goes to id; an id that names nothing does nothing', async () => {
    const s = stage();
    const root = mount();
    await enhance(root, {});
    const design = el(root, 'h2', '2-design');
    expect(runEnhancementCommand(root, 'goto', { id: '2-design', from: '{"line": "x y", "offset": 0, "y": 0}' })).toBe(true);
    expect(runEnhancementCommand(root, 'goto', { id: '2-design' })).toBe(true);
    expect(s.intoView.map(([e]) => e)).toEqual([design, design]);
    expect(runEnhancementCommand(root, 'goto', { id: 'nowhere' })).toBe(true);
    expect(s.intoView).toHaveLength(2);
    expect(s.scrolled).toEqual([]);
  });

  it('the goto command takes holdBar (wave 127, part 4): false skips the bar hold, for the id and for a from; true or absent holds; no other value is an argument', async () => {
    const s = stage();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const root = mount();
    await enhance(root, {});
    const { position } = ctxOf(root);
    const TOP = tokenOf({ line: null, offset: 0, y: 10 }) as string;
    expect(runEnhancementCommand(root, 'goto', { id: '2-design', holdBar: false })).toBe(true);
    expect(position.barHeld()).toBe(false);
    expect(s.intoView).toHaveLength(1);
    expect(runEnhancementCommand(root, 'goto', { id: '2-design', from: TOP, holdBar: false })).toBe(true);
    expect(position.barHeld()).toBe(false);
    expect(s.scrolled).toHaveLength(1);
    // a from that is no token falls to the id, still without the hold
    expect(runEnhancementCommand(root, 'goto', { id: '3-plan', from: '{"line": "x y", "offset": 0, "y": 0}', holdBar: false })).toBe(true);
    expect(position.barHeld()).toBe(false);
    for (const [i, args] of [{ id: '2-design', holdBar: true }, { id: '2-design', holdBar: undefined }, { id: '2-design' }, { id: '2-design', from: TOP, holdBar: true }].entries()) {
      now.mockReturnValue(10_000_000 * (i + 1));
      expect(runEnhancementCommand(root, 'goto', args), JSON.stringify(args)).toBe(true);
      expect(position.barHeld(), JSON.stringify(args)).toBe(true);
    }
    // a holdBar that is neither a boolean nor undefined answers false, as a wrong `from` does, and moves nothing
    now.mockReturnValue(900_000_000);
    const moved = [s.intoView.length, s.scrolled.length];
    for (const holdBar of [0, 1, null, 'false', 'true', '', {}, [false]]) {
      expect(runEnhancementCommand(root, 'goto', { id: '2-design', holdBar } as never), String(holdBar)).toBe(false);
    }
    expect(runEnhancementCommand(root, 'goto', { id: '2-design', from: TOP, holdBar: 'false' } as never)).toBe(false);
    expect([s.intoView.length, s.scrolled.length]).toEqual(moved);
    expect(position.barHeld()).toBe(false);
  });

  it('a malformed argument, a missing one and a root that is not enhanced answer false and move nothing', async () => {
    const s = stage();
    const root = mount();
    await enhance(root, {});
    for (const args of [undefined, null, 7, 'x', {}, { id: 7 }, { id: null }, { id: 'x', from: 7 }, { id: '2-design', from: ['t'] }]) {
      expect(runEnhancementCommand(root, 'goto', args as never), JSON.stringify(args)).toBe(false);
    }
    expect(s.intoView).toEqual([]);
    expect(s.scrolled).toEqual([]);
    expect(runEnhancementCommand(mount(), 'goto', { id: '2-design' })).toBe(false);
  });
});

describe('the place of a comment anchor (wave 127, part 2)', () => {
  /** The comment anchor `<!-- id:X -->` of `root` with this id. */
  const anchorOf = (root: Element, id: string): HTMLElement => {
    const found = Array.from(root.querySelectorAll('span.doc-anchor')).find((a) => a.id === id);
    if (found === undefined) throw new Error(`no anchor ${id}`);
    return found as HTMLElement;
  };

  const UNDER = '# T\n\n## One\n\n<!-- id:one-a -->\n\nText of one.\n\n## Two\n\nText of two.\n';

  it('an anchor under a heading: goTo reveals, brings up, flashes and focuses the heading; onHash hears the anchor\'s id', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount(UNDER);
    await enhance(root, { onHash });
    const one = el(root, 'h2', 'one');
    const a = anchorOf(root, 'one-a');
    const { nav } = ctxOf(root);
    expect(nav.byId('one-a')).toBe(a); // the answers of byId and idOf are unchanged
    expect(nav.idOf(a)).toBe('one-a');
    nav.goTo(a);
    expect(s.intoView).toEqual([[one, 'smooth']]);
    expect(one.classList.contains('flash')).toBe(true);
    expect(document.activeElement).toBe(one);
    expect(one.getAttribute('tabindex')).toBe('-1');
    expect(a.classList.contains('flash')).toBe(false);
    expect(a.hasAttribute('tabindex')).toBe(false);
    expect(onHash.mock.calls).toEqual([['one-a', { push: true, from: null }]]);
  });

  it('an in-document link to the anchor lands on and marks the heading, and the host hears the anchor\'s id', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount('# T\n\nGo to [one](#one-a).\n\n## One\n\n<!-- id:one-a -->\n\nText.\n');
    await enhance(root, { onHash });
    const one = el(root, 'h2', 'one');
    expect(click(find(root, 'a[href="#one-a"]'))).toBe(true);
    expect(s.intoView.at(-1)?.[0]).toBe(one);
    expect(one.classList.contains('flash')).toBe(true);
    expect(document.activeElement).toBe(one);
    expect(onHash.mock.calls).toEqual([['one-a', { push: true, from: null }]]);
  });

  it('the place is where the heading stands: `far` is measured on it, and the place left is measured before anything moves', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount(UNDER);
    await enhance(root, { onHash });
    const one = el(root, 'h2', 'one');
    const a = anchorOf(root, 'one-a');
    const para = a.nextElementSibling as HTMLElement;
    s.tops.set(one, 5000); // the heading is more than two screens from the window; the anchor's own top is not
    s.tops.set(a, 1000);
    s.tops.set(para, 1030);
    s.y = 900;
    s.hit = para;
    ctxOf(root).nav.goTo(a);
    expect(s.intoView).toEqual([[one, 'auto']]); // far: made at once
    // the reader's place left, taken before the jump moved the window (the stage's scrollIntoView moved it to 5000)
    expect(onHash.mock.calls).toEqual([['one-a', { push: true, from: JSON.stringify({ line: para.getAttribute('data-line'), offset: 130, y: 900 }) }]]);
  });

  it('a run of anchors under one heading: each one\'s place is that heading', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount('# T\n\n## One\n\n<!-- id:a1 -->\n\n<!-- id:a2 -->\n\nText.\n');
    await enhance(root, { onHash });
    const one = el(root, 'h2', 'one');
    const { nav } = ctxOf(root);
    nav.goTo(anchorOf(root, 'a2'));
    expect(s.intoView).toEqual([[one, 'smooth']]);
    expect(document.activeElement).toBe(one);
    nav.goTo(anchorOf(root, 'a1'));
    expect(s.intoView.at(-1)?.[0]).toBe(one);
    expect(onHash.mock.calls.map((c) => c[0])).toEqual(['a2', 'a1']);
  });

  it('chrome between the heading and its anchor (the live document) does not change the place', async () => {
    const s = stage();
    const root = mount(UNDER);
    await enhance(root);
    const one = el(root, 'h2', 'one');
    const a = anchorOf(root, 'one-a');
    const note = document.createElement('button');
    note.setAttribute(CHROME_ATTR, '');
    one.after(note); // a fold note, a control: between the heading and the anchor, after the ids were read
    expect(one.nextElementSibling).toBe(note);
    expect(note.nextElementSibling).toBe(a);
    ctxOf(root).nav.goTo(a);
    expect(s.intoView).toEqual([[one, 'smooth']]);
    expect(document.activeElement).toBe(one);
    expect(one.classList.contains('flash')).toBe(true);
  });

  it('a lone top-level anchor: the block that follows it', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount('# T\n\nIntro text.\n\n<!-- id:lone -->\n\nSecond text.\n\nThird text.\n');
    await enhance(root, { onHash });
    const a = anchorOf(root, 'lone');
    const second = a.nextElementSibling as HTMLElement;
    expect(second.textContent).toBe('Second text.');
    ctxOf(root).nav.goTo(a);
    expect(second.classList.contains('flash')).toBe(true);
    expect(a.classList.contains('flash')).toBe(false);
    expect(document.activeElement).toBe(second);
    expect(second.getAttribute('tabindex')).toBe('-1');
    expect(s.scrolled).toHaveLength(1); // a block with no id: the window, by the margin an id would give it
    expect(s.intoView).toEqual([]);
    expect(onHash.mock.calls.map((c) => c[0])).toEqual(['lone']);
  });

  it('a link to an anchor inside a folded section unfolds it, as before; the heading is the place; a jump to the heading itself leaves its own section folded', async () => {
    stage();
    const root = mount('# T\n\n**Spec** · 2026-10-20 · Status: Draft\n\n## One\n\n<!-- id:one-a -->\n\nText.\n\n## Two\n\nMore.\n\n## Three\n\nEnd.\n');
    await enhance(root, { storageKey: 'k', storage: { snapshot: { [docKey('k', 'folds')]: '["one"]' } } });
    const one = el(root, 'h2', 'one');
    const ctx = ctxOf(root);
    expect(one.classList.contains('folded')).toBe(true);
    expect(one.nextElementSibling?.hasAttribute(CHROME_ATTR)).toBe(true); // the fold note, between the heading and its anchor
    ctx.nav.goTo(one); // the control: the heading itself is shown, its section stays as it was
    expect(one.classList.contains('folded')).toBe(true);
    ctx.nav.goTo(anchorOf(root, 'one-a'));
    expect(one.classList.contains('folded')).toBe(false); // the anchor is inside the section: revealing it opens the section
    expect(document.activeElement).toBe(one); // and the heading is the place
    expect(one.classList.contains('flash')).toBe(true);
    ctx.folds.setFold(one, true);
    expect(one.classList.contains('folded')).toBe(true);
    goToHash(root, 'one-a');
    expect(one.classList.contains('folded')).toBe(false);
  });

  it('what is revealed: the named element first, then its place (goTo, goToHash and the landing); an element that is its own place once', async () => {
    stage();
    const revealed: (string | null)[] = [];
    hooks.before.push({
      name: 'record',
      build: (ctx: FeatureContext) => {
        ctx.onReveal((e) => void revealed.push(e.id === '' ? e.localName : e.id));
      },
    } satisfies Feature);
    const root = mount(UNDER);
    await enhance(root, { initialHash: 'one-a' });
    expect(revealed).toEqual(['one-a', 'one']); // the landing
    revealed.length = 0;
    const { nav } = ctxOf(root);
    nav.goTo(anchorOf(root, 'one-a'));
    expect(revealed).toEqual(['one-a', 'one']);
    revealed.length = 0;
    goToHash(root, 'one-a');
    expect(revealed).toEqual(['one-a', 'one']);
    revealed.length = 0;
    nav.goTo(el(root, 'h2', 'two')); // a heading is its own place: revealed once
    expect(revealed).toEqual(['two']);
  });

  it('a revealer that destroys the instance while the place is revealed (after the named element) stops goTo, goToHash and the landing', async () => {
    const s = stage();
    const onHash = vi.fn();
    let armed = false;
    hooks.before.push({
      name: 'destroying',
      build: (ctx: FeatureContext) => {
        ctx.onReveal((e) => {
          if (armed && /^h[1-6]$/.test(e.localName)) void destroyEnhancement(ctx.root);
        });
      },
    } satisfies Feature);
    const root = mount(UNDER);
    await enhance(root, { onHash });
    const one = el(root, 'h2', 'one');
    const { nav } = ctxOf(root);
    armed = true;
    nav.goTo(anchorOf(root, 'one-a'));
    await Promise.resolve();
    expect(onHash).not.toHaveBeenCalled(); // stopped before the host was told
    expect(s.intoView).toEqual([]);
    expect(one.classList.contains('flash')).toBe(false);
    expect(document.activeElement).not.toBe(one); // the focus was not taken after the destroy
    const again = mount(UNDER);
    armed = false;
    await enhance(again, { onHash });
    armed = true;
    goToHash(again, 'one-a');
    await Promise.resolve();
    expect(s.intoView).toEqual([]); // nothing was brought up
    expect(el(again, 'h2', 'one').classList.contains('flash')).toBe(false); // and nothing was marked
    const add = vi.spyOn(document, 'addEventListener');
    const third = mount(UNDER);
    await expect(enhance(third, { initialHash: 'one-a' })).rejects.toMatchObject({ code: 'aborted' });
    expect(s.intoView).toEqual([]);
    expect(add.mock.calls.filter(([type]) => type === 'wheel')).toEqual([]); // no pin
  });

  it('a place that has left the root since is not used: the anchor itself is the target', async () => {
    const s = stage();
    const root = mount(UNDER);
    await enhance(root);
    const one = el(root, 'h2', 'one');
    const a = anchorOf(root, 'one-a');
    one.remove();
    ctxOf(root).nav.goTo(a);
    expect(s.intoView).toEqual([[a, 'smooth']]);
    expect(document.activeElement).toBe(a);
    expect(a.classList.contains('flash')).toBe(true);
  });

  it('only a comment anchor has a place of its own: a span with an id, or a div of the same class, is itself', async () => {
    const s = stage();
    const parsed = new DOMParser().parseFromString(
      `<!doctype html><body>${render('# T\n\n## One\n\nText.\n').html}<h2 id="two">Two</h2><span id="plain-span"></span><h2 id="three">Three</h2><div class="doc-anchor" id="plain-div"></div><p>After.</p></body>`,
      'text/html',
    );
    const root = document.createElement('main');
    root.append(...Array.from(parsed.body.childNodes).map((n) => document.importNode(n, true)));
    document.body.append(root);
    mounted.push(root);
    await enhance(root);
    const { nav } = ctxOf(root);
    const span = find(root, '#plain-span');
    const div = find(root, '#plain-div');
    nav.goTo(span);
    expect(s.intoView.at(-1)?.[0]).toBe(span);
    expect(document.activeElement).toBe(span);
    nav.goTo(div);
    expect(s.intoView.at(-1)?.[0]).toBe(div);
    expect(document.activeElement).toBe(div);
  });

  it('a lone anchor skips a run of anchors to the block that follows them', async () => {
    stage();
    const root = mount('# T\n\nIntro text.\n\n<!-- id:l1 -->\n\n<!-- id:l2 -->\n\nSecond text.\n');
    await enhance(root);
    const second = blockAfterAnchors(anchorOf(root, 'l1'));
    ctxOf(root).nav.goTo(anchorOf(root, 'l1'));
    expect(document.activeElement).toBe(second);
    expect(second.textContent).toBe('Second text.');
  });

  it('a lone anchor in a list item: the item', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount('# T\n\n- <!-- id:in-li -->\n  item text\n');
    await enhance(root, { onHash });
    const a = anchorOf(root, 'in-li');
    const li = a.parentElement as HTMLElement;
    expect(li.localName).toBe('li');
    ctxOf(root).nav.goTo(a);
    expect(li.classList.contains('flash')).toBe(true);
    expect(document.activeElement).toBe(li);
    expect(s.scrolled).toHaveLength(1);
    expect(onHash.mock.calls.map((c) => c[0])).toEqual(['in-li']);
  });

  it('a lone anchor in a blockquote: the blockquote', async () => {
    const s = stage();
    const root = mount('# T\n\n> <!-- id:in-q -->\n> quoted text\n');
    await enhance(root);
    const a = anchorOf(root, 'in-q');
    const quote = a.parentElement as HTMLElement;
    expect(quote.localName).toBe('blockquote');
    ctxOf(root).nav.goTo(a);
    expect(quote.classList.contains('flash')).toBe(true);
    expect(document.activeElement).toBe(quote);
    expect(s.scrolled).toHaveLength(1);
  });

  it('a lone anchor last in the root: the block before it is its place (wave 129; it was the empty anchor itself); the host hears the anchor\'s id', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount('# T\n\nLast text.\n\n<!-- id:last -->\n');
    await enhance(root, { onHash });
    const a = anchorOf(root, 'last');
    const p = a.previousElementSibling as HTMLElement;
    s.tops.set(p, 600);
    ctxOf(root).nav.goTo(a);
    expect(s.scrolled).toEqual([[600 - ID_GAP, 'smooth']]); // the paragraph has no id: the window is scrolled to it, smoothly, below the bar's gap (not to the anchor)
    expect(s.intoView).toEqual([]);
    expect(p.classList.contains('flash')).toBe(true);
    expect(a.classList.contains('flash')).toBe(false);
    expect(document.activeElement).toBe(p);
    expect(onHash.mock.calls.map((c) => c[0])).toEqual(['last']);
  });

  // Wave 129, F9: the first summary of a details takes focus of its own, so a jump to it adds no tabindex (it would put the summary in the tab order and out of the browser's own).
  it('a jump whose place is a summary: focused as it is, with no tabindex written on it (an anchor before it, and the summary itself)', async () => {
    for (const via of ['anchor', 'summary']) {
      stage();
      const root = mount('# T\n\n<details open>\n<summary>S</summary>\n\nBody.\n\n</details>\n\n<!-- id:sa -->\n');
      const summary = find(root, 'details > summary');
      const a = anchorOf(root, 'sa');
      summary.before(a); // the anchor is the details' first child: the block after it is the summary
      await enhance(root);
      expect(placeOf(ctxOf(root).nav).spot(a)).toBe(summary);
      ctxOf(root).nav.goTo(via === 'anchor' ? a : summary);
      expect(document.activeElement, via).toBe(summary);
      expect(summary.hasAttribute('tabindex'), via).toBe(false);
      await destroyEnhancement(root);
    }
  });

  // F9 (review): only the first `summary` child of a details is focused by the browser; any other summary takes the library's tabindex like any block.
  it('a jump to a summary that is not the first of its details, or not a child of one, gets tabindex -1 and the focus; the first one gets neither a tabindex', async () => {
    stage();
    const root = mount('# T\n\nText.\n');
    const make = (tag: string, text: string, into: Element): HTMLElement => {
      const e = document.createElement(tag);
      e.textContent = text;
      into.append(e);
      return e;
    };
    const details = document.createElement('details');
    details.setAttribute('open', '');
    root.append(details);
    const first = make('summary', 'first', details);
    const second = make('summary', 'second', details); // a second summary child: no browser focuses it of itself
    const wrap = make('div', '', details);
    const nested = make('summary', 'nested', wrap); // a summary inside a div: not a summary of the details
    await enhance(root);
    const { nav } = ctxOf(root);
    for (const [name, summary, tabindex] of [['first', first, null], ['second', second, '-1'], ['nested', nested, '-1']] as const) {
      nav.goTo(summary);
      expect(document.activeElement, name).toBe(summary);
      expect(summary.getAttribute('tabindex'), name).toBe(tabindex);
    }
  });

  it('goToHash with the anchor\'s id: the heading is revealed, brought up at once and flashed, not focused; no onHash', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount(UNDER);
    await enhance(root, { onHash });
    const one = el(root, 'h2', 'one');
    goToHash(root, 'one-a');
    expect(s.intoView).toEqual([[one, 'auto']]);
    expect(one.classList.contains('flash')).toBe(true);
    expect(document.activeElement).not.toBe(one);
    expect(anchorOf(root, 'one-a').classList.contains('flash')).toBe(false);
    expect(onHash).not.toHaveBeenCalled();
  });

  it('initialHash at an anchor: the heading is brought to the top at once and pinned, and marked once (the wave 127 mark); no focus, no onHash', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount('# T\n\n## One\n\nText.\n\n## Two\n\n<!-- id:two-a -->\n\nMore.\n');
    await enhance(root, { onHash, initialHash: 'two-a' });
    const two = el(root, 'h2', 'two');
    expect(s.intoView).toEqual([[two, 'auto']]);
    expect(two.classList.contains('flash')).toBe(true);
    expect(document.activeElement).not.toBe(two);
    expect(onHash).not.toHaveBeenCalled();
    ctxOf(root).position.keep(() => undefined); // a relayout holds the pin on the heading
    expect(s.intoView).toEqual([
      [two, 'auto'],
      [two, 'auto'],
    ]);
  });

  it('initialHash at an anchor inside a folded section: the section is unfolded, and the heading is the place that is brought up', async () => {
    const s = stage();
    const root = mount('# T\n\n**Spec** · 2026-10-20 · Status: Draft\n\n## One\n\n<!-- id:one-a -->\n\nText.\n\n## Two\n\nMore.\n\n## Three\n\nEnd.\n');
    await enhance(root, { initialHash: 'one-a', storageKey: 'k', storage: { snapshot: { [docKey('k', 'folds')]: '["one"]' } } });
    expect(s.intoView).toEqual([[el(root, 'h2', 'one'), 'auto']]);
    expect(el(root, 'h2', 'one').classList.contains('folded')).toBe(false); // the anchor is revealed, which opens the section
  });

  it('the Place seam answers the place of an element: a heading for its anchor, else the element itself', async () => {
    stage();
    const root = mount(UNDER);
    await enhance(root);
    const { nav } = ctxOf(root);
    const place = placeOf(nav);
    expect(place.spot(anchorOf(root, 'one-a'))).toBe(el(root, 'h2', 'one'));
    expect(place.spot(el(root, 'h2', 'two'))).toBe(el(root, 'h2', 'two'));
    const para = anchorOf(root, 'one-a').nextElementSibling as HTMLElement;
    expect(place.spot(para)).toBe(para);
  });

  // The controls: a heading id, and a plain element, are their own place as before the change (green with and without it).
  it('CONTROL: a heading id is its own place: goTo, goToHash and initialHash act on the heading itself', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount(UNDER);
    await enhance(root, { onHash, initialHash: 'two' });
    const one = el(root, 'h2', 'one');
    const two = el(root, 'h2', 'two');
    expect(s.intoView).toEqual([[two, 'auto']]);
    const { nav } = ctxOf(root);
    nav.goTo(one);
    expect(s.intoView.at(-1)).toEqual([one, 'smooth']);
    expect(one.classList.contains('flash')).toBe(true);
    expect(document.activeElement).toBe(one);
    expect(onHash.mock.calls).toEqual([['one', { push: true, from: null }]]);
    goToHash(root, 'two');
    expect(s.intoView.at(-1)).toEqual([two, 'auto']);
    expect(two.classList.contains('flash')).toBe(true);
    expect(anchorOf(root, 'one-a').classList.contains('flash')).toBe(false);
  });
});

/** The first element after `a` that is not a comment anchor. */
function blockAfterAnchors(a: Element): HTMLElement {
  let n = a.nextElementSibling;
  while (n !== null && n.classList.contains('doc-anchor')) n = n.nextElementSibling;
  if (n === null) throw new Error('nothing after the anchors');
  return n as HTMLElement;
}

/** The class changes of `target`, as the page's observer reports them (read after a microtask). */
async function classChanges(target: Element, act: () => void): Promise<number> {
  const seen: MutationRecord[] = [];
  const watch = new MutationObserver((records) => void seen.push(...records));
  watch.observe(target, { attributes: true, attributeFilter: ['class'] });
  act();
  await Promise.resolve();
  seen.push(...watch.takeRecords());
  watch.disconnect();
  return seen.length;
}

describe('a mark at the opening hash (wave 127, part 1)', () => {
  const anchorOf1 = (root: Element, id: string): HTMLElement => {
    const found = Array.from(root.querySelectorAll('span.doc-anchor')).find((a) => a.id === id);
    if (found === undefined) throw new Error(`no anchor ${id}`);
    return found as HTMLElement;
  };

  const UNDER1 = '# T\n\n## One\n\n<!-- id:one-a -->\n\nText of one.\n\n## Two\n\nText of two.\n';

  it('opening at a heading id flashes it once: the class is on after the landing and goes after FLASH_MS', async () => {
    stage();
    const t = timers();
    const root = mount();
    await enhance(root, { initialHash: 'details' });
    const details = el(root, 'h3', 'details');
    expect(details.classList.contains('flash')).toBe(true);
    expect(t.delays().filter((ms) => ms === FLASH_MS)).toHaveLength(1);
    t.run(FLASH_MS - 1);
    expect(details.classList.contains('flash')).toBe(true);
    t.run(FLASH_MS);
    expect(details.classList.contains('flash')).toBe(false);
    expect(Array.from(root.querySelectorAll('.flash'))).toEqual([]);
  });

  it('opening at a comment anchor flashes its heading (its place), not the anchor', async () => {
    stage();
    const root = mount(UNDER1);
    await enhance(root, { initialHash: 'one-a' });
    expect(el(root, 'h2', 'one').classList.contains('flash')).toBe(true);
    expect(anchorOf1(root, 'one-a').classList.contains('flash')).toBe(false);
    expect(Array.from(root.querySelectorAll('.flash'))).toHaveLength(1);
  });

  it('the landing takes no focus, tells the host nothing, holds no bar and moves no pin rule', async () => {
    const s = stage();
    const onHash = vi.fn();
    const root = mount();
    const before = document.activeElement;
    await enhance(root, { onHash, initialHash: 'details' });
    const details = el(root, 'h3', 'details');
    expect(details.classList.contains('flash')).toBe(true);
    expect(document.activeElement).toBe(before);
    expect(details.hasAttribute('tabindex')).toBe(false);
    expect(onHash).not.toHaveBeenCalled();
    expect(ctxOf(root).position.barHeld()).toBe(false);
    expect(s.intoView).toEqual([[details, 'auto']]); // pinned at once, as before
    ctxOf(root).position.keep(() => undefined);
    expect(s.intoView).toHaveLength(2); // and held by the next relayout
  });

  // CONTROLS: nothing is marked.
  it('CONTROL: no initialHash, an initialHash that names nothing, and the stored position\'s landing mark nothing', async () => {
    stage();
    const pos = JSON.stringify({ line: '30-30', offset: 50, y: 4000 });
    for (const options of [{}, { initialHash: 'nowhere' }, { initialHash: '' }, { storageKey: 'k', storage: { snapshot: { [posKeyOf('k')]: pos } } }]) {
      const root = mount();
      await enhance(root, options);
      expect(Array.from(root.querySelectorAll('.flash')), JSON.stringify(options)).toEqual([]);
      await destroyEnhancement(root);
    }
  });

  it('a goToHash to the same place while its flash is on does not restart it; the jump still runs; the flash still ends by its one timer', async () => {
    const s = stage();
    const t = timers();
    const root = mount();
    await enhance(root, { initialHash: 'details' });
    const details = el(root, 'h3', 'details');
    expect(details.classList.contains('flash')).toBe(true);
    const intoView = s.intoView.length;
    t.run(FLASH_MS - 1);
    const opening = t.queue.find((q) => q.ms === FLASH_MS); // the opening's own timer, as queued at the landing
    expect(opening).toBeDefined();
    const changes = await classChanges(details, () => goToHash(root, 'details'));
    expect(changes).toBe(0); // the class was not taken off and put on again
    expect(s.intoView.length).toBe(intoView + 1); // the jump itself ran
    expect(t.delays().filter((ms) => ms === FLASH_MS)).toHaveLength(1); // no second timer
    // and that one is the opening's own: not cancelled and queued again, which would move the mark's end FLASH_MS past the jump
    // (the fake queue has no clock, so the identity of the entry is what a re-armed timer cannot keep)
    expect(t.queue.find((q) => q.ms === FLASH_MS)).toBe(opening);
    expect(details.classList.contains('flash')).toBe(true);
    t.run(FLASH_MS);
    expect(details.classList.contains('flash')).toBe(false); // the first flash's end
  });

  it('a goToHash to a place whose flash has ended flashes it anew; one to another place flashes that', async () => {
    stage();
    const t = timers();
    const root = mount();
    await enhance(root, { initialHash: 'details' });
    const details = el(root, 'h3', 'details');
    const plan = el(root, 'h2', '3-plan');
    goToHash(root, '3-plan'); // another place: flashed though the first one's flash is on
    expect(plan.classList.contains('flash')).toBe(true);
    t.run(FLASH_MS);
    expect(details.classList.contains('flash')).toBe(false);
    expect(plan.classList.contains('flash')).toBe(false);
    goToHash(root, 'details'); // after its flash ended
    expect(details.classList.contains('flash')).toBe(true);
    expect(t.delays().filter((ms) => ms === FLASH_MS)).toHaveLength(1);
    t.run(FLASH_MS);
    expect(details.classList.contains('flash')).toBe(false);
  });

  it('a goToHash to an anchor whose heading is flashing does not restart it either (the place decides)', async () => {
    stage();
    // Each name in an opening of its own: the host's first jump spends the opening's mark (fix round 1), so the second name could not follow the first.
    for (const name of ['one-a', 'one']) {
      const root = mount(UNDER1);
      await enhance(root, { initialHash: 'one-a' });
      const one = el(root, 'h2', 'one');
      expect(await classChanges(one, () => goToHash(root, name)), name).toBe(0);
    }
  });

  it('CONTROL: goTo still restarts a flash that is on (an in-document link, j and k)', async () => {
    stage();
    const t = timers();
    const root = mount();
    await enhance(root);
    const details = el(root, 'h3', 'details');
    ctxOf(root).nav.goTo(details, { focus: false }); // a flash is on
    expect(details.classList.contains('flash')).toBe(true);
    const changes = await classChanges(details, () => ctxOf(root).nav.goTo(details, { focus: false }));
    expect(changes).toBeGreaterThanOrEqual(2); // off, then on
    expect(details.classList.contains('flash')).toBe(true);
    expect(t.delays().filter((ms) => ms === FLASH_MS)).toHaveLength(1); // the first one's timer went
  });

  it('the flash of the changes stepper is not this one: a block with that class and no flash of nav.ts is flashed by goToHash', async () => {
    stage();
    const root = mount();
    await enhance(root);
    const details = el(root, 'h3', 'details');
    details.classList.add('flash'); // the class alone, as another feature's flash leaves it
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBeGreaterThanOrEqual(2);
  });
});

// The opening's mark is the host's first jump's to skip, once, whatever time has passed (wave 127, fix round 1, review 5701): the
// frame posts `ready` after Mermaid's diagrams settle, so a host's ready-time jump to the opening's own place can come after the
// mark ended, and it is the opening repeated, not a new arrival. Any other jump, and any in-frame jump, spends that memory.
describe('the opening\'s mark is spent by the first jump (wave 127, fix round 1)', () => {
  /** An opening at `details`, its mark ended or not as the case says; the fake timers, the stage and the root. */
  async function opening(options: { ended?: boolean; onHash?: () => void } = {}) {
    const s = stage();
    const t = timers();
    const root = mount();
    await enhance(root, { initialHash: 'details', ...(options.onHash === undefined ? {} : { onHash: options.onHash }) });
    if (options.ended === true) t.run(FLASH_MS);
    return { s, t, root, details: el(root, 'h3', 'details') };
  }

  it('the host\'s first jump to the opening\'s own place after its mark ended is the opening repeated: no second mark; the jump itself runs', async () => {
    const onHash = vi.fn();
    const { s, t, root, details } = await opening({ ended: true, onHash });
    expect(details.classList.contains('flash')).toBe(false);
    const intoView = s.intoView.length;
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBe(0); // no write of the class at all
    expect(details.classList.contains('flash')).toBe(false);
    expect(t.delays().filter((ms) => ms === FLASH_MS)).toEqual([]); // and no timer for one
    expect(s.intoView.length).toBe(intoView + 1); // the jump ran: reach
    expect(ctxOf(root).position.barHeld()).toBe(true); // the bar is held
    ctxOf(root).position.keep(() => undefined);
    expect(s.intoView.length).toBe(intoView + 2); // and pinned: the next relayout holds it
    expect(onHash).not.toHaveBeenCalled();
  });

  it('the host\'s first jump to another place spends it: a later jump to the opening\'s place is a new arrival, marked, even while the opening\'s mark is on', async () => {
    const { t, root, details } = await opening();
    const plan = el(root, 'h2', '3-plan');
    goToHash(root, '3-plan');
    expect(plan.classList.contains('flash')).toBe(true);
    expect(details.classList.contains('flash')).toBe(true); // the opening's mark is still on
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBeGreaterThanOrEqual(2); // off, then on: started again
    expect(details.classList.contains('flash')).toBe(true);
    expect(t.delays().filter((ms) => ms === FLASH_MS)).toHaveLength(2); // the plan's and the restarted one's
    t.run(FLASH_MS);
    expect(details.classList.contains('flash')).toBe(false);
  });

  it('...and after the opening\'s mark ended the same: first to another place, then to the opening\'s place, flashes it', async () => {
    const { t, root, details } = await opening({ ended: true });
    goToHash(root, '3-plan');
    t.run(FLASH_MS);
    goToHash(root, 'details');
    expect(details.classList.contains('flash')).toBe(true);
  });

  it('an in-frame jump spends it, a link click or goTo: the host\'s jump to the opening\'s place after it is marked', async () => {
    for (const how of ['link', 'goTo'] as const) {
      const { t, root, details } = await opening({ ended: true });
      if (how === 'link') click(find(root, 'a[href="#2-design"]'));
      else ctxOf(root).nav.goTo(el(root, 'h2', '2-design'), { focus: false });
      t.run(FLASH_MS);
      expect(details.classList.contains('flash'), how).toBe(false);
      goToHash(root, 'details');
      expect(details.classList.contains('flash'), how).toBe(true);
      await destroyEnhancement(root);
    }
  });

  it('goTo to the opening\'s own place spends it too (the reader\'s jump to it is not the host\'s repeat of the opening)', async () => {
    const { t, root, details } = await opening({ ended: true });
    ctxOf(root).nav.goTo(details, { focus: false, flash: false });
    expect(details.classList.contains('flash')).toBe(false);
    goToHash(root, 'details');
    expect(details.classList.contains('flash')).toBe(true);
    t.run(FLASH_MS);
  });

  it('a goTo that returns early (an element that is not in the root) spends nothing', async () => {
    const { root, details } = await opening({ ended: true });
    const stray = document.createElement('h3');
    ctxOf(root).nav.goTo(stray);
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBe(0);
  });

  it('the host\'s first jump spends it whatever it does: the from arm, the top arm, an id that names nothing, an empty id', async () => {
    const token = JSON.stringify({ line: null, offset: 0, y: 0 });
    const arms: [string, (root: HTMLElement) => void][] = [
      ['from', (root) => goToHash(root, 'details', token)],
      ['top', (root) => goToHash(root, null)],
      ['empty id', (root) => goToHash(root, '')],
      ['an id that names nothing', (root) => goToHash(root, 'nowhere')],
    ];
    for (const [name, arm] of arms) {
      const { t, root, details } = await opening({ ended: true });
      arm(root);
      expect(details.classList.contains('flash'), name).toBe(false); // the arm marks nothing
      goToHash(root, 'details');
      expect(details.classList.contains('flash'), name).toBe(true); // and it was the first jump: this one is a new arrival
      t.run(FLASH_MS);
      await destroyEnhancement(root);
    }
  });

  it('it is spent once: the host\'s second jump to the opening\'s place is a new arrival even when the first was to the same place', async () => {
    const { t, root, details } = await opening({ ended: true });
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBe(0); // the first: the repeat
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBeGreaterThanOrEqual(1); // the second: marked
    expect(details.classList.contains('flash')).toBe(true);
    t.run(FLASH_MS);
  });

  it('the reader\'s own scroll or input does not spend it (the library\'s own pin and relayout scroll the page too)', async () => {
    const { s, root, details } = await opening({ ended: true });
    s.y = 500;
    window.dispatchEvent(new Event('scroll'));
    // every kind of the reader's input the pin hears (PIN_RELEASE), on the document and on a block inside the root
    const inside = root.querySelector('p') as HTMLElement;
    for (const at of [document, inside]) for (const type of PIN_RELEASE) at.dispatchEvent(new Event(type, { bubbles: true }));
    inside.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBe(0);
  });

  it('CONTROL: no initialHash, and one that names nothing, leave no memory: the host\'s first jump is marked', async () => {
    const s = stage();
    const t = timers();
    for (const options of [{ initialHash: 'nowhere' }, {}]) {
      const root = mount();
      await enhance(root, options);
      const details = el(root, 'h3', 'details');
      goToHash(root, 'details');
      expect(details.classList.contains('flash'), JSON.stringify(options)).toBe(true);
      t.run(FLASH_MS);
      await destroyEnhancement(root);
    }
    expect(s.intoView.length).toBeGreaterThan(0);
  });

  // F6, a regression against 1.2.0: a host's goto restarted a flash that was on, whoever started it.
  it('a goToHash restarts a flash that an in-frame goTo started, as it did in 1.2.0', async () => {
    stage();
    const t = timers();
    const root = mount();
    await enhance(root);
    const details = el(root, 'h3', 'details');
    ctxOf(root).nav.goTo(details, { focus: false });
    expect(details.classList.contains('flash')).toBe(true);
    const first = t.queue.find((q) => q.ms === FLASH_MS);
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBeGreaterThanOrEqual(2); // off, then on
    expect(details.classList.contains('flash')).toBe(true);
    expect(t.delays().filter((ms) => ms === FLASH_MS)).toHaveLength(1); // the first one's timer went
    expect(t.queue.find((q) => q.ms === FLASH_MS)).not.toBe(first);
  });

  it('a goToHash restarts a flash that an earlier goToHash started (two host jumps to one place within FLASH_MS)', async () => {
    stage();
    const t = timers();
    const root = mount();
    await enhance(root);
    const details = el(root, 'h3', 'details');
    goToHash(root, 'details');
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBeGreaterThanOrEqual(2);
    expect(t.delays().filter((ms) => ms === FLASH_MS)).toHaveLength(1);
  });

  it('a goToHash restarts the flash of the opening\'s place once the opening was spent by another jump (the flash that is on is not the opening\'s any more)', async () => {
    const { root, details } = await opening();
    ctxOf(root).nav.goTo(el(root, 'h2', '2-design'), { focus: false }); // spends it
    expect(details.classList.contains('flash')).toBe(true); // the opening's mark is on
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBeGreaterThanOrEqual(2);
  });

  // Wave 129, part 2 (M1): the bar's "Skip to the text" link moves the reader without going through goTo, so the navigation hears it.
  it('the skip link spends it: after the opening, a click on "Skip to the text" makes the host\'s jump to the opening\'s place a new arrival, marked', async () => {
    const onHash = vi.fn();
    const { s, t, root, details } = await opening({ ended: true, onHash });
    expect(details.classList.contains('flash')).toBe(false);
    // The bar's own listener takes the reader to the document's first node: it is all the click does (the navigation's listener adds nothing).
    const first = Array.from(root.children).find((c) => !c.hasAttribute(CHROME_ATTR)) as HTMLElement;
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const moved = scrollSpies();
    const [intoView, scrolled] = [s.intoView.length, s.scrolled.length];
    try {
      click(find(root, 'a.skip-link'));
    } finally {
      moved.restore();
    }
    expect(marked(root)).toEqual([]); // the skip link marks nothing: no element of the root, the root included
    expect(t.delays().filter((ms) => ms === FLASH_MS)).toEqual([]); // and starts no mark's timer
    expect(onHash).not.toHaveBeenCalled(); // it tells the host nothing
    expect(focus.mock.contexts).toEqual([first]); // one focus, the bar's: none on the root or anywhere else
    expect(document.activeElement).toBe(first);
    expect(first.getAttribute('tabindex')).toBe('-1');
    expect(root.hasAttribute('tabindex')).toBe(false);
    expect(s.intoView.slice(intoView)).toEqual([[first, 'auto']]); // the bar's own scroll, and no other
    expect(s.scrolled.slice(scrolled)).toEqual([]); // the window is not scrolled by the library
    expect(moved.calls).toEqual([]); // nor by scroll, scrollBy, or a scrollTop or scrollLeft written (the bar's listener calls none of them)
    goToHash(root, 'details');
    expect(details.classList.contains('flash')).toBe(true);
    t.run(FLASH_MS);
  });

  // Wave 129, part 2 (M3a): what the library does by itself is not the reader's jump.
  it('the library\'s own pin hold and relayout (keep) do not spend it: while the pin holds and after it released', async () => {
    for (const ended of [false, true]) {
      const { t, root, details } = await opening({ ended });
      ctxOf(root).position.keep(() => undefined); // the pin holds: keep applies it again (hold)
      t.run(PIN_MS); // the pin's timer: it releases
      ctxOf(root).position.keep(() => undefined); // no pin: keep anchors and restores
      expect(await classChanges(details, () => goToHash(root, 'details')), `ended ${String(ended)}`).toBe(0);
      await destroyEnhancement(root);
    }
  });

  // M3b: the jump the opening skips is a jump only; it leaves the opening's own mark to its own timer.
  it('the skipped jump does not end the opening\'s mark early: the class stays on to FLASH_MS, with no write before it', async () => {
    const { t, root, details } = await opening();
    goToHash(root, 'details'); // the opening repeated: skipped
    expect(await classChanges(details, () => t.run(FLASH_MS - 1))).toBe(0);
    expect(details.classList.contains('flash')).toBe(true);
    t.run(FLASH_MS);
    expect(details.classList.contains('flash')).toBe(false);
  });

  // M3c: a goTo spends the memory whatever it goes to, an element with no id included.
  it('a goTo to an element with no id spends it too: the host\'s jump to the opening\'s place after it is marked', async () => {
    const { t, root, details } = await opening({ ended: true });
    const plain = Array.from(root.querySelectorAll('p')).find((p) => p.id === '' && ctxOf(root).nav.idOf(p) === null) as HTMLElement;
    expect(plain).toBeDefined();
    ctxOf(root).nav.goTo(plain, { focus: false });
    t.run(FLASH_MS);
    expect(details.classList.contains('flash')).toBe(false);
    goToHash(root, 'details');
    expect(details.classList.contains('flash')).toBe(true);
  });

  // M3d: a click or a focus inside the document is no jump of the reader's: a click that is no link, a focus that is no jump.
  it('a click or a focusin on the root does not spend it (the reader\'s jumps go through goTo, and a click or a focus is none)', async () => {
    const { root, details } = await opening({ ended: true });
    const inside = root.querySelector('p') as HTMLElement;
    inside.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    el(root, 'h2', '3-plan').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(await classChanges(details, () => goToHash(root, 'details'))).toBe(0);
  });
});

// The place rule for every heading level (nav.ts anchorSpot): a comment anchor under an h1 to an h6 belongs to that heading.
describe('the place of a comment anchor under a heading of any level (wave 127, part 2 rule; fix round 1)', () => {
  it('h1 to h6: the heading directly before the anchor is its place; a goTo and a goToHash act on it', async () => {
    const s = stage();
    const md = [1, 2, 3, 4, 5, 6].map((n) => `${'#'.repeat(n)} Level ${n}\n\n<!-- id:lv-${n} -->\n\nText ${n}.`).join('\n\n') + '\n';
    const root = mount(md);
    await enhance(root);
    const { nav } = ctxOf(root);
    const place = placeOf(nav);
    for (const n of [1, 2, 3, 4, 5, 6]) {
      const a = Array.from(root.querySelectorAll('span.doc-anchor')).find((x) => x.id === `lv-${n}`) as HTMLElement;
      const h = a.previousElementSibling as HTMLElement;
      expect(h.localName, `lv-${n}`).toBe(`h${n}`);
      expect(place.spot(a), `lv-${n}`).toBe(h);
    }
    const a3 = Array.from(root.querySelectorAll('span.doc-anchor')).find((x) => x.id === 'lv-3') as HTMLElement;
    const h3 = a3.previousElementSibling as HTMLElement;
    s.intoView.length = 0;
    goToHash(root, 'lv-3');
    expect(s.intoView).toEqual([[h3, 'auto']]);
    expect(h3.classList.contains('flash')).toBe(true);
    expect(a3.classList.contains('flash')).toBe(false);
  });
});

// The place of an anchor with nothing after it (wave 129, part 2; review round 1): the block before it, in the root and in a
// container alike, unless that is a details without `open` or has `hidden`; else its container when that is not the instance's
// root; else the anchor itself.
describe('the place of a comment anchor with nothing after it (wave 129, part 2)', () => {
  const anchorOf2 = (root: Element, id: string): HTMLElement => {
    const found = Array.from(root.querySelectorAll('span.doc-anchor')).find((a) => a.id === id);
    if (found === undefined) throw new Error(`no anchor ${id}`);
    return found as HTMLElement;
  };

  it('last in a GitHub alert: the alert\'s last paragraph is the place; a goToHash flashes it', async () => {
    stage();
    const root = mount('# T\n\n> [!NOTE]\n> Some note.\n>\n> <!-- id:x -->\n\nAfter.\n');
    await enhance(root);
    const a = anchorOf2(root, 'x');
    const alert = a.parentElement as HTMLElement;
    expect(alert.classList.contains('gh-alert')).toBe(true);
    expect(a.nextElementSibling).toBeNull();
    const last = a.previousElementSibling as HTMLElement;
    expect(last.localName).toBe('p');
    expect(placeOf(ctxOf(root).nav).spot(a)).toBe(last);
    goToHash(root, 'x');
    expect(last.classList.contains('flash')).toBe(true);
    expect(alert.classList.contains('flash')).toBe(false);
    expect(a.classList.contains('flash')).toBe(false);
  });

  it('last in a details block: the block before it is the place, not the details (render() makes an anchor of a lone comment line there); a goToHash flashes it', async () => {
    stage();
    const root = mount('# T\n\n<details>\n<summary>S</summary>\n\nBody text.\n\n<!-- id:y -->\n\n</details>\n\nAfter.\n');
    await enhance(root);
    const a = anchorOf2(root, 'y');
    const details = a.parentElement as HTMLElement;
    expect(details.localName).toBe('details');
    expect(a.nextElementSibling).toBeNull();
    const last = a.previousElementSibling as HTMLElement;
    expect(last.localName).toBe('p');
    expect(placeOf(ctxOf(root).nav).spot(a)).toBe(last);
    goToHash(root, 'y');
    expect(last.classList.contains('flash')).toBe(true);
    expect(details.classList.contains('flash')).toBe(false);
  });

  it('last in a details block the renderer closes at the end of the document: the block before it is the place', async () => {
    stage();
    const root = mount('# T\n\n<details>\n<summary>S</summary>\n\nBody text.\n\n<!-- id:u -->\n');
    await enhance(root);
    const a = anchorOf2(root, 'u');
    expect((a.parentElement as HTMLElement).localName).toBe('details');
    expect(placeOf(ctxOf(root).nav).spot(a)).toBe(a.previousElementSibling);
    expect((a.previousElementSibling as HTMLElement).localName).toBe('p');
  });

  /** A container of the test's own (render() writes none that holds a closed details or a hidden block before an anchor): `inner` moved into a div, the anchor last. */
  function containerOf(root: HTMLElement, id: string, inner: Element): { div: HTMLElement; a: HTMLElement } {
    const a = anchorOf2(root, id);
    const div = document.createElement('div');
    root.insertBefore(div, inner);
    div.append(inner, a);
    return { div, a };
  }

  it('a closed details before the anchor is not the place (a jump would open it): the container is; an open one is', async () => {
    stage();
    const root = mount('# T\n\n<details>\n<summary>S</summary>\n\nBody.\n\n</details>\n\n<!-- id:cd -->\n');
    const details = root.querySelector('details') as HTMLElement;
    const { div } = containerOf(root, 'cd', details);
    await enhance(root);
    const a = anchorOf2(root, 'cd');
    expect(details.hasAttribute('open')).toBe(false);
    expect(placeOf(ctxOf(root).nav).spot(a)).toBe(div);
    // the same document with its details open: the details is the place
    const root2 = mount('# T\n\n<details>\n<summary>S</summary>\n\nBody.\n\n</details>\n\n<!-- id:cd -->\n');
    const d2 = root2.querySelector('details') as HTMLElement;
    d2.setAttribute('open', '');
    containerOf(root2, 'cd', d2);
    await enhance(root2);
    expect(placeOf(ctxOf(root2).nav).spot(anchorOf2(root2, 'cd'))).toBe(d2);
  });

  it('a hidden block before the anchor is not the place (it cannot be seen or focused): the container is', async () => {
    stage();
    const root = mount('# T\n\nHidden text.\n\n<!-- id:hd -->\n');
    const p = Array.from(root.querySelectorAll('p')).find((x) => x.textContent === 'Hidden text.') as HTMLElement;
    p.setAttribute('hidden', '');
    const { div } = containerOf(root, 'hd', p);
    await enhance(root);
    expect(placeOf(ctxOf(root).nav).spot(anchorOf2(root, 'hd'))).toBe(div);
  });

  it('a closed details before an anchor last in the root: the anchor itself', async () => {
    stage();
    const root = mount('# T\n\n<details>\n<summary>S</summary>\n\nBody.\n\n</details>\n\n<!-- id:rd -->\n');
    await enhance(root);
    const a = anchorOf2(root, 'rd');
    expect(placeOf(ctxOf(root).nav).spot(a)).toBe(a);
  });

  it('a hidden block before an anchor last in the root: the anchor itself', async () => {
    stage();
    const root = mount('# T\n\nHidden text.\n\n<!-- id:rh -->\n');
    const p = Array.from(root.querySelectorAll('p')).find((x) => x.textContent === 'Hidden text.') as HTMLElement;
    p.setAttribute('hidden', '');
    await enhance(root);
    const a = anchorOf2(root, 'rh');
    expect(a.previousElementSibling).toBe(p);
    expect(a.parentElement).toBe(root);
    expect(placeOf(ctxOf(root).nav).spot(a)).toBe(a);
  });

  it('last in the root, after a paragraph: that paragraph is the place; a goToHash flashes it', async () => {
    stage();
    const root = mount('# T\n\nA paragraph.\n\n<!-- id:z -->\n');
    await enhance(root);
    const a = anchorOf2(root, 'z');
    const p = a.previousElementSibling as HTMLElement;
    expect(p.localName).toBe('p');
    expect(a.parentElement).toBe(root);
    expect(placeOf(ctxOf(root).nav).spot(a)).toBe(p);
    goToHash(root, 'z');
    expect(p.classList.contains('flash')).toBe(true);
    expect(a.classList.contains('flash')).toBe(false);
  });

  it('CONTROL: the other decisions stand: a block after the anchor in a container, an anchor alone in the root', async () => {
    stage();
    const root = mount('# T\n\n<details>\n<summary>S</summary>\n\n<!-- id:before -->\n\nBody text.\n\n</details>\n');
    await enhance(root);
    const { nav } = ctxOf(root);
    const before = anchorOf2(root, 'before');
    expect(placeOf(nav).spot(before)).toBe(before.nextElementSibling);
    const lone = mount('<!-- id:lone -->\n');
    await enhance(lone);
    const a = anchorOf2(lone, 'lone');
    expect(placeOf(ctxOf(lone).nav).spot(a)).toBe(a);
  });
});

describe('focus back on a link the host took (wave 127, part 5; ccrc D-9278)', () => {
  /** The window's focus, as the engine fires it when a frame gets it back (a host's iframe.focus()). */
  const windowFocus = (): void => {
    window.dispatchEvent(new Event('focus'));
  };

  /**
   * A reader whose host takes links, the link `href` focused as a keyboard reader has it, and the link's focus spied.
   * Activated by `activate` (default: Enter's click, detail 0); then what the engine does when a sheet opens: the
   * link loses focus (the active element is the body again).
   */
  async function opened(href = 'other.md', options: { onLink?: boolean } = {}) {
    stage();
    const onLink = vi.fn();
    const root = mount();
    await enhance(root, options.onLink === false ? {} : { onLink });
    const link = find(root, `a[href="${href}"]`);
    link.focus();
    const focus = vi.spyOn(link, 'focus');
    return { root, link, focus, onLink };
  }

  /** The sheet opens: the engine takes the frame's focus off the link. */
  const taken = (link: HTMLElement): void => {
    link.blur();
    expect(document.activeElement).toBe(document.body);
  };

  it('a keyboard activation the host takes: at the window\'s next focus the link is the active element again, focused without scrolling', async () => {
    const { link, focus, onLink } = await opened();
    expect(click(link, { detail: 0 })).toBe(true);
    expect(onLink.mock.calls).toEqual([['other.md', { newTab: false }]]);
    taken(link);
    windowFocus();
    expect(document.activeElement).toBe(link);
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
  });

  it('it holds for a link the host takes that is not in this document (an outside address), and for a hash link this root cannot resolve', async () => {
    const out = await opened('#nowhere');
    click(out.link, { detail: 0 });
    taken(out.link);
    windowFocus();
    expect(document.activeElement).toBe(out.link);
  });

  it('CONTROL: a pointer activation (detail 1) is not remembered: the active element stays the body', async () => {
    const { link, focus, onLink } = await opened();
    click(link, { detail: 1 });
    expect(onLink).toHaveBeenCalledTimes(1);
    taken(link);
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });

  it('CONTROL: a keyboard activation of a link that did not hold focus is not remembered', async () => {
    const { root, link, focus } = await opened();
    link.blur(); // a click event with detail 0 from a script, the link not the active element
    click(link, { detail: 0 });
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
    expect(root.isConnected).toBe(true);
  });

  it('CONTROL: a focusin on another element in between forgets it', async () => {
    const { root, link, focus } = await opened();
    click(link, { detail: 0 });
    taken(link);
    const other = find(root, 'a[href="#2-design"]');
    other.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });

  it('a focusin on the link itself does not forget it', async () => {
    const { link, focus } = await opened();
    click(link, { detail: 0 });
    taken(link);
    link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    windowFocus();
    expect(document.activeElement).toBe(link);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('CONTROL: a pointerdown anywhere in the document in between forgets it', async () => {
    const { link, focus } = await opened();
    click(link, { detail: 0 });
    taken(link);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });

  it('CONTROL: a link that has left the root is not focused', async () => {
    const { link, focus } = await opened();
    click(link, { detail: 0 });
    taken(link);
    link.remove();
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });

  it('CONTROL: focus the reader moved (the active element is not the body at the window\'s focus) is left where it is; none at all counts as the body', async () => {
    const { root, link, focus } = await opened();
    click(link, { detail: 0 });
    taken(link);
    // The active element at the window's focus, with no focusin of the capture listener in between (a stand-in: the guard under test is the one that reads it).
    const elsewhere = find(root, 'a[href="#2-design"]');
    const active = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(elsewhere);
    windowFocus();
    expect(focus).not.toHaveBeenCalled();
    active.mockReturnValue(null);
    windowFocus(); // spent by the first
    expect(focus).not.toHaveBeenCalled();
    active.mockRestore();
    const again = await opened('#nowhere');
    click(again.link, { detail: 0 });
    taken(again.link);
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(null);
    windowFocus();
    expect(again.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('it is one-shot: the first window focus spends it, whatever it did; a second one does nothing', async () => {
    const { link, focus } = await opened();
    click(link, { detail: 0 });
    taken(link);
    windowFocus();
    expect(document.activeElement).toBe(link);
    link.blur();
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('a window focus while the link still holds focus spends it too: no later focus puts it back', async () => {
    const { link, focus } = await opened();
    click(link, { detail: 0 });
    windowFocus(); // the link has focus still: nothing to do, and the memory is gone
    expect(focus).not.toHaveBeenCalled();
    taken(link);
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });

  it('CONTROL: a hash link goTo takes is not remembered (the reader focuses its target itself)', async () => {
    const { root, link, focus, onLink } = await opened('#2-design');
    click(link, { detail: 0 });
    expect(onLink).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(el(root, 'h2', '2-design')); // goTo's own focus
    document.body.focus();
    (document.activeElement as HTMLElement | null)?.blur();
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });

  it('CONTROL: without onLink the browser follows the link: nothing is remembered', async () => {
    const { link, focus } = await opened('other.md', { onLink: false });
    expect(click(link, { detail: 0 })).toBe(false);
    taken(link);
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });

  it('a click whose default is already prevented (a feature\'s own) is left alone', async () => {
    const { root, link, focus, onLink } = await opened();
    root.addEventListener('click', (e) => e.preventDefault(), { capture: true });
    click(link, { detail: 0 });
    expect(onLink).not.toHaveBeenCalled();
    taken(link);
    windowFocus();
    expect(focus).not.toHaveBeenCalled();
  });

  it('a second keyboard activation replaces the first: only the latest link is focused', async () => {
    const { root, link, focus } = await opened();
    const removed = vi.spyOn(window, 'removeEventListener');
    const focusRemoved = (): number => removed.mock.calls.filter(([t]) => t === 'focus').length;
    click(link, { detail: 0 });
    const second = find(root, 'a[href="#nowhere"]');
    const secondFocus = vi.spyOn(second, 'focus');
    const before = focusRemoved();
    // The second link held focus at its activation (a stand-in: a real focus() would be a focusin, which forgets the first itself).
    const active = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(second);
    click(second, { detail: 0 });
    active.mockRestore();
    expect(focusRemoved() - before).toBe(1); // the first one's window subscription went when the second was remembered
    link.blur();
    windowFocus();
    expect(document.activeElement).toBe(second);
    expect(secondFocus).toHaveBeenCalledTimes(1);
    expect(focus).not.toHaveBeenCalled();
  });

  it('adds listeners to the document only while a link is remembered, and removes those very listeners at the window focus and at destroy', async () => {
    const { root, link } = await opened();
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    /** The listeners of the two types added (or removed) so far, by type. */
    const heard = (spy: typeof add, type: string): unknown[] => spy.mock.calls.filter(([t]) => t === type).map(([, fn]) => fn);
    click(link, { detail: 1 });
    expect(heard(add, 'focusin')).toEqual([]); // a pointer activation adds none
    link.focus();
    click(link, { detail: 0 });
    const [focusin] = heard(add, 'focusin');
    expect(heard(add, 'focusin')).toHaveLength(1);
    expect(heard(add, 'pointerdown')).toContain(focusin); // the same listener for both
    taken(link);
    windowFocus();
    expect(heard(remove, 'focusin')).toEqual([focusin]);
    expect(heard(remove, 'pointerdown')).toContain(focusin);
    link.focus();
    click(link, { detail: 0 }); // remembered again
    const second = heard(add, 'focusin')[1];
    expect(heard(add, 'focusin')).toHaveLength(2);
    await destroyEnhancement(root);
    expect(heard(remove, 'focusin')).toEqual([focusin, second]); // destroy removed the second one
    taken(link);
    windowFocus();
    expect(document.activeElement).toBe(document.body);
  });

  // Fix round 1 (review 5701), F9: the guards of this part that no case reached.
  it('a pointerdown on the remembered link itself forgets it (only a focusin on the link is exempt)', async () => {
    const { link, focus } = await opened();
    click(link, { detail: 0 });
    taken(link);
    link.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });

  it('the two listeners are heard in the capture phase: a page handler that stops the event at its target, in the bubble phase, does not keep the link remembered', async () => {
    for (const type of ['focusin', 'pointerdown']) {
      const { root, link, focus } = await opened();
      click(link, { detail: 0 });
      taken(link);
      const other = find(root, 'a[href="#2-design"]');
      other.addEventListener(type, (e) => e.stopPropagation()); // the page's own, at the target, before the event could bubble up to the document
      other.dispatchEvent(new Event(type, { bubbles: true }));
      windowFocus();
      expect(document.activeElement, type).toBe(document.body);
      expect(focus, type).not.toHaveBeenCalled();
      await destroyEnhancement(root);
    }
  });

  it('a keyboard activation that reaches remember after the instance was asked to be destroyed remembers nothing and adds no listener to the document', async () => {
    const { root, link, focus } = await opened();
    const add = vi.spyOn(document, 'addEventListener');
    // A stand-in: a click handler of the instance is never run once it is not live (journal.listen's operation refuses), so the
    // destroy is asked for from the one read the handler makes just before it remembers (the active element); the teardown
    // waits for the handler, as it does for any operation.
    const active = vi.spyOn(document, 'activeElement', 'get').mockImplementation(() => {
      void destroyEnhancement(root);
      return link;
    });
    click(link, { detail: 0 });
    expect(add.mock.calls.filter(([type]) => type === 'focusin' || type === 'pointerdown')).toEqual([]);
    active.mockRestore();
    await destroyEnhancement(root);
    taken(link);
    windowFocus();
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });
});
