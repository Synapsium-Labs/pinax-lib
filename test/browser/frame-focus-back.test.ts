// Focus back on the link a host took (docserver wave 127, part 5; ccrc D-9278), through the real path: the host page mounts
// the sealed frame with `./host`; its onLink adapter raises a modal `<dialog>` (a sheet) and its Cancel closes it and gives
// focus back to the frame (`iframe.focus()`), as a host's sheet does.
//
// What a browser does, measured: Enter on a focused link in the frame sends the click (detail 0) to the host's onLink; the
// sheet opens, and the frame sees `focusout` of the link with no related target and the window's `blur` (about 5 ms after
// Enter); after Cancel the window's `focus` comes and the frame's active element is its body. The order of those two differs
// by engine and is stable in each: Chromium sends the focusout first, WebKit the window's blur first (its pointer control shows
// the same order). Measured with this file alone three times and once beside a loaded run, in each engine; the WebKit run of
// both hosted Node legs (22 and 24) gave the same order. The feature does not depend on it: it acts at the window's focus. The wanted
// end: the link is the active element again, the frame's scroll position as the reader left it.
//
//   - keyboard (Tab to the link, Enter): the link is the active element after the give-back, the scroll position unchanged
//     (the frame was scrolled away from the link while the sheet was up, so a focus that scrolls shows);
//   - CONTROL, a mouse click on the link: the active element stays the body;
//   - CONTROL, with a non-modal sheet (the frame stays live), a press of the pointer in the frame while the sheet was up: the
//     pointerdown forgets the link, so the window focus the press brings does not put it back;
//   - CONTROL, the same sheet, the reader's focus moved to another link inside the frame: Chromium gives the frame the window focus
//     before the focusin of the element, so that window focus spends the memory (and shows the link for an instant); the
//     give-back after it does not put the first link back. (A focusin before the window focus, which the focusin guard
//     alone would catch, does not occur in Chromium: that guard is held by its unit case.)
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

const filler = (n: number): string[] =>
  Array.from({ length: n }, (_, i) => [`Paragraph ${String(i + 1)}: a sentence of filler that wraps across the reading column so that each block takes room on the page, and then some more words.`, '']).flat();

/** A long document with one link out in the middle and a second link below it. */
const DOC = ['# Links', '', '**Spec** · 2026-10-20 · Status: Draft', '', ...filler(30), 'Read [the outside page](https://example.test/out) now, or [another](https://example.test/other).', '', ...filler(60)].join('\n');

const LINK = 'a[href="https://example.test/out"]';

/** The events the frame sees after Enter on the link, in each engine's order (header). */
const ENTER_ORDER: Readonly<Record<BrowserName, readonly string[]>> = {
  chromium: ['focusout', 'window blur'],
  webkit: ['window blur', 'focusout'],
};
const OTHER = 'a[href="https://example.test/other"]';

async function until(fn: () => Promise<boolean>, label: string, capMs = 15_000): Promise<void> {
  const start = Date.now();
  for (;;) {
    if (await fn()) return;
    if (Date.now() - start > capMs) expect.fail(`${label}: not within ${String(capMs)} ms`);
    await sleep(25);
  }
}

/** What the frame saw, in its own page: the events of interest with the time and what each named. */
interface Seen {
  readonly at: number;
  readonly type: string;
  readonly target: string;
  readonly related: string | null;
}

async function open(browser: BrowserName, how: { sheetModeless?: boolean } = {}): Promise<LibHost> {
  const host = await openLibHost(await browserFor(browser), {}, { hostBar: true });
  await host.mount({ document: input(DOC), assets, watchdogMs: 60_000, callbacks: ['onLink'], sheet: true, ...(how.sheetModeless === true ? { sheetModeless: true } : {}) });
  await until(async () => (await host.lib()).events.some((e) => e.kind === 'ready'), 'the frame is ready');
  await sleep(300);
  // Record what the frame sees: focus events on the document (capture) and the window's own focus and blur.
  await host.frame().evaluate(() => {
    const log: { at: number; type: string; target: string; related: string | null }[] = [];
    const name = (n: EventTarget | null): string => (n === null ? 'null' : n === window ? 'window' : n === document ? 'document' : (n as Element).localName === 'a' ? `a[${(n as Element).getAttribute('href') ?? ''}]` : (n as Element).localName);
    for (const type of ['focusin', 'focusout', 'pointerdown']) document.addEventListener(type, (e) => log.push({ at: performance.now(), type, target: name(e.target), related: name((e as FocusEvent).relatedTarget) }), true);
    for (const type of ['focus', 'blur']) window.addEventListener(type, (e) => log.push({ at: performance.now(), type: `window ${type}`, target: name(e.target), related: null }));
    (window as unknown as { __seen: typeof log }).__seen = log;
  });
  return host;
}

