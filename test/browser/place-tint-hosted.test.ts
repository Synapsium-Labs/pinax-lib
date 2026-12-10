// The mark under reduced motion on a code block that is changed, for a hosted root and for one that is not
// (docserver wave 127, fix round 1, finding F8).
//
// A changed code block's mark is the 8 px ring and the block's own bar, kept. The bar is two stripes on a root that is
// not hosted and four on one that is (the hosted rule for `.chg`, after the appearance option sets the attribute
// `data-docreader-hosted`). The static tint of the flash under reduced motion is an `!important` box-shadow, so it
// replaces whatever bar the block shows: a rule that wrote the two stripes took the hosted bar off for the 1.9 s of
// the mark. The engine decides what a computed `box-shadow` is, so it is read here: the bar before the flash, and
// the shadow while the class `flash` is on, which must be the ring and then that same bar, stripe for stripe.
//
// The same measure runs on the other kinds the tint draws on (a changed paragraph, a changed row's first cell, a
// deleted or plain code block, a plain paragraph) under a hosted root, to show that the grounds and the ring of the
// other rules leave a hosted bar as it was.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import { afterAll, expect, it } from 'vitest';
import { closeBrowsers, describeBrowsers, openDoc } from './harness.js';

afterAll(closeBrowsers);

const MD = [
  '# Hosted tint',
  '',
  '**Spec** · 2026-10-20 · Status: Draft',
  '',
  '## Heading one',
  '',
  'Paragraph one, a plain block.',
  '',
  'Paragraph two, to be a changed block.',
  '',
  '```text',
  'a block of code',
  '```',
  '',
  'Interlude one.',
  '',
  '    bare changed code',
  '',
  'Interlude two.',
  '',
  '    bare deleted code',
  '',
  'Interlude three.',
  '',
  '    bare plain code',
  '',
  '| ID | What | Status |',
  '|---|---|---|',
  '| R1 | One | Agreed |',
  '| R2 | Two, a changed row | Agreed |',
  '',
  '## Heading two',
  '',
  'Closing paragraph.',
  '',
].join('\n');

/** What a case flashes: how to find it, the classes to put on it first, and what its mark must be next to its bar. */
const KINDS = [
  // rule 5 and its hosted variant: the ring, then the bar the block shows without the flash
  { name: 'a changed bare code block (pre.chg)', find: ':scope > pre|bare changed code', add: ['chg'], shows: 'ring-then-bar' },
  { name: 'a changed fenced code block (.codehilite.chg)', find: '.codehilite', add: ['chg'], shows: 'ring-then-bar' },
  // the other rules: the bar of a changed block or row is left as it is (the tint is the ground), and a block with no bar has the ring alone
  { name: 'a changed paragraph (p.chg)', find: 'p|Paragraph two', add: ['chg'], shows: 'bar-alone' },
  { name: 'a changed table row (tr.chg, its first cell)', find: 'tbody tr:nth-child(2)', add: ['chg'], shows: 'bar-alone', cell: true },
  { name: 'a deleted bare code block (pre.chg-del)', find: ':scope > pre|bare deleted code', add: ['chg-del'], shows: 'ring-then-bar' },
  { name: 'a plain bare code block (pre)', find: ':scope > pre|bare plain code', add: [], shows: 'ring-then-bar' },
  { name: 'a plain paragraph', find: 'p|Paragraph one', add: [], shows: 'ring-then-bar' },
] as const;

interface Seen {
  readonly kind: string;
  readonly before: string;
  readonly on: string;
  readonly after: string;
  readonly tint: string;
  readonly animations: number;
}

