// Navigation and the reading position's seam (docserver L2, Task 7b; completed by Task 14), from the reference
// layout's sections 18 and 27.
//
//   nav.byId(id)       the element a link `#id` goes to: an element of the document with that id, else the target of
//                      the ID `id` in the index (LD6: rows and rules carry no id). The document's ids are read once,
//                      by a walk when the instance starts (before any chrome exists, so no chrome id, and no id that
//                      Mermaid or a clone writes later, is ever an answer); the first element in document order holds
//                      an id, as an id lookup would answer. A document id wins over a defined ID of the same text. The
//                      ids are Map keys, so `__proto__` or `toString` is never a lookup of the language's (RF1).
//   nav.idOf(el)       the id a link to `el` names: its own document id, else the ID it defines, else null.
//   The place of an element   the element a jump to `el` lands on, marks and focuses. Decided once, by the same walk
//                      that reads the ids (before any chrome exists, so a control the library puts between a heading and
//                      its anchor later never changes it), for each comment anchor (`span.doc-anchor`, render()'s
//                      `<!-- id:X -->`, empty) the walk finds:
//                      - the heading `h1`..`h6` directly before it: the previous element sibling, skipping other comment
//                        anchors (a run of anchors under one heading all belong to it);
//                      - else (a lone anchor) its parent when that is an `li` or a `blockquote`;
//                      - else the block that follows it: the next element sibling, skipping comment anchors;
//                      - else, with nothing after it, the block before it (the previous element sibling, skipping comment
//                        anchors), in the root and in any container alike (an alert's last paragraph, the last block of a
//                        `details`: the place is where the anchor is, never the top of its container), unless that block is a
//                        `details` without `open` (a jump would open a box the author left closed) or has `hidden` (it cannot
//                        be seen or focused);
//                      - else its parent when that is not the instance's root (the container, which holds the anchor);
//                      - else the anchor itself (an empty span: nothing visible is marked).
//                      Any other element is its own place. No id is invented, written or removed: byId and idOf answer as
//                      they always did, and what the host hears (`onHash`) is the id as written, the anchor's. A place that
//                      has left the root since is not used (the element itself is). Everything below that moves, marks or
//                      focuses (`goTo`, `goToHash`, and the landing at `initialHash`, position.ts, through
//                      placeOf(nav).spot) acts on the place; what it reveals is the named element first (a section that
//                      holds an anchor is unfolded, as a jump to the anchor always did) and then the place, when that is
//                      another element (a heading is shown whatever else is folded), checking that the instance is
//                      still live after each.
//   nav.goTo(el, how)  go to `el` (push, focus and flash default true): note the place being left (the `from` token,
//                      below), reveal `el`, then its place (reveal.ts), hold the bar (position.holdBar), bring it to the top
//                      of the reading area (smoothly unless the reader asked for reduced motion or it is more than two
//                      screens away, measured on the place; a jump made at once is pinned, below), flash it, focus it (with
//                      a journaled tabindex="-1" when it takes no focus of its own), then tell the host
//                      (`onHash(idOf(el), { push, from })`, LD7: the id of `el` itself, not of its place) when it has an id.
//   nav.goToHash(id, from, how?)  the host's history moved to an entry of this document (the export goToHash, routed by the
//                      lifecycle): with a `from` token of the shape this library writes (checked like a stored position,
//                      below, whoever made it), back to that place; otherwise to `id` when it names something here
//                      (`id`'s element revealed, then its place, brought to the top at once and flashed, but not focused, as the reference's popstate
//                      did; an id that names nothing does nothing), or to the top for no id. It calls no onHash: the
//                      host's history has moved already. One mark, never two in sequence: the landing at `initialHash`
//                      marks its place and remembers it (`opened`), and the host's first jump, whatever it does, spends that
//                      memory; if that jump is to the place the opening marked, it is the opening repeated (a host that asks
//                      for a jump at the frame's ready, which can come long after the mark ended) and is not marked again,
//                      with no condition on time, while the jump itself (reveal, pin, reach) runs as ever. Every other
//                      jump that flashes starts the flash again, a flash that is on included, as it always did. goTo (an in-frame
//                      link, `j` and `k`, the reader's own jumps) also spends the memory: a reader who went elsewhere and
//                      a host that then jumps back is a new arrival. So does a click on the bar's "Skip to the text" link (wave 129:
//                      `args.skip`, one listener of the navigation's own, which does nothing else; the bar's listener scrolls and
//                      focuses, and a layout's takes the reader on to the title). The reader's scroll or input does not spend it: the
//                      library's own landing pin, relayout and keep scroll the page too, so such a rule could be spent by
//                      the opening itself; without an in-frame jump the host's history has not moved, so a host jump to the
//                      opening's place is the opening repeated; and every reader jump goes through goTo or the skip link's listener. It holds the bar
//                      (position.holdBar) in both arms, the `from` restore and the `id` jump, unless `how.holdBar` is false
//                      (wave 127): then it does not, and nothing else of the jump differs (reveal, pin, reach, flash and the
//                      silence towards onHash are as above). The default, and any `how` but one whose `holdBar` is false, holds.
//   one click listener on the root, delegated, for the document's links and the chrome's:
//                      - a link whose href starts with `#`, clicked with the main button and no modifier, goes to its
//                        target through goTo with push true, when byId finds one;
//                      - any other link (another document, an outside address, a hash link clicked with a modifier, and
//                        a hash link this root cannot resolve), when the host gave onLink (`host.present`): the default
//                        is prevented and the host gets the href as written, and newTab true for a click with Ctrl,
//                        Cmd or Shift; without onLink the browser follows it, as the reference left it. A link handed to
//                        onLink by a keyboard activation (the click's detail 0) while it held focus is remembered, once
//                        (wave 127, part 5; ccrc D-9278: a host that raises a sheet from onLink makes the engine take the
//                        frame's focus off the link, and its give-back to the frame leaves the body active): at the window's next
//                        focus (env.onFocus) the link is focused again, `preventScroll: true`, when it is still in the root
//                        and the document's active element is then the body or none. A focusin on any other element, or a
//                        pointerdown anywhere in the document, forgets it (two capture listeners on the document, there only while
//                        a link is remembered, as the pin's are); the first window focus spends it, whatever it finds, and
//                        destroy forgets it. A pointer activation, a hash link goTo takes, a link with no onLink and a click
//                        whose default was already prevented remember nothing: a link whose click a feature handles itself (the
//                        editorial byline's item links, which call onLink from their own listener and prevent the default
//                        first) is not remembered either. Any window focus spends the memory, so a host that never gives focus
//                        back but later focuses the frame (a command, or the reader tabbing in) briefly puts focus on the link
//                        before its own focus move (measured in Chromium: the window's focus comes before the focusin of an
//                        element focused in the frame, so the link shows for an instant and the other element then holds focus).
//                      A click whose default is already prevented (a feature's own handler on the link, which runs
//                      first) is left alone, so a feature closes its own overlay or routes its own links there.
//
// Where a target goes (the reference's scrollIntoView with the stylesheet's scroll margins): an element with an id is
// scrolled into view by the browser, which applies the stylesheet's `[id]` (and `tr[id]`) scroll margin. A target with
// no id (a row or a rule, LD6) gets the margin it would have with one, computed here, and the window is scrolled
// (env.scrollTo): the `[id]` margin (`--bar-h` + ID_GAP), as the browser resolves it on the document's first heading
// (whatever unit the host gave `--bar-h`); for a table row, the bar's height that margin implies (never below 0) plus
// the table head's height (`--thead-h`, HEAD_GAP when unset), as `tr[id]`'s margin is; the bar's height there is the larger
// of that and the head's own computed `top` when it is a length (a root with no bar sticks it below Aa). With no heading, the bar's height
// is `--bar-h` read as a length in px (0 when it is not one).
//
// The position seam (`ctx.position`, for every feature):
//   position.keep(fn)  run `fn`, keeping the reader's place across what it changes: the block at the reading line
//                      is anchored before (`anchor()`, below) and brought back to the same offset after; at the top of
//                      the page (nothing above can move) nothing is anchored; while a pin holds, the pin is applied
//                      after instead; and for SMOOTH_MS after a smooth jump began nothing is anchored or restored,
//                      since a scroll made then would stop it halfway. A keep inside a keep only runs `fn`. Relayout
//                      runs inside it. A scroll position is whole pixels in an engine (WebKit drops the fraction it is
//                      asked for), so a restore can leave the block up to a pixel off; the next keep, when it anchors
//                      that block less than a pixel from that offset and the scroll position is unchanged since the last restore, aims at the
//                      same offset again, so a run of keeps never adds those fractions up.
//   position.holdBar() keep the phone bar shown for BAR_HOLD_MS (a jump just moved the page); position.barHeld()
//                      says whether that hold is still on (scroll.ts reads it).
// And, for the reading position (position.ts) and goToHash, through placeOf(ctx.nav):
//   anchor()           the reader's place: the first block hit at the reading line (the bar's bottom plus 12 px, then
//                      every 24 px down to 240 px, a third into the reading column, at most 240 px in): an element the
//                      document had when the instance started that carries a `data-line`, or one with a document id,
//                      as { line: its data-line or its id, offset: its top in the viewport, y: the scroll position };
//                      { line: null, offset: 0, y } when no block is hit but the reading band (the 240 px probed) crosses
//                      the root's box (or the page has no layout); null when none is hit at the very top, or when the
//                      band misses the root: with two roots in one window, the one the reader is not in keeps no place
//                      (its position is deleted, and its keep() restores nothing) rather than the other root's scroll
//                      position. A keep() of a root above the one being read still moves that one's text: an instance
//                      anchors only its own blocks.
//   restore(a)         back to an anchor: its block at the same offset when the block is shown, else the scroll
//                      position `y`. At once.
//   pin(apply)         apply now, and again after every relayout (keep) and whenever the root's size changes, until
//                      the reader acts (a wheel, a touch, a key or a pointer press anywhere in the document, heard by
//                      four capture-phase listeners that are there only while a pin holds), another pin or jump
//                      replaces it, PIN_MS pass, or the instance is destroyed: while blocks above the target are
//                      measured, drawn or loaded, the reader stays on it. The reference held its pin for two frames once
//                      the page was ready, which this library has no gate for (LD5). The cost: every jump made at once
//                      (reduced motion, a far target, goToHash, a far `j` or `k`) holds for PIN_MS even on a page that
//                      settled long ago, and a scroll in that window that comes with none of those four events (a
//                      scrollbar dragged in a browser that sends no pointer event for it, a host's own scroll) is
//                      undone at the next relayout or size change. Nothing is applied after a destroy (reach checks
//                      live(); env.scrollTo does too).
//   barBottom()        the bottom of the bar in the viewport (0 without the bar, or with it hidden: `bar-hidden`).
//   reach(el, smooth)  bring `el` to the top of the reading area, as goTo does (no pin, no flash, no focus).
//   spot(el)           the place of `el` (above): what the landing at `initialHash` pin-reaches (it reveals `el`, then the place).
//   opening(el)        the landing at `initialHash` marks `el`, its place, with the flash of a jump (once; goTo and goToHash use the
//                      same one, below) and remembers it for goToHash's first jump (above).
// A `from` token is an anchor as JSON text: `{ "line", "offset", "y" }`. It is opaque to the host, and checked like a
// stored position (checkAnchor) when it comes back: an object with `line` null, a data-line (`12` or `12-14`) or an
// id of letters, digits, `_` and `-` (never a selector character) of at most TOKEN.line code units; `offset` and `y`
// finite, within TOKEN.coord, `y` not negative. The token itself is at most TOKEN.from code units. Anything else is no
// token.
//
// Import-inert: declarations only.
import type { Cancel, Env } from './env.js';
import type { Host } from './host.js';
import type { Journal } from './journal.js';
import type { IdIndex } from './registry.js';

