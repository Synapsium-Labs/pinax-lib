// The place a reader arrives at, in a real browser (docserver wave 127, part 2): a comment anchor (`<!-- id:X -->`,
// an empty span) written under a heading names that heading's place. What jsdom cannot show is where the heading
// ends up on the page: a document of `## Goal n` headings, each followed by an anchor `g-n`, is opened (a) at
// initialHash `g-20`, (b) by the browser's own scrollIntoView() on the anchor element, with no call into the library,
// and (c) by a click on an in-document link `[x](#g-20)`. In each the heading's top must be at or below the bottom of
// the bar and not far below it, at a desk width (1280 x 800) and at a phone width (390 x 844), default layout.
//
// (a) and (c) go through the library (the landing and goTo, which use the heading as the place); (b) is the stylesheet's
// scroll margin on an anchor that follows a heading, with or without the library's chrome between them.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { closeBrowsers, describeBrowsers, openDoc } from './harness.js';

/** 30 sections, each a heading, its comment anchor, and two paragraphs; a link to goal 20 in the first. */
function goalsDoc(): string {
  const out = ['# Goals', '', '**Spec** · 2026-10-20 · Status: Draft', ''];
  for (let n = 1; n <= 30; n += 1) {
    out.push(`## Goal ${String(n)}`, '', `<!-- id:g-${String(n)} -->`, '');
    if (n === 1) out.push('Jump to [x](#g-20) from here.', '');
    for (let k = 1; k <= 2; k += 1) {
      out.push(`Paragraph ${String(k)} of goal ${String(n)}: a sentence of filler that wraps across the reading column so that each section takes room on the page, and then some more words.`, '');
    }
  }
  return out.join('\n');
}

const DOC = goalsDoc();

/** One heading of each level 1 to 6, each followed by its anchor `lv-n` and filler, twice over; filler before and after so that each can reach the top. */
function levelsDoc(): string {
  const filler = (what: string): string[] =>
    Array.from({ length: 14 }, (_, k) => `Paragraph ${String(k + 1)} ${what}: a sentence of filler that wraps across the reading column so that the page has room, and then some more words.\n`);
  const out = ['# The title of the document', '', ...filler('before'), ''];
  for (let round = 0; round < 2; round += 1) {
    for (let level = 1; level <= 6; level += 1) {
      const n = round * 6 + level;
      out.push(`${'#'.repeat(level)} Level ${String(n)}`, '', `<!-- id:lv-${String(n)} -->`, '');
      for (let k = 1; k <= 3; k += 1) out.push(`Paragraph ${String(k)} of level ${String(n)}: a sentence of filler that wraps across the reading column so that each block takes room on the page, and then some more words.`, '');
    }
  }
  out.push(...filler('after'));
  return out.join('\n');
}