function measure(page: Page): Promise<Seen[]> {
  return page.evaluate(
    ({ kinds }) => {
      const root = document.querySelector('main[data-harness-root]') as HTMLElement;
      const probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;width:0;height:0;background-color:var(--accent-soft)';
      root.append(probe);
      const tint = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const out: Seen[] = [];
      for (const k of kinds) {
        const [sel = '', text = ''] = k.find.split('|');
        const el = Array.from(root.querySelectorAll(sel)).find((e) => (e.textContent ?? '').startsWith(text)) as HTMLElement | undefined;
        if (el === undefined) throw new Error(`nothing for ${k.name}`);
        const ground = k.cell ? (el.querySelector('td') as HTMLElement) : el;
        el.classList.add(...k.add);
        const before = getComputedStyle(ground).boxShadow;
        el.classList.add('flash');
        const on = getComputedStyle(ground).boxShadow;
        const animations = document.getAnimations().filter((a) => {
          const target = (a.effect as KeyframeEffect | null)?.target ?? null;
          return target !== null && (target === el || el.contains(target));
        }).length;
        el.classList.remove('flash');
        const after = getComputedStyle(ground).boxShadow;
        out.push({ kind: k.name, before, on, after, tint, animations });
      }
      return out;
    },
    { kinds: KINDS.map((k) => ({ name: k.name, find: k.find, add: [...k.add], cell: 'cell' in k })) },
  );
}

/** The layers of a computed box-shadow: split at the commas that are not inside a colour's brackets. */
function layers(shadow: string): string[] {
  if (shadow === 'none') return [];
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < shadow.length; i += 1) {
    const c = shadow[i];
    if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    else if (c === ',' && depth === 0) {
      out.push(shadow.slice(from, i).trim());
      from = i + 1;
    }
  }
  out.push(shadow.slice(from).trim());
  return out;
}

const FIXTURES = JSON.parse(readFileSync(fileURLToPath(new URL('../../conformance/appearance/fixtures.json', import.meta.url)), 'utf8')) as {
  name: string;
  mode: 'light' | 'dark';
  colour: Record<string, string>;
}[];

/** Without a host's appearance, then under two hosted ones (a dark one and a light one). */
const HOSTS = [
  { name: 'not hosted', hosted: false, appearance: null },
  { name: 'hosted (dark)', hosted: true, appearance: FIXTURES.find((f) => f.mode === 'dark') },
  { name: 'hosted (light)', hosted: true, appearance: FIXTURES.find((f) => f.mode === 'light') },
] as const;

describeBrowsers((browser) => {
  for (const host of HOSTS) {
    it(`reduced motion, ${host.name}: a changed code block flashes as the ring and then the bar it shows without the flash (${host.hosted ? 'four stripes' : 'two stripes'}); the other kinds leave a bar as it is`, async () => {
      const options = host.appearance == null ? {} : { appearance: { mode: host.appearance.mode, colour: host.appearance.colour } };
      const doc = await openDoc(MD, options, { browser, viewport: { width: 1280, height: 900 }, csp: 'strict' });
      try {
        await doc.page.emulateMedia({ reducedMotion: 'reduce' });
        const rootHosted = await doc.page.evaluate(() => (document.querySelector('[data-docreader-root]') as HTMLElement).hasAttribute('data-docreader-hosted'));
        expect(rootHosted, 'the root is hosted exactly when the appearance is given').toBe(host.hosted);
        const seen = await measure(doc.page);
        for (const m of seen) {
          const kind = KINDS.find((k) => k.name === m.kind);
          expect(m.animations, `${m.kind}: no animation runs`).toBe(0);
          expect(m.after, `${m.kind}: its own shadow again after`).toBe(m.before);
          const ring = `${m.tint} 0px 0px 0px 8px`;
          if (kind?.shows === 'bar-alone') {
            // the ground is the tint (the other rules); the shadow is the bar as it was, stripe for stripe
            expect(m.on, `${m.kind}: its own bar, left alone`).toBe(m.before);
            expect(layers(m.on).length, `${m.kind}: a bar is there`).toBeGreaterThan(0);
            continue;
          }
          expect(layers(m.on)[0], `${m.kind}: the ring first`).toBe(ring);
          expect(layers(m.on).slice(1), `${m.kind}: then its own bar, stripe for stripe`).toEqual(layers(m.before));
        }
        // a changed code block shows the bar of its root: two stripes unhosted, four hosted (the control that the bar differs)
        for (const name of ['a changed bare code block (pre.chg)', 'a changed fenced code block (.codehilite.chg)']) {
          const m = seen.find((s) => s.kind === name);
          expect(layers(m?.before ?? '').length, `${name}: the bar before the flash`).toBe(host.hosted ? 4 : 2);
          expect(layers(m?.on ?? '').length, `${name}: the ring and the bar while the class is on`).toBe(host.hosted ? 5 : 3);
        }
      } finally {
        await doc.close();
      }
    });
  }
});