/** How long a jump keeps the phone bar shown, in milliseconds (the reference's). */
export const BAR_HOLD_MS = 1600;

/** How long the flash class stays on a target, in milliseconds (the reference's; its animation takes 1.8 s). */
export const FLASH_MS = 1900;

/** The longest a pin holds, in milliseconds: as long as the reader's faces are waited for (relayout.ts). */
export const PIN_MS = 10_000;

/** How long a smooth jump is left to finish, in milliseconds: keep() restores no place meanwhile, which would stop it. */
export const SMOOTH_MS = 1000;

/** The stylesheet's gap between the bar and a target with an id: `[id] { scroll-margin-top: calc(var(--bar-h) + 14px) }`. */
export const ID_GAP = 14;

/** The table head's height a row's margin counts when `--thead-h` is unset: `tr[id]`'s `var(--thead-h, 40px)`. */
export const HEAD_GAP = 40;

/** The events that end a pin: the reader acting (the reference's). */
export const PIN_RELEASE = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

/** The bounds of a position token: its `line`, its text, and `offset` and `y`. */
export const TOKEN = { line: 1024, from: 4096, coord: 10_000_000 } as const;

/** How far down from the reading line a block is looked for, in px. */
const READING_BAND = 240;

/** How many of the document's first blocks the reading column is looked for in (a hidden meta line or front matter comes first). */
const COLUMN_SCAN = 16;