const SIZES = [
  { name: 'desk', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
] as const;

/** The most the heading's top may lie below the bar's bottom, in px: the stylesheet's own 14 px gap, and a little room. */
const GAP_MAX = 14 + 6;

afterAll(closeBrowsers);

/** The heading's top and the bar's bottom when shown (0 at a width with no bar), in the viewport, and the scroll position. */
function measure(page: Page): Promise<{ heading: number; bar: number; scrollY: number }> {
  return page.evaluate(() => {
    const root = document.querySelector('main[data-harness-root]') as HTMLElement;
    const heading = Array.from(root.querySelectorAll('h2')).find((h) => h.id === 'goal-20') as Element;
    // The bar is the visible strip (`.topbar-inner`, 48 px, sticky at the top); `.topbar` around it also holds transparent
    // room below. Its bottom is where it stands when shown, whether or not it has slid away after the scroll: a reader who
    // scrolls up brings it back over the heading. 0 when this width has no bar.
    const bar = root.querySelector('.topbar-inner') as HTMLElement | null;
    const bottom = bar === null || bar.getClientRects().length === 0 ? 0 : bar.offsetHeight;
    return { heading: heading.getBoundingClientRect().top, bar: bottom, scrollY: window.scrollY };
  });
}

/** Two frames and a settle in the page, and the bar's own transition (it slides away or back after a scroll) finished. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((r) => {
        const done = (): void => {
          if (document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running')) setTimeout(done, 50);
          else r();
        };
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 100)));
      }),
  );
}

/** Where the heading must be: at or below the bar's bottom (half a pixel of rounding), and within GAP_MAX of it. */
function expectBelowBar(m: { heading: number; bar: number }): void {
  expect(m.heading).toBeGreaterThanOrEqual(m.bar - 0.5);
  expect(m.heading).toBeLessThanOrEqual(m.bar + GAP_MAX);
}

/** The record of this run's numbers; a probe replaces it to print them. */
const record = (_label: string, _m: unknown): void => undefined;

describeBrowsers((browser) => {
  for (const size of SIZES) {
    const viewport = { width: size.width, height: size.height };

    for (const font of ['serif', 'sans'] as const) {
      it(`${size.name}, ${font}: for a heading of every level, scrollIntoView() on its anchor leaves the heading at the bar's bottom and the stylesheet's gap`, async () => {
        const doc = await openDoc(levelsDoc(), {}, { browser, viewport, csp: 'strict' });
        try {
          if (font === 'sans') await doc.page.evaluate(() => document.querySelector('main[data-harness-root]')?.setAttribute('data-font', 'sans'));
          const tops = await doc.page.evaluate(() => {
            const root = document.querySelector('main[data-harness-root]') as HTMLElement;
            const gap = 14; // the stylesheet's `[id]` gap below the bar
            const bar = (root.querySelector('.topbar-inner') as HTMLElement | null)?.offsetHeight ?? 0;
            const out: { level: number; off: number }[] = [];
            for (let n = 1; n <= 12; n += 1) {
              const anchor = document.getElementById(`lv-${String(n)}`) as HTMLElement;
              let heading = anchor.previousElementSibling as HTMLElement; // with or without a fold note between
              if (heading.hasAttribute('data-docreader-chrome')) heading = heading.previousElementSibling as HTMLElement;
              if (!/^H[1-6]$/.test(heading.tagName)) throw new Error('no heading before the anchor');
              anchor.scrollIntoView({ block: 'start', behavior: 'instant' });
              out.push({ level: Number(heading.tagName.slice(1)), off: heading.getBoundingClientRect().top - (bar + gap) });
            }
            return out;
          });
          record(`${size.name} ${font} levels`, tops);
          // The rule is exact for a one-line heading (the library's own); a pixel of rounding allowed.
          for (const t of tops) expect(Math.abs(t.off), `level ${String(t.level)}`).toBeLessThanOrEqual(1.5);
        } finally {
          await doc.close();
        }
      });
    }

    it(`${size.name}: opening at the anchor g-20 (initialHash) puts the heading goal-20 at or just below the bar`, async () => {
      const doc = await openDoc(DOC, { initialHash: 'g-20' }, { browser, viewport, csp: 'strict' });
      try {
        await settle(doc.page);
        const m = await measure(doc.page);
        record(`${size.name} initialHash`, m);
        expect(m.scrollY).toBeGreaterThan(1000);
        expectBelowBar(m);
      } finally {
        await doc.close();
      }
    });

    it(`${size.name}: in the live document, the browser's own scrollIntoView() on the anchor leaves the heading at or below the bar, within a bound`, async () => {
      const doc = await openDoc(DOC, {}, { browser, viewport, csp: 'strict' });
      try {
        await doc.page.evaluate(() => {
          const root = document.querySelector('main[data-harness-root]') as HTMLElement;
          const anchor = Array.from(root.querySelectorAll('span.doc-anchor')).find((a) => a.id === 'g-20') as HTMLElement;
          // the live document: a control of the library (a fold note) stands between the heading and its anchor
          if (anchor.previousElementSibling?.hasAttribute('data-docreader-chrome') !== true) throw new Error('no control between the heading and its anchor');
          anchor.scrollIntoView({ block: 'start', behavior: 'instant' });
        });
        await settle(doc.page);
        const m = await measure(doc.page);
        record(`${size.name} scrollIntoView`, m);
        expectBelowBar(m);
      } finally {
        await doc.close();
      }
    });

    it(`${size.name}: with no control between the heading and its anchor, scrollIntoView() on the anchor lands the same`, async () => {
      const doc = await openDoc(DOC, {}, { browser, viewport, csp: 'strict' });
      try {
        await doc.page.evaluate(() => {
          const root = document.querySelector('main[data-harness-root]') as HTMLElement;
          const anchor = Array.from(root.querySelectorAll('span.doc-anchor')).find((a) => a.id === 'g-20') as HTMLElement;
          anchor.previousElementSibling?.remove(); // the fold note, a control of the library
          if (anchor.previousElementSibling?.localName !== 'h2') throw new Error('the anchor does not directly follow its heading');
          anchor.scrollIntoView({ block: 'start', behavior: 'instant' });
        });
        await settle(doc.page);
        const m = await measure(doc.page);
        record(`${size.name} scrollIntoView, directly after`, m);
        expectBelowBar(m);
      } finally {
        await doc.close();
      }
    });

    it(`${size.name}: an in-document link [x](#g-20) lands the heading at or below the bar`, async () => {
      const doc = await openDoc(DOC, {}, { browser, viewport, csp: 'strict' });
      try {
        await doc.page.evaluate(() => {
          (document.querySelector('main[data-harness-root] a[href="#g-20"]') as HTMLElement).click();
        });
        await doc.page.waitForTimeout(1500); // a smooth scroll, if it was one
        await settle(doc.page);
        const m = await measure(doc.page);
        record(`${size.name} link click`, m);
        expectBelowBar(m);
      } finally {
        await doc.close();
      }
    });
  }
});

// ── runs of anchors, and numbered sections (fix round)

/** Filler paragraphs, so that a page has room above and below what a case scrolls to. */
const filler = (what: string, count = 14): string[] =>
  Array.from({ length: count }, (_, k) => `Paragraph ${String(k + 1)} ${what}: a sentence of filler that wraps across the reading column so that the page has room, and then some more words.\n`);

/**
 * Sections of one heading each followed by a run of three anchors `ra-n`, `rb-n`, `rc-n` (h2, with the library's fold note
 * between; h3, directly) and then a paragraph and a lone anchor `lone-n`, which must keep the plain `[id]` margin.
 */
function runsDoc(): string {
  const out = ['# The title of the document', '', '**Spec** · 2026-10-20 · Status: Draft', '', ...filler('before')];
  for (let n = 1; n <= 4; n += 1) {
    out.push(`## Run ${String(n)}`, '', `<!-- id:ra-${String(n)} -->`, '', `<!-- id:rb-${String(n)} -->`, '', `<!-- id:rc-${String(n)} -->`, '', ...filler(`of run ${String(n)}`, 2));
    out.push(`<!-- id:lone-${String(n)} -->`, '', ...filler(`after the lone anchor ${String(n)}`, 2));
    out.push(`### Sub ${String(n)}`, '', `<!-- id:sa-${String(n)} -->`, '', `<!-- id:sb-${String(n)} -->`, '', `<!-- id:sc-${String(n)} -->`, '', ...filler(`of sub ${String(n)}`, 2));
  }
  out.push(...filler('after'));
  return out.join('\n');
}

/** Numbered sections `## n. Name` (the library hangs the number in the margin, or sets it on its own line when narrow). */
function numberedDoc(): string {
  const out = ['# The title of the document', '', '**Spec** · 2026-10-20 · Status: Draft', '', ...filler('before')];
  for (let n = 1; n <= 6; n += 1) out.push(`## ${String(n)}. Section ${String(n)}`, '', `<!-- id:na-${String(n)} -->`, '', ...filler(`of section ${String(n)}`, 3));
  out.push(...filler('after'));
  return out.join('\n');
}

/** For each anchor id: scroll it into view (the browser's own), and read where its heading's top lands against the bar and the gap. */
function offsetsOf(page: Page, ids: readonly string[]): Promise<{ id: string; level: number; off: number }[]> {
  return page.evaluate((list) => {
    const root = document.querySelector('main[data-harness-root]') as HTMLElement;
    const bar = (root.querySelector('.topbar-inner') as HTMLElement | null)?.offsetHeight ?? 0;
    return list.map((id) => {
      const anchor = document.getElementById(id) as HTMLElement;
      let heading = anchor.previousElementSibling as HTMLElement | null;
      while (heading !== null && (heading.classList.contains('doc-anchor') || heading.hasAttribute('data-docreader-chrome'))) heading = heading.previousElementSibling as HTMLElement | null;
      if (heading === null || !/^H[1-6]$/.test(heading.tagName)) throw new Error(`no heading before ${id}`);
      anchor.scrollIntoView({ block: 'start', behavior: 'instant' });
      return { id, level: Number(heading.tagName.slice(1)), off: heading.getBoundingClientRect().top - (bar + 14) };
    });
  }, ids);
}

describeBrowsers((browser) => {
  const RUN_SIZES = [
    { name: 'desk', width: 1280, height: 800, wide: false },
    { name: 'phone', width: 390, height: 844, wide: false },
    { name: '800 wide', width: 800, height: 800, wide: false },
    { name: '1000 wide (data-width)', width: 1000, height: 800, wide: true },
  ] as const;
  for (const size of RUN_SIZES) {
    it(`${size.name}: the first three anchors of a run under a heading land the heading, with and without a fold note between; a lone anchor later keeps the plain margin`, async () => {
      const doc = await openDoc(runsDoc(), {}, { browser, viewport: { width: size.width, height: size.height }, csp: 'strict' });
      try {
        if (size.wide) await doc.page.evaluate(() => document.querySelector('main[data-harness-root]')?.setAttribute('data-width', 'wide'));
        const ids: string[] = [];
        for (let n = 1; n <= 4; n += 1) ids.push(`ra-${String(n)}`, `rb-${String(n)}`, `rc-${String(n)}`, `sa-${String(n)}`, `sb-${String(n)}`, `sc-${String(n)}`);
        const live = await offsetsOf(doc.page, ids);
        record(`${size.name} runs`, live);
        for (const t of live) expect(Math.abs(t.off), `${t.id}, with the fold note`).toBeLessThanOrEqual(1.5);
        // the same with no control of the library between a heading and its anchors (the fold notes taken out)
        await doc.page.evaluate(() => {
          for (const note of Array.from(document.querySelectorAll('main[data-harness-root] > .fold-note'))) note.remove();
        });
        const direct = await offsetsOf(doc.page, ids);
        record(`${size.name} runs, directly`, direct);
        for (const t of direct) expect(Math.abs(t.off), `${t.id}, directly`).toBeLessThanOrEqual(1.5);
        // a lone anchor, later in the same section, is not the heading's: it lands itself at the plain margin
        const lone = await doc.page.evaluate(() => {
          const root = document.querySelector('main[data-harness-root]') as HTMLElement;
          const bar = (root.querySelector('.topbar-inner') as HTMLElement | null)?.offsetHeight ?? 0;
          const a = document.getElementById('lone-2') as HTMLElement;
          a.scrollIntoView({ block: 'start', behavior: 'instant' });
          return a.getBoundingClientRect().top - (bar + 14);
        });
        expect(Math.abs(lone)).toBeLessThanOrEqual(1.5);
      } finally {
        await doc.close();
      }
    });
  }

  // Where the number of a numbered section sits on a line of its own (below 900 px; below 1020 px with data-width="wide"),
  // the heading is one line taller, which the margin counts; where it hangs in the margin, it is not.
  const NUMBERED = [
    { name: '390 serif', width: 390, height: 844, wide: false, font: 'serif', block: true },
    { name: '390 sans', width: 390, height: 844, wide: false, font: 'sans', block: true },
    { name: '800 serif', width: 800, height: 800, wide: false, font: 'serif', block: true },
    { name: '800 sans', width: 800, height: 800, wide: false, font: 'sans', block: true },
    { name: '1000 wide serif', width: 1000, height: 800, wide: true, font: 'serif', block: true },
    { name: '1000 wide sans', width: 1000, height: 800, wide: true, font: 'sans', block: true },
    { name: '600 wide serif', width: 600, height: 800, wide: true, font: 'serif', block: true },
    { name: '1000 serif (hanging)', width: 1000, height: 800, wide: false, font: 'serif', block: false },
    { name: '1280 wide serif (hanging)', width: 1280, height: 800, wide: true, font: 'serif', block: false },
  ] as const;
  for (const c of NUMBERED) {
    it(`a numbered section at ${c.name}: scrollIntoView() on its anchor lands the heading at the bar's bottom and the gap`, async () => {
      const doc = await openDoc(numberedDoc(), {}, { browser, viewport: { width: c.width, height: c.height }, csp: 'strict' });
      try {
        await doc.page.evaluate(
          ({ wide, font }) => {
            const root = document.querySelector('main[data-harness-root]') as HTMLElement;
            if (font === 'sans') root.setAttribute('data-font', 'sans');
            if (wide) root.setAttribute('data-width', 'wide');
          },
          { wide: c.wide, font: c.font },
        );
        const position = await doc.page.evaluate(() => getComputedStyle(document.querySelector('main[data-harness-root] h2 > .sec-no') as Element).position);
        expect(position === 'static', 'the number is on its own line (not hanging) only where the stylesheet says').toBe(c.block);
        const seen = await offsetsOf(doc.page, ['na-2', 'na-3', 'na-4', 'na-5']);
        record(`${c.name} numbered`, seen);
        for (const t of seen) expect(Math.abs(t.off), `${t.id} at ${c.name}`).toBeLessThanOrEqual(1.5);
      } finally {
        await doc.close();
      }
    });
  }
});

// ── the mark at the opening hash (wave 127, part 1)
//
// A page opened with `initialHash` shows the heading's mark at once and not two seconds later; and a `goto` command sent
// shortly after the opening (what a host does at the frame's ready) to the same place does not start the mark again: one
// class addition on the heading, gone FLASH_MS after it came. The public entry is bundled on its own and evaluated in the
// page after it loaded (as nav.test.ts does), so the mark is observed from the first moment of enhance().

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const ENTRY = [
  "import { enhance, runEnhancementCommand } from './src/enhance/index.ts';",
  '(window as unknown as { __mark: unknown }).__mark = { enhance, runEnhancementCommand };',
].join('\n');
let script = '';
beforeAll(async () => {
  const r = await build({
    stdin: { contents: ENTRY, resolveDir: ROOT, sourcefile: 'mark-entry.ts', loader: 'ts' },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'silent',
  });
  script = r.outputFiles[0]?.text ?? '';
});

interface MarkWin {
  __mark: { enhance(root: HTMLElement, options?: unknown): Promise<void>; runEnhancementCommand(root: HTMLElement, name: string, args?: { id: string }): boolean };
}

describeBrowsers((browser) => {
  it('opening at initialHash goal-20 shows the mark (a background that is not transparent) at once, and none after the flash is over', async () => {
    const doc = await openDoc(DOC, {}, { browser, viewport: { width: 1280, height: 800 }, csp: 'strict', enhance: false });
    try {
      await doc.page.evaluate(script);
      const first = await doc.page.evaluate(async () => {
        const root = document.querySelector('main[data-harness-root]') as HTMLElement;
        await (window as unknown as MarkWin).__mark.enhance(root, { initialHash: 'goal-20' });
        const h = document.getElementById('goal-20') as HTMLElement;
        return { cls: h.classList.contains('flash'), bg: getComputedStyle(h).backgroundColor };
      });
      record('opening mark', first);
      expect(first.cls).toBe(true);
      expect(first.bg).not.toBe('rgba(0, 0, 0, 0)');
      expect(first.bg).not.toBe('transparent');
      await doc.page.waitForTimeout(2300);
      const later = await doc.page.evaluate(() => {
        const h = document.getElementById('goal-20') as HTMLElement;
        return { cls: h.classList.contains('flash'), bg: getComputedStyle(h).backgroundColor };
      });
      record('after the flash', later);
      expect(later.cls).toBe(false);
      expect(later.bg === 'rgba(0, 0, 0, 0)' || later.bg === 'transparent').toBe(true);
    } finally {
      await doc.close();
    }
  });

  // The goto comes early (100 ms: a restart at once) and late in the mark (1200 ms: a restart, or an opening's timer cancelled and
  // armed again from the goto without a write of the class, ends the mark FLASH_MS after the goto, about 3100 ms after it came).
  for (const at of [100, 1200]) {
    it(`a goto to the same place ${String(at)} ms after the opening writes the class once on and once off, and the mark ends FLASH_MS after it came, not after the goto`, async () => {
      const doc = await openDoc(DOC, {}, { browser, viewport: { width: 1280, height: 800 }, csp: 'strict', enhance: false });
      try {
        await doc.page.evaluate(script);
        const r = await doc.page.evaluate(async (wait) => {
          const w = window as unknown as MarkWin;
          const root = document.querySelector('main[data-harness-root]') as HTMLElement;
          const h = document.getElementById('goal-20') as HTMLElement;
          // every write of the class attribute, with the class as it was before it
          const log: { t: number; before: string }[] = [];
          new MutationObserver((records) => {
            for (const rec of records) log.push({ t: performance.now(), before: rec.oldValue ?? '' });
          }).observe(h, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
          await w.__mark.enhance(root, { initialHash: 'goal-20' });
          await new Promise((res) => setTimeout(res, wait));
          const accepted = w.__mark.runEnhancementCommand(root, 'goto', { id: 'goal-20' });
          await new Promise((res) => setTimeout(res, 2600)); // past an end that came FLASH_MS after the goto, whenever it was sent
          return { log, accepted };
        }, at);
        record(`goto at ${String(at)} ms`, r);
        expect(r.accepted).toBe(true);
        // one write that adds the class and one that takes it off: a goto that restarted the flash would write it off and on again
        expect(r.log.map((x) => x.before.includes('flash'))).toEqual([false, true]);
        const [on, off] = r.log;
        if (on === undefined || off === undefined) throw new Error('the class was not written twice');
        // Measured (3 runs each, goto at 100 and at 1200 ms): Chromium 1899.3 to 1899.7 ms, WebKit 1899 to 1900 ms. A timer armed
        // again by the goto ends the mark about 3100 ms after it came (at 1200 ms), so the upper bound, 400 ms over the measure, is
        // a long way under it; a timer fires no earlier than its delay, and the lower bound leaves 100 ms for the clocks' difference.
        expect(off.t - on.t).toBeGreaterThanOrEqual(1800);
        expect(off.t - on.t).toBeLessThanOrEqual(2300);
      } finally {
        await doc.close();
      }
    });
  }
});

// ── the mark under reduced motion (wave 127, part 3)
//
// The flash is an animation, and the reduce block of the stylesheet switches every animation off, so the mark showed
// nothing. Under `prefers-reduced-motion: reduce` it is a static tint for as long as the class `flash` is on: the flash's
// own colour (`--accent-soft`) as the ground, and for a block the 8 px ring of the same colour; the cell form (ground
// only) for a table row, a changed block and a deleted one. An animation beats every normal declaration but not an
// `!important` one, so the grounds that are `!important` (a changed block, a changed row, a table's cells, and the
// rest) must lose to it by weight: each kind is measured here, in every layout.

const MD = [
  '# Reduced motion',
  '',
  '**Spec** · 2026-10-20 · Status: Draft',
  '',
  '## Heading one',
  '',
  'Paragraph one of the document.',
  '',
  'Paragraph two, to be a changed block.',
  '',
  'Paragraph three, to be a deleted block.',
  '',
  'Paragraph four, a rule with a risk.',
  '',
  'Paragraph five, a rule that needs attention.',
  '',
  'Paragraph six, a callout that waits.',
  '',
  '- List item one',
  '- List item two',
  '',
  '> [!WARNING]',
  '> A warning.',
  '',
  '> [!CAUTION]',
  '> A caution.',
  '',
  '```text',
  'a block of code',
  '```',
  '',
  '    bare plain code',
  '',
  'Interlude one.',
  '',
  '    bare changed code',
  '',
  'Interlude two.',
  '',
  '    bare deleted code',
  '',
  '| ID | What | Status |',
  '|---|---|---|',
  '| R1 | One | Agreed |',
  '| R2 | Two, a changed row | Agreed |',
  '| R3 | Three, a row that needs attention | Pending |',
  '| R4 | Four, a row at risk | Pending |',
  '',
  '## Heading two',
  '',
  'Closing paragraph.',
  '',
].join('\n');

/** What a case flashes: how to find it in the page, the classes a feature would have put on it, and what its flash draws. */
const F = 'docreader-flash';
const FC = 'docreader-flash-cell';
const KINDS = [
  { name: 'a heading', find: 'h2#heading-one', add: [], draws: 'ring', anim: F },
  { name: 'a paragraph', find: 'p|Paragraph one', add: [], draws: 'ring', anim: F },
  { name: 'a list item', find: ':scope > ul > li', add: [], draws: 'ring', anim: F },
  { name: 'a GitHub warning', find: '.gh-warning', add: [], draws: 'ring', anim: F },
  { name: 'a GitHub caution', find: '.gh-caution', add: [], draws: 'ring', anim: F },
  { name: 'a rule at risk (p.rule.risk)', find: 'p|Paragraph four', add: ['rule', 'risk'], draws: 'ring', anim: F },
  { name: 'a rule that needs attention (p.rule.attn)', find: 'p|Paragraph five', add: ['rule', 'attn'], draws: 'ring', anim: F },
  { name: 'a callout that waits (.callout.waiting, its `!important` ground)', find: 'p|Paragraph six', add: ['callout', 'waiting'], draws: 'ring', anim: F },
  { name: 'a changed block (.chg)', find: 'p|Paragraph two', add: ['chg'], draws: 'ground', anim: FC },
  { name: 'a deleted block (.chg-del)', find: 'p|Paragraph three', add: ['chg-del'], draws: 'ground', anim: FC },
  // a code block keeps its own ground (the appearance contract checks the code ink on the code ground and on no other):
  // its mark is the ring alone. The fenced block's element is its `.codehilite` wrapper; nothing flashes the pre inside it.
  { name: 'a bare indented code block (pre)', find: ':scope > pre|bare plain code', add: [], draws: 'ring-own', anim: F },
  { name: 'a changed bare code block (pre.chg)', find: ':scope > pre|bare changed code', add: ['chg'], draws: 'ring-own', anim: FC },
  { name: 'a deleted bare code block (pre.chg-del)', find: ':scope > pre|bare deleted code', add: ['chg-del'], draws: 'ring-own', anim: FC },
  { name: 'a fenced code block (.codehilite)', find: '.codehilite', add: [], draws: 'ring-own', anim: F },
  { name: 'a changed fenced code block (.codehilite.chg)', find: '.codehilite', add: ['chg'], draws: 'ring-own', anim: FC },
  { name: 'a table (its `!important` box-shadow)', find: '.table-wrapper', add: [], draws: 'ring', anim: F },
  { name: 'a table row', find: 'tbody tr:nth-child(1)', add: [], draws: 'cell', anim: FC },
  { name: 'a changed table row (tr.chg)', find: 'tbody tr:nth-child(2)', add: ['chg'], draws: 'cell', anim: FC },
  { name: 'a row that needs attention (tr.attn)', find: 'tbody tr:nth-child(3)', add: ['attn'], draws: 'cell', anim: FC },
  { name: 'a row at risk (tr.risk)', find: 'tbody tr:nth-child(4)', add: ['risk'], draws: 'cell', anim: FC },
] as const;

interface Measured {
  readonly kind: string;
  /** The ground where the colour is read: the element, or its first cell for a row. */
  readonly before: string;
  readonly on: string;
  readonly after: string;
  readonly tint: string;
  readonly shadowOn: string;
  readonly shadowBefore: string;
  /** A row: the row's own ground and shadow while the class is on (the tint is on its cells alone). */
  readonly rowBg: string;
  readonly rowShadow: string;
  /** A code wrapper: the ground of the pre inside it, before and while the class is on. */
  readonly innerBefore: string;
  readonly innerOn: string;
  /** The ground a moment before the animation ends (as if the clock ran on), where one runs. */
  readonly late: string;
  readonly animations: number;
  /** The `animation-name` the cascade gives the element (a row: its first cell) while the class is on. */
  readonly animationName: string;
}

/** For each kind: the ground before, while the class `flash` is on, and after it is taken off; the tint; the animations running. */
function measureKinds(page: Page): Promise<Measured[]> {
  return page.evaluate(
    ({ kinds }) => {
      const root = document.querySelector('main[data-harness-root]') as HTMLElement;
      const probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;width:0;height:0;background-color:var(--accent-soft)';
      root.append(probe);
      const tint = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const out: Measured[] = [];
      for (const k of kinds) {
        const [sel = '', text = ''] = k.find.split('|');
        const el = Array.from(root.querySelectorAll(sel)).find((e) => (e.textContent ?? '').startsWith(text)) as HTMLElement | undefined;
        if (el === undefined) throw new Error(`nothing for ${k.name}`);
        const ground = k.draws === 'cell' ? (el.querySelector('td') as HTMLElement) : el;
        el.classList.add(...k.add);
        const before = getComputedStyle(ground).backgroundColor;
        const shadowBefore = getComputedStyle(ground).boxShadow;
        const inner = el.matches('.codehilite') ? (el.querySelector('pre') as HTMLElement) : null;
        const innerBefore = inner === null ? '' : getComputedStyle(inner).backgroundColor;
        el.classList.add('flash');
        const on = getComputedStyle(ground).backgroundColor;
        const shadowOn = getComputedStyle(ground).boxShadow;
        const rowBg = k.draws === 'cell' ? getComputedStyle(el).backgroundColor : '';
        const rowShadow = k.draws === 'cell' ? getComputedStyle(el).boxShadow : '';
        const innerOn = inner === null ? '' : getComputedStyle(inner).backgroundColor;
        const running = document.getAnimations().filter((a) => {
          const target = (a.effect as KeyframeEffect | null)?.target ?? null;
          return target !== null && (target === el || el.contains(target));
        });
        const animationName = getComputedStyle(ground).animationName;
        for (const a of running) a.currentTime = 1799;
        const late = getComputedStyle(ground).backgroundColor;
        el.classList.remove('flash');
        const after = getComputedStyle(ground).backgroundColor;
        out.push({ kind: k.name, before, on, late, after, tint, shadowOn, shadowBefore, rowBg, rowShadow, innerBefore, innerOn, animations: running.length, animationName });
      }
      return out;
    },
    { kinds: KINDS.map((k) => ({ name: k.name, find: k.find, add: [...k.add], draws: k.draws })) },
  );
}

describeBrowsers((browser) => {
  for (const layout of ['default', 'classic', 'editorial', 'guided', 'review'] as const) {
    it(`${layout} layout, reduced motion: the flash is a static tint of --accent-soft while the class is on, with no animation, and none after`, async () => {
      const doc = await openDoc(MD, {}, { browser, viewport: { width: 1280, height: 900 }, csp: 'strict', layout });
      try {
        await doc.page.emulateMedia({ reducedMotion: 'reduce' });
        const seen = await measureKinds(doc.page);
        record(`${layout} reduce`, seen);
        for (const m of seen) {
          const kind = KINDS.find((k) => k.name === m.kind);
          expect(m.animations, `${m.kind}: no animation runs`).toBe(0);
          expect(m.animationName, `${m.kind}: no animation named`).toBe('none');
          expect(m.after, `${m.kind}: its own ground again after`).toBe(m.before);
          const ring = `${m.tint} 0px 0px 0px 8px`;
          if (kind?.draws === 'ring-own') {
            // a code block keeps its own ground (never the tint under the code ink); the mark is the ring, and a changed block keeps its bar
            expect(m.on, `${m.kind}: its own ground`).toBe(m.before);
            expect(m.shadowOn.startsWith(ring), `${m.kind}: the ring (${m.shadowOn})`).toBe(true);
            if (m.shadowBefore !== 'none') expect(m.shadowOn, `${m.kind}: its own bar`).toBe(`${ring}, ${m.shadowBefore}`);
            else expect(m.shadowOn, `${m.kind}: the ring alone`).toBe(ring);
            expect(m.innerOn, `${m.kind}: the inner pre's ground`).toBe(m.innerBefore);
            continue;
          }
          expect(m.on, `${m.kind}: the ground while the class is on`).toBe(m.tint);
          expect(m.before, `${m.kind}: its own ground is not the tint`).not.toBe(m.tint);
          if (kind?.draws === 'ring') expect(m.shadowOn, `${m.kind}: the ring`).toBe(ring);
          if (kind?.draws === 'ground') expect(m.shadowOn, `${m.kind}: its own bar is left alone`).toBe(m.shadowBefore);
          if (kind?.draws === 'cell') {
            // one layer, on the cells: the row itself draws nothing (a tint on both would be twice as dark)
            expect(m.rowBg, `${m.kind}: the row is transparent`).toBe('rgba(0, 0, 0, 0)');
            expect(m.rowShadow, `${m.kind}: the row has no ring`).toBe('none');
          }
        }
      } finally {
        await doc.close();
      }
    });
  }

  it('review layout, reduced motion: an opened row of a compact table (its `!important` surface ground) shows the tint too', async () => {
    const doc = await openDoc(MD, {}, { browser, viewport: { width: 1280, height: 900 }, csp: 'strict', layout: 'review' });
    try {
      await doc.page.emulateMedia({ reducedMotion: 'reduce' });
      const m = await doc.page.evaluate(() => {
        const root = document.querySelector('main[data-harness-root]') as HTMLElement;
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;width:0;height:0;background-color:var(--accent-soft)';
        root.append(probe);
        const tint = getComputedStyle(probe).backgroundColor;
        probe.remove();
        const wrap = root.querySelector('.table-wrapper') as HTMLElement;
        wrap.classList.add('rv-compact');
        const row = wrap.querySelector('tbody tr') as HTMLElement;
        row.classList.add('rv-open');
        const td = row.querySelector('td') as HTMLElement;
        const before = getComputedStyle(td).backgroundColor;
        row.classList.add('flash');
        return { tint, before, on: getComputedStyle(td).backgroundColor };
      });
      record('review open row', m);
      expect(m.before).not.toBe(m.tint);
      expect(m.on).toBe(m.tint);
    } finally {
      await doc.close();
    }
  });

  it('CONTROL: with no motion preference the flash is still an animation (docreader-flash on a block, the cell form on a row)', async () => {
    const doc = await openDoc(MD, {}, { browser, viewport: { width: 1280, height: 900 }, csp: 'strict' });
    try {
      await doc.page.emulateMedia({ reducedMotion: 'no-preference' });
      const seen = await measureKinds(doc.page);
      record('no-preference', seen);
      for (const m of seen) {
        const kind = KINDS.find((k) => k.name === m.kind);
        expect(m.animationName, `${m.kind}: the animation the cascade gives it`).toBe(kind?.anim);
        expect(m.late, `${m.kind}: the animation's end is not the static tint`).not.toBe(m.tint);
        expect(m.after, `${m.kind}: its own ground after`).toBe(m.before);
      }
    } finally {
      await doc.close();
    }
  });

  it('through the library\'s own path: under reduced motion a goto command to a heading shows the static tint, and it is gone after FLASH_MS', async () => {
    const doc = await openDoc(DOC, {}, { browser, viewport: { width: 1280, height: 800 }, csp: 'strict', enhance: false });
    try {
      await doc.page.emulateMedia({ reducedMotion: 'reduce' });
      await doc.page.evaluate(script);
      const r = await doc.page.evaluate(async () => {
        const w = window as unknown as MarkWin;
        const root = document.querySelector('main[data-harness-root]') as HTMLElement;
        await w.__mark.enhance(root);
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;width:0;height:0;background-color:var(--accent-soft)';
        root.append(probe);
        const tint = getComputedStyle(probe).backgroundColor;
        probe.remove();
        const h = document.getElementById('goal-20') as HTMLElement;
        const before = getComputedStyle(h).backgroundColor;
        const accepted = w.__mark.runEnhancementCommand(root, 'goto', { id: 'goal-20' });
        const on = { cls: h.classList.contains('flash'), bg: getComputedStyle(h).backgroundColor, shadow: getComputedStyle(h).boxShadow, animations: h.getAnimations().length };
        await new Promise((res) => setTimeout(res, 2600)); // FLASH_MS is 1900
        const after = { cls: h.classList.contains('flash'), bg: getComputedStyle(h).backgroundColor, shadow: getComputedStyle(h).boxShadow };
        return { tint, before, accepted, on, after };
      });
      record('goto under reduce', r);
      expect(r.accepted).toBe(true);
      expect(r.before).toBe('rgba(0, 0, 0, 0)');
      expect(r.on.cls).toBe(true);
      expect(r.on.bg).toBe(r.tint);
      expect(r.on.shadow).toBe(`${r.tint} 0px 0px 0px 8px`);
      expect(r.on.animations).toBe(0);
      expect(r.after.cls).toBe(false);
      expect(r.after.bg).toBe('rgba(0, 0, 0, 0)');
      expect(r.after.shadow).toBe('none');
    } finally {
      await doc.close();
    }
  });

  it('CONTROL: in print the static tint is not drawn (a page prints no mark)', async () => {
    const doc = await openDoc(MD, {}, { browser, viewport: { width: 1280, height: 900 }, csp: 'strict' });
    try {
      await doc.page.emulateMedia({ media: 'print', reducedMotion: 'reduce' });
      const seen = await measureKinds(doc.page);
      for (const m of seen) expect(m.on, `${m.kind}: no tint in print`).not.toBe(m.tint);
    } finally {
      await doc.close();
    }
  });
});
