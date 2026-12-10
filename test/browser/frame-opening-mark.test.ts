// The opening's mark and a host's goto at ready, through the real path (docserver wave 127, fix round 1, review 5701): the host
// page mounts the sealed frame with `./host`, the document opens at `initialHash` on a heading and holds a Mermaid fence, and
// the host calls DocFrame.goto(<that id>) when it hears `ready`, as a host that also wants a jump at ready does.
//
// The frame posts ready after enhance, after the 'auto' diagrams settle (unbounded) and after the face probe, so for a document
// with a figure it can come long after the opening's mark (FLASH_MS, 1900 ms) has ended. The instrumentation holds the shipped
// Mermaid build's first drawing back 2600 ms (`slowMermaid`: the build itself still draws; the test page cannot give the frame a
// fake build, since the host verifies every asset against the manifest), so ready is posted after the mark ended, and the frame
// records every write of the class `flash` with its time (`flashLog`) and the time of its ready post (`diagramsAtReady`), in the
// same clock.
//
//   - the late case: the mark ended before ready; the host's goto to the same id at ready adds no second mark (the class was
//     added once in all, 2500 ms after the goto), and the goto still jumped (the page was scrolled to the top first, with the
//     pin released by a wheel, and the goto brought the heading back);
//   - CONTROL: the goto at ready to another id marks that one (once), and the opening's mark stays the one it was.
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { FrameAssets } from '../../src/frame/index.js';
import { scanRefs } from '../../src/render/index.js';
import type { FrameRecord } from './frame-host-page.js';
import { openLibHost, type LibHost } from './frame-host-page.js';
import { input, loadFrame, sleep } from './frame-shared.js';
import { browserFor, closeBrowsers, describeBrowsers, type BrowserName } from './harness.js';

let assets: FrameAssets;
let mermaidText = '';

beforeAll(async () => {
  const built = await loadFrame();
  assets = built.assets;
  mermaidText = built.mermaid;
}, 300_000);

afterAll(closeBrowsers);

const filler = (n: number): string[] =>
  Array.from({ length: n }, (_, i) => [`Paragraph ${String(i + 1)}: a sentence of filler that wraps across the reading column so that each block takes room on the page, and then some more words.`, '']).flat();

/** Six sections, a figure in the first, filler under each: the opening is on the third, a different place is the fifth. */
const DOC = [
  '# Opening',
  '',
  '**Spec** · 2026-10-20 · Status: Draft',
  '',
  ...[1, 2, 3, 4, 5, 6].flatMap((n) => [
    `## Goal ${String(n)}`,
    '',
    ...(n === 1 ? ['```mermaid', 'flowchart LR', '  A[Start] --> B[Done]', '```', '', '*Figure 1. A flow.*', ''] : []),
    ...filler(8),
  ]),
].join('\n');

/** How late the first drawing answers: after the opening's mark (FLASH_MS, 1900 ms) has ended, with room for a loaded machine. */
const SLOW_MS = 2600;
/** How long to watch after the goto: past a second mark's whole length. */
const WATCH_MS = 2500;

async function until(fn: () => Promise<boolean>, label: string, capMs = 60_000): Promise<void> {
  const start = Date.now();
  for (;;) {
    if (await fn()) return;
    if (Date.now() - start > capMs) expect.fail(`${label}: not within ${String(capMs)} ms`);
    await sleep(10);
  }
}

const readyHeard = async (host: LibHost): Promise<boolean> => (await host.lib()).events.some((e) => e.kind === 'ready');
const flashes = async (host: LibHost, id: string): Promise<FrameRecord['flashes']> => (await host.frameRecord()).flashes.filter((f) => f.id === id);
const headTop = (host: LibHost, id: string): Promise<number> => host.frame().evaluate((i) => (document.getElementById(i) as HTMLElement).getBoundingClientRect().top, id);

async function open(browser: BrowserName): Promise<LibHost> {
  const host = await openLibHost(await browserFor(browser), { flashLog: true, diagramsAtReady: true, slowMermaid: SLOW_MS });
  await host.mount({
    document: { ...input(DOC), scan: { mermaid: scanRefs(DOC).mermaid }, initialHash: 'goal-3' }, // the scan lets the Mermaid gate admit the figure
    assets: { ...assets, mermaid: mermaidText },
    watchdogMs: 60_000,
    mermaidDraw: 'auto',
    callbacks: ['onPlace'],
  });
  return host;
}

function record(label: string, value: unknown): void {
  process.stdout.write(`[opening-mark ${label}] ${JSON.stringify(value)}\n`);
}

describeBrowsers((browser: BrowserName) => {
  it('a goto to the opening\'s id at ready, which came after the mark ended: no second mark, and the jump itself still runs', async () => {
    const host = await open(browser);
    try {
      // The host's way: when ready arrives, jump. Before that, nothing is done to the frame.
      await until(() => readyHeard(host), 'the frame is ready');
      const rec = await host.frameRecord();
      const ready = rec.ready[0];
      if (ready === undefined) throw new Error('the frame recorded no ready');
      const opening = rec.flashes.filter((f) => f.id === 'goal-3');
      record('at ready', { ready: ready.at, opening, diagrams: rec.diagrams });
      // The opening marked once and the mark was over before ready was posted.
      expect(opening.map((f) => f.on)).toEqual([true, false]);
      expect(opening[1]?.at ?? Infinity, 'the mark ended before the frame posted ready').toBeLessThan(ready.at);
      expect(await host.frame().evaluate(() => document.getElementById('goal-3')?.classList.contains('flash'))).toBe(false);
      // Make the goto's jump visible: release the pin with a reader's wheel, put the page back at the top, then the host's goto.
      await host.page.mouse.move(300, 300);
      await host.page.mouse.wheel(0, 40);
      await host.frame().evaluate(() => window.scrollTo(0, 0));
      await sleep(100);
      expect(await headTop(host, 'goal-3'), 'the page is away from the heading before the goto').toBeGreaterThan(600);
      await host.goto('goal-3');
      await sleep(WATCH_MS);
      const after = await flashes(host, 'goal-3');
      record('after the goto', { after, top: await headTop(host, 'goal-3') });
      expect(after.filter((f) => f.on), 'the class was added once in all').toHaveLength(1);
      expect(after.map((f) => f.on)).toEqual([true, false]);
      expect(Math.abs(await headTop(host, 'goal-3')), 'the goto still brought the heading to the top').toBeLessThan(120);
    } finally {
      await host.close();
    }
  });

  it('CONTROL: a goto at ready to another id marks that one, once; the opening\'s mark is the one it was', async () => {
    const host = await open(browser);
    try {
      await until(() => readyHeard(host), 'the frame is ready');
      await host.goto('goal-5');
      await sleep(WATCH_MS);
      const other = await flashes(host, 'goal-5');
      const opening = await flashes(host, 'goal-3');
      record('control', { other, opening });
      expect(other.map((f) => f.on)).toEqual([true, false]);
      expect(opening.map((f) => f.on)).toEqual([true, false]);
    } finally {
      await host.close();
    }
  });
});