/**
 * What a token's `line` may hold: a block's data-line (`12-14`) or an id in render()'s heading and anchor alphabet,
 * letters, digits, `_` and `-`, so never a selector character.
 */
const LINE_OR_ID = /^[\p{L}\p{N}_-]+$/u;

/** The reader's place: a block's data-line or id, its top in the viewport, and the scroll position. */
export interface Anchor {
  readonly line: string | null;
  readonly offset: number;
  readonly y: number;
}

/** A stored position or a token's parse, checked (see the header): the anchor, or null for anything else. */
export function checkAnchor(v: unknown): Anchor | null {
  if (v === null || typeof v !== 'object') return null;
  const { line, offset, y } = v as Record<string, unknown>;
  if (line !== null && !(typeof line === 'string' && line.length <= TOKEN.line && LINE_OR_ID.test(line))) return null;
  // NaN and the infinities fail each bound
  if (typeof offset !== 'number' || !(Math.abs(offset) <= TOKEN.coord)) return null;
  if (typeof y !== 'number' || !(y >= 0 && y <= TOKEN.coord)) return null;
  return Object.freeze({ line, offset, y });
}

/** An anchor as a token's text; null for none. */
export function tokenOf(a: Anchor | null): string | null {
  return a === null ? null : JSON.stringify({ line: a.line, offset: a.offset, y: a.y });
}

