# A Mermaid module for a page, the carries of wave 127, and 1.3.0 prepared (wave 129): notes for the ledger

What the programme ledger should learn from this landing, for the coordinator to fold in. Three parts, one pull request from `main` at `d89b995` (wave 127's landing). The mutation records are [`w129-mutations/part-1.md`](../../plans/w129-mutations/part-1.md) and [`part-2.md`](../../plans/w129-mutations/part-2.md); the five re-measured rows of wave 127's part 3 are in [`place-mutations/part-3.md`](../../plans/place-mutations/part-3.md).

- **Scope.**
  - Part 1: `mermaidPageModule(specifier)`, a new export of `./frame`.
  - Part 2: the carries of wave 127's two reviews (the skip link, four cases, five mutation rows, an anchor with nothing after it).
  - Part 3: version 1.3.0 prepared, as 1.2.0 was. No tag, release workflow or registry was touched.

## Part 1: the Mermaid module for a page

- **The shape is the proposed one.** A pure function on `./frame`, the entry that already names the Mermaid file (its gate and its manifest), takes the specifier and returns the text. The package ships no file beside the build: a file could not carry the host's specifier, so it would be a second source that an import-map host cannot use, and it would add a manifest entry to the size share for nothing.
- **The specifier.** A string of 1 to 2048 characters, each a URL character but the quote (letters, digits and `- . _ ~ : / ? # [ ] @ ! $ & ( ) * + , ; = %`). Anything else is refused before any text is made: a non-string is a `TypeError`, the rest a `RangeError`. So the specifier ends neither the single-quoted literal (no quote, backslash or line terminator) nor a script element (no `<`). The text is plain ASCII with no `<`.
- **What a page gets.** Mermaid's API with two defaults restored: drawing on load (the build object's own `startOnLoad` set to true, which is what Mermaid's load listener reads), and layout `dagre` wherever the page named none, on every door that resets the configuration:
  - `initialize`;
  - `init` given a config (without one, Mermaid's `init` sets nothing, so the current configuration stands);
  - `mermaidAPI.initialize`. Mermaid's `mermaidAPI` is a frozen object, so a Proxy cannot answer for it; the module gives a frozen copy whose `initialize` fills the default.
- **The page wins.** A layout it names is kept, the global one included for state diagrams, as in Mermaid's own lookup (review fix: the first build wrote `state.layout` itself, which beat a page's global `elk` for state diagrams). Naming `elk` gets the build's error word for word. `startOnLoad: false` draws nothing until `run`. Every key is kept, a non-object `state` as given. A page that assigns `initialize`, `init` or `mermaidAPI` reads back its own value (a `set` trap); every other write goes to the build.
- **Outside the defaults, written in the README.** `mermaidAPI.globalReset()` returns the current configuration to the build's defaults until the next initialize. A diagram's own `%%{init}%%` or front matter layout is the page's. The module sets the build's `startOnLoad`, so a page that runs the reader (`enhance` with `mermaid.load`) must not import it alongside the same build instance.
- **The console's module.** It covers `initialize` only. This one also covers `init` and `mermaidAPI.initialize`, keeps a page's global layout for state diagrams, and has the `set` trap. A console that drops its copy at the next pin gains those four.
- **Gates.** The unit file has 36 cases. The browser file has 9 cases per engine, passed in Chromium locally and in WebKit in the official Playwright container (1.63.0): the import alone draws three figures on load (two flowcharts and a state diagram) with `dagre` read from the live configuration; `initialize({ startOnLoad: true })`; `false` until `run`; theme and curve kept; `elk` for a flowchart and for a state diagram, each with the build's error and the page going on; `init`; `mermaidAPI.initialize`; and an import map with an opaque name under a policy that lists the map's hash.
- **Mutants.** Eight rows, each red (M-P1 to M-P8). The specifier check (M-P4) and the `set` trap (M-P8) are held by the unit file alone: no browser page names a bad specifier or assigns the wrapped properties.

## Part 2: the carries of wave 127

- **M1, the skip link.** The three skip links are three listeners on one element, the bar's `a.skip-link`; the review header's and the guided hero's exist only beside the bar's. So one listener of the navigation's own on that element spends the memory in every layout, and does nothing else: no mark, no focus change, no `onHash`. The lifecycle passes `bar.slots.skip` to the navigation. One listener rather than three, because a spend in the layouts' handlers beside the navigation's would be a guard no case can turn red. A case for each layout (default, review, guided) was red first, and three mutants (the listener removed, the link not passed, another event) are red.
- **M3, four cases** in `test/enhance-nav.test.ts`, each red for its mutant:
  - the library's own hold and keep do not spend the memory (K1, K2);
  - the skipped jump leaves the opening's mark to its own timer (F1, a re-armed half-time end);
  - a `goTo` to a target with no id spends it (G1);
  - a click or a focusin on the root does not spend it (C1, C2).
- **M4.** Rows C10, C12, C13, C14 and C18 of `place-mutations/part-3.md` now carry search strings that occur once in `assets/reader.css`, and each was measured again; the paragraph after that table gives the controls.
- **From round 1.**
  - **Cured: an anchor with nothing after it.** It marked itself, an empty span. It now lands on the block before it, in the root and in a container alike, unless that block is a `details` without `open` (a jump would open it) or `hidden`. Then it lands on its container when that is not the root, else on itself. Review fix: the first build put the container first, which would send a jump to the summary of a long `details`, or to the start of an unclosed one that the renderer closes at the end of the document. Five mutants (A1 to A5) are red.
  - **Left: nothing ties the `nav/names` layout snapshot to the mark's life.** The snapshot is taken at the harness's settle point, inside the 1.9 s mark. Tying it would change the layout harness or the case, which this wave may not move. The margin measured in wave 127 still holds, since the mark's timing did not change.
  - **Left: Chromium focuses the window before a reader's own focusin.** That is the engine's event order, and nothing in the library can change it. The unit cases hold the focusin guard, as wave 127's note says.
- **Assets.** The five enhance bundles grew 214 to 224 bytes each. The bootstrap, the guard, the stylesheets, the fonts and both Mermaid builds did not move.

## Size

One `x2` row, `{"design":"x2","total":5338218,"frame":4592892}`. Against `main`:

- total: +1 098 of the 427 409 left in the share (426 311 left after it);
- frame: +215 of the 47 373 left (47 158 left after it).

Part 1 adds nothing to the manifest.

## Goldens and layout snapshots

No render golden and no layout snapshot moved; `conformance/` is unchanged. The frame's wire and what it refuses are unchanged.

## Measurement

The local browser runs were Chromium. WebKit ran in the official Playwright container matching this repository's `playwright-core` (1.63.0), with the container's user set to the box user. Part 1's browser file and wave 127's `place.test.ts` and `frame-opening-mark.test.ts` passed in both engines. The layout corpus (280) passed in Chromium. The hosted CI runs both engines.

## ccrc D-9558 (issued by the coordinator for this landing): existing test files the wave edited

The brief said existing suites run unchanged, apart from an assertion a part names. The wave edited six existing test files and one script that a test runs. The first four only gained or re-pinned:

- `test/enhance-layouts.test.ts`: additions only (the review and guided skip-link cases).
- `test/enhance-nav.test.ts`: additions, plus the one replaced assertion below.
- `test/pack.test.ts` and `scripts/consumer-smoke.mjs`: `./frame`'s export list gains `mermaidPageModule`. Part 3 also moves the tarball name, as every version's preparation does.
- `test/frame-layouts.test.ts`: the hashes and lengths of the moved enhance bundles, the srcdoc pins and `MAX_SRCDOC_CHARS_DEFAULT` are re-measured, as at every landing that moves an asset.

Three replaced an assertion:

- `test/frame-document.test.ts`: `./frame`'s full export list gains `mermaidPageModule`. A new export cannot keep it.
- `test/readme.test.ts`: the count of runtime exports of `./frame`, `./host` and `./highlight` goes from 43 to 44. It still requires the README to name each one.
- `test/enhance-nav.test.ts`: the case "a lone anchor with nothing after it: itself, as before" now requires the block before the anchor. That is the round 1 cure the brief left to this wave. The behaviour came with wave 127 and was never released. The control case, an anchor alone in the root, still lands on the anchor itself.

D-9559 was issued and not used.