const seen = (host: LibHost): Promise<readonly Seen[]> => host.frame().evaluate(() => (window as unknown as { __seen: Seen[] }).__seen.slice());
const active = (host: LibHost): Promise<string> =>
  host.frame().evaluate(() => {
    const a = document.activeElement;
    return a === null ? 'null' : a.localName === 'a' ? `a[${a.getAttribute('href') ?? ''}]` : a.localName;
  });
const scrollY = (host: LibHost): Promise<number> => host.frame().evaluate(() => window.scrollY);
const sheetOpen = (host: LibHost): Promise<boolean> => host.page.evaluate(() => (document.getElementById('sheet') as HTMLDialogElement).open);
const clicks = async (host: LibHost): Promise<number> => (await host.lib()).events.filter((e) => e.kind === 'onLink').length;

/** The sequence, as `type target (related)` lines with the milliseconds from the first. */
function sequence(events: readonly Seen[]): string[] {
  const t0 = events[0]?.at ?? 0;
  return events.map((e) => `${(e.at - t0).toFixed(0)}ms ${e.type} ${e.target}${e.related === null ? '' : ` (related ${e.related})`}`);
}

function record(label: string, value: unknown): void {
  process.stdout.write(`[focus-back ${label}] ${JSON.stringify(value)}\n`);
}

/** The link in view, focused as a reader who tabbed to it has it, with the page's focus in the frame. */
async function reachLink(host: LibHost): Promise<void> {
  await host.frame().evaluate((sel) => {
    const link = document.querySelector(sel) as HTMLElement;
    window.scrollTo(0, link.getBoundingClientRect().top + window.scrollY - 200);
  }, LINK);
  await host.page.locator('iframe').focus(); // the frame has the page's focus; its own focus is on its body
  // Tab through the frame until the link has focus (the reader's own controls come first).
  for (let i = 0; i < 80; i += 1) {
    if ((await active(host)) === 'a[https://example.test/out]') return;
    await host.page.keyboard.press('Tab');
  }
  expect.fail('Tab did not reach the link');
}