/** A token's anchor: null for no token, and for anything not of the shape this library writes (whoever made it). */
export function parseToken(text: string | null): Anchor | null {
  if (text === null || text.length > TOKEN.from) return null;
  try {
    return checkAnchor(JSON.parse(text));
  } catch {
    return null;
  }
}

export interface GoToHow {
  /** A new entry in the host's history (true), or a replaced one (false). Default true. */
  readonly push?: boolean;
  /** Move the focus to the target. Default true. */
  readonly focus?: boolean;
  /** Flash the target. Default true. */
  readonly flash?: boolean;
}

export interface Nav {
  byId(id: string): Element | null;
  idOf(el: Element): string | null;
  goTo(el: Element, how?: GoToHow): void;
  /** The host's history moved here: back to `from`'s place, else to `id`, else (null) to the top. */
  goToHash(id: string | null, from: string | null, how?: { readonly holdBar?: boolean }): void;
}

export interface Position {
  /** Run `fn`, keeping the reader's place across what it changes; answers what `fn` answers. */
  keep<T>(fn: () => T): T;
  /** Keep the bar shown for BAR_HOLD_MS. */
  holdBar(): void;
  /** Whether the bar is held now. */
  barHeld(): boolean;
}

/** The reading position's own calls (see the header), for position.ts and goToHash. */
export interface Place {
  anchor(): Anchor | null;
  restore(a: Anchor): void;
  pin(apply: () => void): void;
  barBottom(): number;
  reach(el: Element, smooth: boolean): void;
  /** The place of `el` (see the header): its heading for a comment anchor under one, else as the header says; `el` itself for any other. */
  spot(el: Element): Element;
  /**
   * The landing at `initialHash` marks `el`, its place, with the flash of a jump (the class `flash`, off after FLASH_MS) and
   * remembers it: the host's first goToHash to this place is the opening repeated and marks nothing (see the header).
   * Takes no focus, tells no host.
   */
  opening(el: Element): void;
}

/** Each instance's place, by its navigation. */
let places: WeakMap<Nav, Place> | undefined;

/** The place of an instance, by its `ctx.nav`. Throws for a navigation createNavigation did not make. */
export function placeOf(nav: Nav): Place {
  const place = places?.get(nav);
  if (place === undefined) throw new Error('docreader: placeOf takes the navigation of an instance');
  return place;
}

/** What createNavigation answers: the navigation of one instance, and its position seam. */
export interface Navigation {
  readonly nav: Nav;
  readonly position: Position;
}

/**
 * The position seam of an instance's navigation (Task 7b's name for it): what the lifecycle puts on `ctx.position`
 * and gives relayout, taken here so that a wrapper of the seam (a test that watches keep()) has one call to wrap.
 */
export function createPosition(navigation: Navigation): Position {
  return navigation.position;
}

export interface NavArgs {
  readonly root: HTMLElement;
  readonly journal: Journal;
  readonly host: Host;
  readonly env: Env;
  readonly index: IdIndex;
  readonly reveal: (el: Element) => void;
  readonly live: () => boolean;
  readonly operate: <T>(fn: () => T) => T | undefined;
  /** The bar (`slots.bar`), or null without chrome.bar. */
  readonly bar: HTMLElement | null;
  /** The bar's "Skip to the text" link (`slots.skip`), or null without one: a click on it is a reader's jump, which spends the opening's memory (wave 129). */
  readonly skip: Element | null;
}

