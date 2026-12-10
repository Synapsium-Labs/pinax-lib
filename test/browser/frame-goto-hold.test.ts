// A jump that does not hold the phone bar, through the real path (docserver wave 127, part 4): the host page mounts the
// sealed frame with `./host`, and calls DocFrame.goto(id, undefined, how). The frame's release bytes parse the command
// (`hold: 'false'`), dispatch it to the reader as `holdBar: false`, and the reader's jump does not hold the bar.
//
// At a phone width (390 x 844; the bar hides on a scroll down of more than a few px, past 300 px, and is held shown for
// BAR_HOLD_MS, 1600 ms, after a jump) a long document is opened at a section far down, the reader scrolls back up a
// little (the bar is shown), and the host sends goto to a section above. The jump goes up, so the bar stays shown after it
// either way; what differs is the one scroll down of 400 px that follows within the hold:
//   - goto with `holdBar: false`: the bar hides within 400 ms of that scroll (nothing holds it; the bound the case holds is 400 ms,
//     and it measured 4 to 23 ms from the scroll on both engines, in 3 runs each, so 400 is a wide margin, not a tight one);
//   - the default goto: the bar stays shown after that scroll (held), and hides after a scroll once the hold is over
//     (so the hold, and nothing else, kept it).
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { FrameAssets } from '../../src/frame/index.js';
import { openLibHost, type LibHost } from './frame-host-page.js';
import { input, loadFrame, sleep } from './frame-shared.js';
import { browserFor, closeBrowsers, describeBrowsers, type BrowserName } from './harness.js';

let assets: FrameAssets;

beforeAll(async () => {
  assets = (await loadFrame()).assets;
}, 300_000);

afterAll(closeBrowsers);

/** 30 sections, each a heading `## Goal n` (id goal-n) and two paragraphs of filler. */
const DOC = [
  '# Goals',
  '',
  '**Spec** · 2026-10-20 · Status: Draft',
  '',
  ...Array.from({ length: 30 }, (_, i) => [
    `## Goal ${String(i + 1)}`,
    '',
    ...[1, 2].flatMap((k) => [`Paragraph ${String(k)} of goal ${String(i + 1)}: a sentence of filler that wraps across the reading column so that each section takes room on the page, and then some more words.`, '']),
  ]).flat(),
].join('\n');

async function until(fn: () => Promise<boolean>, label: string, capMs = 30_000): Promise<void> {
  const start = Date.now();
  for (;;) {
    if (await fn()) return;
    if (Date.now() - start > capMs) expect.fail(`${label}: not within ${String(capMs)} ms`);
    await sleep(25);
  }
}

const hidden = (host: LibHost): Promise<boolean> => host.frame().evaluate(() => (document.querySelector('[data-docreader-root]') as HTMLElement).classList.contains('bar-hidden'));
const scrollY = (host: LibHost): Promise<number> => host.frame().evaluate(() => window.scrollY);
const scrollBy = (host: LibHost, dy: number): Promise<void> => host.frame().evaluate((d) => window.scrollBy(0, d), dy);

/** A phone-width frame opened at goal-25, the reader a little way back up so the bar is shown. */
async function open(browser: BrowserName): Promise<LibHost> {
  const host = await openLibHost(await browserFor(browser), {}, { hostBar: true }); // the iframe is as wide as the page
  await host.page.setViewportSize({ width: 390, height: 844 });
  await host.mount({ document: { ...input(DOC), initialHash: 'goal-25' }, assets, watchdogMs: 60_000, callbacks: ['onPlace'] });
  await until(async () => (await host.lib()).events.some((e) => e.kind === 'ready'), 'the frame is ready');
  await until(async () => (await scrollY(host)) > 5000, 'the frame opened far down the page');
  await sleep(300);
  await scrollBy(host, -400); // up: the bar is shown
  await until(async () => !(await hidden(host)), 'the bar is shown after a scroll up');
  await sleep(1800); // any hold of the opening is over
  return host;
}

/** The most, in ms from the goto, that a check may take and still be inside the hold (BAR_HOLD_MS is 1600) the default goto keeps. */
const INSIDE_HOLD = 1500;

/** Send the goto, wait for the page to jump up, and return the instant the goto was asked (taken before it is sent). */
async function jumpUp(host: LibHost, how?: { holdBar?: boolean }): Promise<number> {
  const before = await scrollY(host);
  const t0 = Date.now();
  await host.goto('goal-15', undefined, how);
  await until(async () => (await scrollY(host)) < before - 2000, 'the jump moved the page up');
  expect(await hidden(host), 'a jump up leaves the bar shown').toBe(false);
  return t0;
}

describeBrowsers((browser: BrowserName) => {
  it('goto with holdBar false: the bar hides within 400 ms of one 400 px scroll down that follows the jump', async () => {
    const host = await open(browser);
    try {
      const t0 = await jumpUp(host, { holdBar: false });
      await sleep(100);
      const tScroll = Date.now();
      await scrollBy(host, 400);
      // a poll, not a sleep: it must see the bar hidden, and before the hold the default goto would keep has run out
      let hiddenAt = -1;
      while (Date.now() < t0 + INSIDE_HOLD) {
        if (await hidden(host)) {
          hiddenAt = Date.now();
          break;
        }
        await sleep(10);
      }
      record('holdBar false', { sinceGoto: hiddenAt - t0, sinceScroll: hiddenAt - tScroll });
      expect(hiddenAt, `the bar did not hide before ${String(INSIDE_HOLD)} ms after the goto`).toBeGreaterThan(0);
      expect(hiddenAt - tScroll, 'the bar hides within 400 ms of the scroll').toBeLessThan(400);
    } finally {
      await host.close();
    }
  });

  it('the default goto: the bar stays shown after the same scroll (held), and hides after one once the hold is over', async () => {
    const host = await open(browser);
    try {
      const t0 = await jumpUp(host);
      await sleep(100);
      await scrollBy(host, 400);
      await sleep(150);
      const heldAfter = !(await hidden(host));
      const checked = Date.now() - t0;
      record('default', { heldAfter, sinceGoto: checked });
      expect(checked, 'the whole check ran inside the hold').toBeLessThan(INSIDE_HOLD);
      expect(heldAfter).toBe(true);
      // the hold is what kept it: a scroll after BAR_HOLD_MS hides it
      await sleep(1700);
      await scrollBy(host, 400);
      await until(() => hidden(host), 'the bar hides on a scroll down once the hold is over', 1000);
    } finally {
      await host.close();
    }
  });

  it('goto with holdBar true is the default: the bar stays shown after the same scroll', async () => {
    const host = await open(browser);
    try {
      const t0 = await jumpUp(host, { holdBar: true });
      await sleep(100);
      await scrollBy(host, 400);
      await sleep(150);
      const heldAfter = !(await hidden(host));
      const checked = Date.now() - t0;
      record('holdBar true', { heldAfter, sinceGoto: checked });
      expect(checked, 'the whole check ran inside the hold').toBeLessThan(INSIDE_HOLD);
      expect(heldAfter).toBe(true);
    } finally {
      await host.close();
    }
  });
});

function record(label: string, value: unknown): void {
  process.stdout.write(`[goto-hold ${label}] ${JSON.stringify(value)}\n`);
}