describeBrowsers((browser: BrowserName) => {
  it('Enter on a link the host took: after the sheet is cancelled and the host gives focus back, the link is the active element, the scroll position unchanged', async () => {
    const host = await open(browser);
    try {
      await reachLink(host);
      const enter = (await seen(host)).length;
      await host.page.keyboard.press('Enter');
      await until(async () => (await sheetOpen(host)) && (await seen(host)).slice(enter).some((e) => e.type === 'window blur'), 'the sheet is open and the frame lost the window focus');
      expect(await clicks(host)).toBe(1);
      const afterEnter = (await seen(host)).slice(enter);
      // Both events, each once, in the order each engine gives (measured stable: see the header).
      expect(afterEnter.map((e) => e.type)).toEqual(ENTER_ORDER[browser]);
      expect(afterEnter.find((e) => e.type === 'focusout')).toMatchObject({ target: 'a[https://example.test/out]', related: 'null' }); // focusout with no related target
      expect(await active(host)).toBe('body'); // the engine took the focus off the link
      await host.frame().evaluate(() => window.scrollBy(0, 1500)); // away from the link: a focus that scrolls shows
      const y = await scrollY(host);
      const cancel = (await seen(host)).length;
      await host.page.keyboard.press('Enter'); // Cancel (the sheet's button has focus)
      await until(async () => !(await sheetOpen(host)) && (await seen(host)).slice(cancel).some((e) => e.type === 'window focus'), 'the sheet closed and the frame got the window focus back');
      record('keyboard', { sequence: sequence((await seen(host)).slice(enter)), active: await active(host), scrollY: [y, await scrollY(host)] });
      expect(await active(host)).toBe('a[https://example.test/out]');
      expect(await scrollY(host)).toBe(y);
    } finally {
      await host.close();
    }
  });

  it('CONTROL: a mouse click on the link: the active element is the body after the give-back', async () => {
    const host = await open(browser);
    try {
      await host.frame().evaluate((sel) => {
        const link = document.querySelector(sel) as HTMLElement;
        window.scrollTo(0, link.getBoundingClientRect().top + window.scrollY - 200);
      }, LINK);
      await sleep(200);
      const click = (await seen(host)).length;
      await host.frame().locator(LINK).click();
      await until(async () => (await sheetOpen(host)) && (await clicks(host)) === 1, 'the sheet is open');
      await until(async () => (await seen(host)).slice(click).some((e) => e.type === 'window blur'), 'the frame lost the window focus');
      const cancel = (await seen(host)).length;
      await host.page.keyboard.press('Enter'); // Cancel
      await until(async () => !(await sheetOpen(host)) && (await seen(host)).slice(cancel).some((e) => e.type === 'window focus'), 'the sheet closed and the frame got the window focus back');
      record('pointer', { sequence: sequence((await seen(host)).slice(click)), active: await active(host) });
      expect(await active(host)).toBe('body');
    } finally {
      await host.close();
    }
  });

  it('CONTROL: the reader presses the pointer in the frame while a non-modal sheet is up: the link is not put back at the window focus that follows', async () => {
    const host = await open(browser, { sheetModeless: true });
    try {
      await reachLink(host);
      const enter = (await seen(host)).length;
      await host.page.keyboard.press('Enter');
      await until(async () => (await sheetOpen(host)) && (await seen(host)).slice(enter).some((e) => e.type === 'window blur'), 'the sheet is open and the frame lost the window focus');
      // A non-modal sheet leaves the frame live: a press on its text (a paragraph, not a link) gives the frame the window focus,
      // the pointerdown first, as a browser orders them.
      const press = (await seen(host)).length;
      await host.frame().locator('p', { has: host.frame().locator(LINK) }).click({ position: { x: 2, y: 2 } });
      await until(async () => (await seen(host)).slice(press).some((e) => e.type === 'window focus'), 'the frame got the window focus by the press');
      const cancel = (await seen(host)).length;
      await host.page.locator('#sheet-cancel').dispatchEvent('click'); // Cancel: the sheet closes and the host gives focus back
      await until(async () => !(await sheetOpen(host)), 'the sheet closed');
      await sleep(300);
      record('pressed', { sequence: sequence((await seen(host)).slice(press)), sinceCancel: sequence((await seen(host)).slice(cancel)), active: await active(host) });
      const after = (await seen(host)).slice(press);
      expect(after.some((e) => e.type === 'pointerdown')).toBe(true);
      expect(after.filter((e) => e.type === 'focusin' && e.target === 'a[https://example.test/out]'), 'the link was focused again over the reader\'s press').toEqual([]);
      expect(await active(host)).not.toBe('a[https://example.test/out]');
    } finally {
      await host.close();
    }
  });

  it('CONTROL: focus the reader moved to another link inside the frame while a non-modal sheet was up: the give-back that follows does not put the first link back', async () => {
    const host = await open(browser, { sheetModeless: true });
    try {
      await reachLink(host);
      const enter = (await seen(host)).length;
      await host.page.keyboard.press('Enter');
      await until(async () => (await sheetOpen(host)) && (await seen(host)).slice(enter).some((e) => e.type === 'window blur'), 'the sheet is open and the frame lost the window focus');
      // Measured: Chromium gives the frame the window focus BEFORE the focusin of an element focused in it, so the window focus of the
      // move itself spends the memory and puts the link back for an instant (a focusin of the link, then the focusin of the other
      // link, related target the first). The reader's focus is what stands; the give-back after it finds nothing to restore.
      const moved = (await seen(host)).length;
      await host.frame().evaluate((sel) => (document.querySelector(sel) as HTMLElement).focus({ preventScroll: true }), OTHER);
      await until(async () => (await seen(host)).slice(moved).some((e) => e.type === 'focusin' && e.target === 'a[https://example.test/other]'), 'the frame heard the focus move');
      expect(await active(host)).toBe('a[https://example.test/other]');
      const cancel = (await seen(host)).length;
      await host.page.locator('#sheet-cancel').dispatchEvent('click'); // Cancel: the sheet closes and the host gives focus back
      await until(async () => !(await sheetOpen(host)), 'the sheet closed');
      await sleep(300);
      record('moved', { sequence: sequence((await seen(host)).slice(moved)), sinceCancel: sequence((await seen(host)).slice(cancel)), active: await active(host) });
      expect((await seen(host)).slice(cancel).filter((e) => e.type === 'focusin' && e.target === 'a[https://example.test/out]'), 'the first link was put back at the give-back').toEqual([]);
    } finally {
      await host.close();
    }
  });
});