/** `href` after its `#`, decoded; as written when it does not decode. */
function hashId(href: string): string {
  const raw = href.slice(1);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * True for an element that takes focus without a tabindex of the library's (the skip link uses it too, bar.ts): a control, an
 * element with a tabindex, and the first `summary` of a `details`, which a browser focuses as a control (a tabindex of -1 on it would
 * take it out of the tab order).
 */
export function focusable(el: Element): boolean {
  return el.matches('a[href], button, input, select, textarea, [tabindex], details > summary:first-of-type');
}

/** A computed length in px (`12px`, `-3.5px`), or null for anything else. */
function px(value: string): number | null {
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(value);
  return m === null ? null : Number(m[1]);
}

/** True for a comment anchor: render()'s `<!-- id:X -->`, an empty `span.doc-anchor`. */
function isAnchor(el: Element): boolean {
  return el.localName === 'span' && el.classList.contains('doc-anchor');
}

/** The previous or next element sibling of `el` that is not a comment anchor. */
function beyondAnchors(el: Element, step: 'previousElementSibling' | 'nextElementSibling'): Element | null {
  let n = el[step];
  while (n !== null && isAnchor(n)) n = n[step];
  return n;
}

/**
 * The place of the comment anchor `a` (see the header): its heading, else its list item or quote, else the block after it; with nothing
 * after it, the block before it (in the root and in a container alike; not a `details` without `open`, nor an element with `hidden`),
 * else its container when that is not the instance's `root`, else itself.
 */
function anchorSpot(a: Element, root: Element): Element {
  const before = beyondAnchors(a, 'previousElementSibling');
  if (before !== null && /^h[1-6]$/.test(before.localName)) return before;
  const parent = a.parentElement;
  if (parent !== null && (parent.localName === 'li' || parent.localName === 'blockquote')) return parent;
  const after = beyondAnchors(a, 'nextElementSibling');
  if (after !== null) return after;
  if (before !== null && !(before.localName === 'details' && !before.hasAttribute('open')) && !before.hasAttribute('hidden')) return before;
  if (parent !== null && parent !== root) return parent;
  return a;
}

/** Navigation and the position seam of one instance: reads the document's ids and lines now, and listens for clicks on the root. */
export function createNavigation(args: NavArgs): Navigation {
  const { root, journal, host, env, index, reveal, live, operate, bar, skip } = args;
  const doc = root.ownerDocument;
  /** The document's ids and its blocks' lines, read once, before any chrome exists: the first element with each. */
  const ids = new Map<string, Element>();
  const lines = new Map<string, Element>();
  /** The place of each comment anchor the walk finds, decided here (see the header), before any chrome exists. */
  const spots = new Map<Element, Element>();
  for (const el of Array.from(root.querySelectorAll('[id], [data-line]'))) {
    if (!ids.has(el.id)) ids.set(el.id, el);
    const line = el.getAttribute('data-line');
    if (line !== null) lines.set(line, el); // a block inside one of the same lines (a quote's paragraph) wins
    if (isAnchor(el)) spots.set(el, anchorSpot(el, root));
  }

  /** The place of `el`: see the header. A place that left the root since is not one. */
  const spot = (el: Element): Element => {
    const at = spots.get(el);
    return at !== undefined && root.contains(at) ? at : el;
  };

  const byId = (id: string): Element | null => {
    if (id === '') return null;
    const el = ids.get(id);
    if (el !== undefined && root.contains(el)) return el;
    const entry = index.get(id);
    return entry !== undefined && root.contains(entry.target) ? entry.target : null;
  };

  /** `el`'s own id, when it is the document's element of that id. */
  const docId = (el: Element): string | null => (el.id !== '' && ids.get(el.id) === el ? el.id : null);

  const idOf = (el: Element): string | null => docId(el) ?? index.of(el)?.id ?? null;

  // ── the bar's hold
  let heldUntil = 0;
  const holdBar = (): void => {
    heldUntil = env.now() + BAR_HOLD_MS;
  };

  const barBottom = (): number => {
    if (bar === null || root.classList.contains('bar-hidden')) return 0;
    return Math.max(0, bar.getBoundingClientRect().bottom);
  };

  // ── where a target goes
  /** The scroll margin of a target with no id, as the stylesheet would give it one (see the header). */
  const marginOf = (el: Element): number => {
    /** The `[id]` margin, as the stylesheet resolves it on the document's first heading. */
    let idMargin: number | null = null;
    for (const [, h] of ids) {
      if (!/^h[1-6]$/.test(h.localName)) continue;
      idMargin = px(env.computed(h, 'scroll-margin-top')); // '' (no answer) for a heading no longer in the root
      break;
    }
    const barH = idMargin === null ? (px(env.computed(root, '--bar-h')) ?? 0) : Math.max(0, idMargin - ID_GAP);
    if (el.localName === 'tr') {
      // The head sticks at its own computed `top`, which is below Aa on a root with no bar (the stylesheet's floor): count it
      // there when it is a length and larger than the bar's height; `auto` (the head does not stick) leaves the bar's.
      const head = el.closest('table')?.querySelector('th') ?? null;
      const stuckAt = head === null ? null : px(env.computed(head, 'top'));
      return Math.max(barH, stuckAt ?? 0) + (px(env.computed(el, '--thead-h')) ?? HEAD_GAP);
    }
    return idMargin ?? barH + ID_GAP;
  };

  const reach = (el: Element, smooth: boolean): void => {
    // Not after a destroy (scrollIntoView is the browser's, not env's, and env's live() gate is not on it), and not to
    // an element that left the root since (a pin held on it).
    if (!live() || !root.contains(el)) return;
    const target = el as HTMLElement;
    if (el.hasAttribute('id')) {
      // The stylesheet's [id] margin applies; a browser without scrollIntoView skips it.
      if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
      return;
    }
    env.scrollTo(el.getBoundingClientRect().top + env.viewport().scrollY - marginOf(el), smooth);
  };

  // ── the reader's place
  /** The block a hit lies in: the nearest element from it up that the document had with a data-line or an id. */
  const blockAt = (hit: Element | null): { readonly el: Element; readonly line: string } | null => {
    for (let n = hit; n !== null; n = n.parentElement) {
      const line = n.getAttribute('data-line'); // both maps hold elements inside the root only
      if (line !== null && lines.get(line) === n) return { el: n, line };
      const id = docId(n);
      if (id !== null && LINE_OR_ID.test(id)) return { el: n, line: id }; // never a footnote reference's `fnref1:1`
    }
    return null;
  };

  /**
   * Where the reading line is read across: a third into the reading column, at most 240 px in (the reference's, whose
   * root was its column). The root owns a wider box (C43), so the column is the first of the document's blocks that
   * has a box (of the first COLUMN_SCAN), else the root.
   */
  const readingX = (w: number): number => {
    let r: DOMRect | null = null;
    let seen = 0;
    for (const [, b] of lines) {
      if (seen >= COLUMN_SCAN) break;
      seen += 1;
      const box = b.getBoundingClientRect();
      if (box.width > 0) {
        r = box;
        break;
      }
    }
    r ??= root.getBoundingClientRect();
    return Math.min(w - 4, Math.max(4, r.left + Math.min(240, r.width / 3)));
  };

  const anchor = (): Anchor | null => {
    const { w, scrollY } = env.viewport();
    const top = barBottom() + 12;
    const x = readingX(w);
    for (let dy = 0; dy < READING_BAND; dy += 24) {
      const b = blockAt(env.elementFromPoint(x, top + dy));
      if (b !== null) return Object.freeze({ line: b.line, offset: b.el.getBoundingClientRect().top, y: scrollY });
    }
    if (scrollY <= 0) return null;
    // No block hit: the scroll position is this root's place only while the reading band crosses the root. Another
    // root of the window may be what the reader is reading, and its place is not this one's. A root with no layout box
    // (no layout at all) is taken to.
    if (root.getClientRects().length > 0) {
      const r = root.getBoundingClientRect();
      if (r.top >= top + READING_BAND || r.bottom <= top) return null;
    }
    return Object.freeze({ line: null, offset: 0, y: scrollY });
  };

  /** Whether `el` is shown: nothing up to the root hides it, and in a laid-out page it has a box. */
  const shown = (el: Element): boolean => {
    for (let n: Element | null = el; n !== null && n !== root; n = n.parentElement) if (n.hasAttribute('hidden')) return false;
    return el.getClientRects().length > 0 || root.getClientRects().length === 0;
  };

  /** The block an anchor names: by its line, else by an id (the document's, or a defined ID). */
  const blockOf = (line: string): Element | null => {
    const el = lines.get(line);
    if (el !== undefined && root.contains(el)) return el;
    return byId(line);
  };

  const restore = (a: Anchor): void => {
    const el = a.line === null ? null : blockOf(a.line);
    if (el !== null && shown(el)) env.scrollTo(el.getBoundingClientRect().top + env.viewport().scrollY - a.offset);
    else env.scrollTo(a.y);
  };

  // ── the pin, and a smooth jump under way
  let pinned: (() => void) | null = null;
  /** Until when a smooth jump is left to finish (env.now()); a pin ends it. */
  let smoothUntil = 0;
  /** What ends the pin that holds: its listeners, its timer, its observer. */
  const ends: Cancel[] = [];
  const release = (): void => {
    pinned = null;
    for (const end of ends.splice(0)) end();
  };
  journal.defer(release);
  const hold = (): void => {
    try {
      pinned?.();
    } catch {
      release();
    }
  };
  /**
   * The reader acting ends the pin; heard in the capture phase, before any handler of the page. The four listeners are
   * on the document only while a pin holds (the reference's were always there): an instance with no pin adds no
   * keydown listener beside the keyboard layer's one per document (keys.ts), which the services' cases count. So they
   * are added by pin() and removed by release(), which journal.defer runs at teardown, rather than by journal.listen,
   * whose listeners last until teardown.
   */
  const onAct = (): void => {
    operate(release);
  };
  const pin = (apply: () => void): void => {
    release();
    if (!live()) return;
    smoothUntil = 0;
    pinned = apply;
    for (const type of PIN_RELEASE) doc.addEventListener(type, onAct, { capture: true, passive: true });
    ends.push(() => {
      for (const type of PIN_RELEASE) doc.removeEventListener(type, onAct, { capture: true });
    });
    ends.push(env.timeout(release, PIN_MS));
    const watch = env.observeResize(hold);
    if (watch !== null) {
      watch.observe(root);
      ends.push(watch.cancel);
    }
    hold();
  };

  // ── keep
  let keeping = 0;
  /** Where the last keep put its block: its line, the offset it aimed at, and the scroll position it left (aimed). */
  let aimed: Anchor | null = null;
  const keep = <T>(fn: () => T): T => {
    if (keeping > 0) return fn();
    let at = pinned !== null || env.now() < smoothUntil || env.viewport().scrollY < 1 ? null : anchor();
    // An engine keeps a scroll position in whole pixels (WebKit drops the fraction it is asked for), so a restore can
    // leave its block up to a pixel off the offset it aimed at. The next keep of that block, with the scroll position unchanged
    // since the last restore, aims at the same offset again rather than at where the block was left, so those fractions never add up
    // across a run of keeps (fix round FR1, F1: seven kept changes moved the reading line 2.78 px on WebKit).
    if (at !== null && aimed !== null && at.line === aimed.line && at.y === aimed.y && Math.abs(at.offset - aimed.offset) < 1) {
      at = Object.freeze({ line: at.line, offset: aimed.offset, y: at.y });
    }
    keeping += 1;
    try {
      return fn();
    } finally {
      keeping -= 1;
      // After a destroy `fn` asked for (its teardown waits for the operation), neither scrolls: reach and env.scrollTo
      // check live().
      if (pinned !== null) hold();
      else if (at !== null) {
        restore(at);
        aimed = Object.freeze({ line: at.line, offset: at.offset, y: env.viewport().scrollY });
      }
    }
  };

  // ── the flash
  /** The flashes of this instance that are on: the element's timer, which takes the class off at FLASH_MS (and leaves this map). */
  const flashes = new Map<Element, Cancel>();
  /** The place the landing at `initialHash` marked, until a jump of the host's or an in-frame one spends it (see the header). */
  let opened: Element | null = null;
  journal.defer(() => {
    opened = null; // releases the element; after a destroy goToHash does nothing anyway
  });
  // The "Skip to the text" link moves the reader without going through goTo (the bar's own listener scrolls and focuses; a layout's
  // adds the title): this one listener is the navigation's, so the link spends the memory in every layout, and does nothing else.
  if (skip !== null) {
    journal.listen(skip, 'click', () => {
      opened = null;
    });
  }
  /** Flash `el`: the class `flash`, taken off after FLASH_MS. A flash that is on starts again. */
  const flash = (el: Element): void => {
    flashes.get(el)?.();
    journal.toggleClass(el, 'flash', false);
    void (el as HTMLElement).offsetWidth; // a style recalc between the two, so the animation starts again
    journal.toggleClass(el, 'flash', true);
    flashes.set(
      el,
      env.timeout(() => {
        flashes.delete(el);
        journal.toggleClass(el, 'flash', false);
      }, FLASH_MS),
    );
  };

  /** Bring `el` to the top: smoothly, or at once and pinned there. */
  const jump = (el: Element, smooth: boolean): void => {
    if (smooth) {
      release();
      smoothUntil = env.now() + SMOOTH_MS;
      reach(el, true);
    } else {
      pin(() => {
        reach(el, false);
      });
    }
  };

  const goTo = (el: Element, how: GoToHow = {}): void => {
    if (!root.contains(el)) return;
    opened = null; // an in-frame jump: the opening's memory is spent
    const push = how.push ?? true;
    const focus = how.focus ?? true;
    const id = idOf(el); // of `el` itself: what the host hears is the id as written, not the place's
    const at = spot(el);
    // The place being left, measured before anything moves; only for a host that hears it.
    const from = id !== null && host.present.has('onHash') ? tokenOf(anchor()) : null;
    reveal(el); // does nothing once the instance is not live
    if (at !== el) reveal(at); // so neither does this, after a revealer that destroyed it
    if (!live()) return; // destroyed before, or by a revealer (which may call the host)
    holdBar();
    const far = Math.abs(at.getBoundingClientRect().top) > env.viewport().h * 2;
    jump(at, !(env.reducedMotion() || far));
    if (how.flash ?? true) flash(at);
    if (focus) {
      if (!focusable(at)) journal.setAttribute(at, 'tabindex', '-1');
      (at as HTMLElement).focus({ preventScroll: true });
    }
    if (id !== null) host.onHash(id, { push, from });
  };

  const goToHash = (id: string | null, from: string | null, how?: { readonly holdBar?: boolean }): void => {
    const first = opened; // the host's first jump, whatever it does, spends the opening's memory
    opened = null;
    const hold = how?.holdBar !== false; // the host's jump holds the phone bar unless it says it does not
    const back = parseToken(from);
    if (back !== null) {
      if (hold) holdBar();
      pin(() => {
        restore(back);
      });
      return;
    }
    if (id === null || id === '') {
      release();
      smoothUntil = 0;
      env.scrollTo(0);
      return;
    }
    const named = byId(id);
    if (named === null) return;
    const target = spot(named);
    reveal(named);
    if (target !== named) reveal(target); // does nothing once the instance is not live
    if (!live()) return;
    if (hold) holdBar();
    jump(target, false);
    if (target !== first) flash(target); // the opening's place, jumped to first: the opening repeated, marked once already
  };

  // ── focus back on a link the host took
  /** The link a keyboard activation handed to the host, until focus comes back to the window or something takes focus. */
  let held: Element | null = null;
  /** What ends the memory: its two document listeners and the window's focus subscription. */
  const heldEnds: Cancel[] = [];
  const forget = (): void => {
    held = null;
    for (const end of heldEnds.splice(0)) end();
  };
  journal.defer(forget);
  /** Anything that takes focus or the pointer in the document forgets the link (a focusin on the link itself does not). */
  const onTook = (event: Event): void => {
    if (event.type === 'focusin' && event.target === held) return;
    operate(forget);
  };
  /**
   * Remember `a`, which held focus when a keyboard activation went to the host's onLink. The two listeners are on the document
   * (capture, before any handler of the page) only while a link is remembered, as the pin's are: an instance with none adds
   * nothing there. The window's next focus spends it, once: the link is focused again, without scrolling, when it is still in the
   * root and the document's active element is the body (or none; read by its name: the walls leave the page's body to the host), as a host's give-back to the frame leaves it after the sheet
   * the host raised took the focus off the link.
   */
  const remember = (a: Element): void => {
    forget();
    if (!live()) return;
    held = a;
    for (const type of ['focusin', 'pointerdown']) doc.addEventListener(type, onTook, { capture: true, passive: true });
    heldEnds.push(() => {
      for (const type of ['focusin', 'pointerdown']) doc.removeEventListener(type, onTook, { capture: true });
    });
    heldEnds.push(
      env.onFocus(() => {
        const link = held;
        forget(); // spent by the first window focus, whatever it finds
        const at = doc.activeElement;
        if (link !== null && root.contains(link) && (at === null || at.localName === 'body')) (link as HTMLElement).focus({ preventScroll: true });
      }),
    );
  };

  journal.listen(root, 'click', (event) => {
    const e = event as MouseEvent;
    if (e.defaultPrevented || e.button !== 0) return;
    const a = (e.target as Element).closest('a[href]');
    if (a === null || !root.contains(a)) return;
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#') && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) {
      const target = byId(hashId(href));
      if (target !== null) {
        e.preventDefault();
        goTo(target, { push: true });
        return;
      }
    }
    if (!host.present.has('onLink')) return;
    e.preventDefault();
    if (e.detail === 0 && doc.activeElement === a) remember(a); // a keyboard activation of the link that held focus
    host.onLink(href, { newTab: e.ctrlKey || e.metaKey || e.shiftKey });
  });

  const position: Position = Object.freeze({
    keep,
    holdBar,
    barHeld: (): boolean => env.now() < heldUntil,
  });
  const nav: Nav = Object.freeze({ byId, idOf, goTo, goToHash });
  const opening = (el: Element): void => {
    flash(el);
    opened = el;
  };
  (places ??= new WeakMap()).set(nav, Object.freeze({ anchor, restore, pin, barBottom, reach, spot, opening }));
  return Object.freeze({ nav, position });
}
