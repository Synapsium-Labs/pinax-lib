# A Mermaid module for a page, the carries of wave 127, and 1.3.0 prepared (wave 129): notes for the ledger

What the programme ledger should learn from this landing, for the coordinator to fold in. Three parts, one pull request from `main` at `d89b995` (wave 127's landing). The mutation records are [`w129-mutations/part-1.md`](../../plans/w129-mutations/part-1.md) and [`part-2.md`](../../plans/w129-mutations/part-2.md); the five re-measured rows of wave 127's part 3 are in [`place-mutations/part-3.md`](../../plans/place-mutations/part-3.md).

- **Scope.**
  - Part 1: `mermaidPageModule(specifier)`, a new export of `./frame`.
  - Part 2: the carries of wave 127's two reviews (the skip link, four cases, five mutation rows, an anchor with nothing after it).
  - Part 3: version 1.3.0 prepared, as 1.2.0 was. No tag, release workflow or registry was touched.

## Part 1: the Mermaid module for a page

- **The shape is the proposed one.** A pure function on `./frame`, the entry that already names the Mermaid file (its gate and its manifest), takes the specifier and returns the text. The package ships no file beside the build: a file could not carry the host's specifier, so it would be a second source that an import-map host cannot use, and it would add a manifest entry to the size share for nothing.
- **The specifier.** A string of 1 to 2048 characters, each a URL character but the quote (letters, digits and `- . _ ~ : / ? # [ ] @ ! $ & ( ) * + , ; = %`). Anything else is refused before any text is made: a non-string is a `TypeError`, the rest a `RangeError`. So the specifier ends neither the single-quoted literal (no quote, backslash or line terminator) nor a script element (no `<`). The text is plain ASCII with no `<`.
- **What a page gets** (as at the tip, after fix round 1). Mermaid's API with two defaults restored: drawing on load (the build object's own `startOnLoad` set to true, which is what Mermaid's load listener reads), and layout `dagre` in the site configuration, through `mermaidAPI.updateSiteConfig`, wherever the page named no global layout: once at import, and after each door that resets the configuration:
  - `initialize`;
  - `init` given a config (the module initialises, adds the default, then calls the build's `init` with no config; without one, Mermaid's `init` sets nothing, so the current configuration stands);
  - `mermaidAPI.initialize`. Mermaid's `mermaidAPI` is a frozen object, so a Proxy cannot answer for it; the module gives a frozen copy whose `initialize` adds the default.
  Every type that takes the global layout (flowcharts, state diagrams and the others whose own default is the left-out `elk`) gets `dagre`. A mindmap keeps its own `cose-bilkent` and a swimlane-beta its own `swimlane` (the module adds `swimlane: { layout: 'swimlane' }` beside the global default).
- **The page wins.** Its options reach the build as passed, the same object, an array or a string too. A global layout it names (any value but `undefined` and `null`: Mermaid's merge drops a `null`) is kept and nothing is added, so naming `elk` gets the build's error word for word, for a state diagram as for a flowchart. A swimlane layout it names is kept. `startOnLoad: false` draws nothing until `run`. A page that assigns `initialize`, `init` or `mermaidAPI` reads back its own value (a `set` trap); every other write goes to the build. Two exceptions, from how Mermaid merges configuration, written in the README: a layout named inside an array configuration is overridden by the default, and a `swimlane` given as a string gets `dagre` for a swimlane-beta.
- **Outside the defaults, written in the README.** A page's own `mermaidAPI.updateSiteConfig`; a diagram's own `%%{init}%%` or front matter layout. `mermaidAPI.globalReset()` changes what `getConfig()` reads back until the next drawing, which reads the site configuration again and is still laid out with `dagre` (measured; the first build's README said it lasted until the next initialize). The module sets the build's `startOnLoad`, so a page that runs the reader (`enhance` with `mermaid.load`) must not import it alongside the same build instance.
- **Known limits of the wrapper**, written in the README: it traps only `get` and `set`, so `Object.getOwnPropertyDescriptor(mermaid, 'initialize')` gives the build's own function, `delete mermaid.init` leaves the wrapper answering (it then throws, the build's own `init` being gone), and `Object.freeze(mermaid)` makes later reads of the three wrapped names throw.
- **The console's module.** It covers `initialize` only, and passes the layout default in the page's options. This one also covers `init` and `mermaidAPI.initialize`, leaves a mindmap's and a swimlane-beta's own layouts to them, passes the page's options as given, and has the `set` trap. A console that drops its copy at the next pin gains those.
- **Gates.** The unit file has 84 cases. The browser file has 13 cases per engine, passed in Chromium locally and in WebKit in the official Playwright container (1.63.0): the import alone draws three figures on load (two flowcharts and a state diagram); `initialize({ startOnLoad: true })`; `false` until `run`; theme and curve kept; `elk` for a flowchart and for a state diagram, each with the build's error and the page going on; `init`; `mermaidAPI.initialize`; an import map with an opaque name under a policy that lists the map's hash; and four cases where a mindmap and a swimlane-beta keep their own layouts (drawn on load, and after each of the three doors), each compared with the same source drawn under the named `cose-bilkent`, `swimlane` and `dagre`.
- **Mutants.** 23 rows in `w129-mutations/part-1.md`, each red in the behavioural unit cases (the whole-text pin excluded), each also recording the browser file's result; no row is held by the pin alone. Rows that no browser page reaches (the null and empty-string rules, the specifier check, the freeze, the two traps, the swimlane guard, the options passed as given, the `init` guard) are held by the unit file alone.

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
- **Assets.** The five enhance bundles grew 215 (`enhance.js`), 219 (`enhance-guided.js`, `enhance-review.js`), 221 (`enhance-editorial.js`) and 224 bytes (`enhance-classic.js`), 1 098 in all; fix round 1's `summary` rule adds 33 bytes to each (see Fix round 1). The bootstrap, the guard, the stylesheets, the fonts and both Mermaid builds did not move.

## Size

One `x2` row, `{"design":"x2","total":5338383,"frame":4592925}`, measured again at fix round 1 and replacing the round's first measurement (5338218, 4592892) rather than adding a second row. Against `main`:

- total: +1 263 of the 427 409 left in the share (426 146 left after it);
- frame: +248 of the 47 373 left (47 125 left after it).

Part 1 adds nothing to the manifest.

## Goldens and layout snapshots

No render golden and no layout snapshot moved; nothing under `conformance/` moved but this wave's one row in `conformance/size/growth.json`. The frame's wire and what it refuses are unchanged.

## Measurement

The local browser runs were Chromium. WebKit ran in the official Playwright container matching this repository's `playwright-core` (1.63.0), with the container's user set to the box user. Part 1's browser file and wave 127's `place.test.ts` and `frame-opening-mark.test.ts` passed in both engines. The layout corpus (280) passed in Chromium. The hosted CI runs both engines. Fix round 1 measurements are in its section below and in the mutation files.

## ccrc D-9558 (issued by the coordinator for this landing): existing test files the wave edited

The brief said existing suites run unchanged, apart from an assertion a part names. The wave edited six existing test files and one script that a test runs. The first four only gained or re-pinned:

- `test/enhance-layouts.test.ts`: additions only (the review and guided skip-link cases).
- `test/enhance-nav.test.ts`: additions, plus the one replaced assertion below.
- `test/pack.test.ts` and `scripts/consumer-smoke.mjs`: `./frame`'s export list gains `mermaidPageModule`. Part 3 also moves the tarball name, as every version's preparation does.
- `test/frame-layouts.test.ts`: the hashes and lengths of the moved enhance bundles, the srcdoc pins and `MAX_SRCDOC_CHARS_DEFAULT` are re-measured, as at every landing that moves an asset.

Three replaced an assertion:

- `test/frame-document.test.ts`: `./frame`'s full export list gains `mermaidPageModule`. A new export cannot keep it.
- `test/readme.test.ts`: the count of runtime exports of `./frame`, `./host` and `./highlight` goes from 43 to 44. It still requires the README to name each one.
- `test/enhance-nav.test.ts`: the case "a lone anchor with nothing after it: itself, as before" now requires the block before the anchor. That is the round 1 cure the brief left to this wave. Both rules for a comment anchor, the heading before it and the place of one with no heading before it, are new in 1.3.0: at 1.2.0 every comment anchor was its own place, a lone one with nothing after it included. The control case, an anchor alone in the root, still lands on the anchor itself.

## Fix round 1 (review of the first hand-off)

Each item of the coordinator's fix round, by its number. The mutation rows are in `w129-mutations/part-1.md` and the fix-round section of `part-2.md`. The test files edited in this round are ones the D-9558 list above already names; every edit to them in this round adds cases or assertions, apart from the lone-anchor assertion of F6, which is made exact.

- **F1, a type's own layout (fixed, (a) for both types).** Measured first in Chromium with the checked build and no layout named anywhere: a mindmap draws with its own `cose-bilkent` and a swimlane-beta with its own `swimlane` (each figure's node placements equal the same source drawn under that layout named, and differ from it drawn under `dagre`); both layouts are in the build. Behind the first build of the module both drew with `dagre`: the module's `dagre` went in as the page's own options, so Mermaid read it as the page's choice (a mindmap takes `cose-bilkent` only when the page named none), and a global layout in the site configuration beats the swimlane's own default. The module now sets its default with `mermaidAPI.updateSiteConfig` after the page's own call and passes the page's options as given; it adds `swimlane: { layout: 'swimlane' }` beside the global `dagre` unless the page named a swimlane layout. Both types got (a): four browser cases (on load, and after each door) draw a mindmap and a swimlane-beta with their own layouts, red against the first build. State diagrams got (b): their own default is `elk`, left out of the build, so they are laid out with `dagre`, pinned by the cases that draw a state diagram. Every earlier case still holds on all three doors. The module's calls: one `updateSiteConfig` at import (no `initialize` there any more) and one after each configuring call that names no global layout. The review of this fix found that a `null` layout and a few `swimlane` values lost the defaults (Mermaid's merge drops `null`): the rule is now "named" for any value but `undefined` and `null`, as Mermaid reads it, and the README names the two exceptions left (a layout inside an array configuration; a `swimlane` given as a string). It also found that `globalReset()` lasts only until the next drawing, and the README now says so. No size moved for F1: the module is not in the frame manifest.
- **F2.** The note's last line, which named the unused number, is deleted. The number stays unused and is written nowhere in the tree or in any commit message.
- **F3.** The skip cases (the default layout in `test/enhance-nav.test.ts`; the review and guided layouts in `test/enhance-layouts.test.ts`) now assert after the click that nothing in the root holds the mark and no mark timer is queued, that the host's hash callback was not called, that the focus calls and the active element are exactly the bar's own (and the layout's own, in review and guided), that `scrollIntoView` was called exactly as those listeners call it, and that nothing scrolled the window or an element otherwise (`scrollTo`, `scroll`, `scrollBy`, and the `scrollTop` and `scrollLeft` setters are spied). The reviewer's four variants are red (S4 marks the root, S5 calls the hash callback, S6 and S6b focus the root, S7 scrolls the window), and so are the review of this fix's four further scroll variants (S7b to S7f).
- **F4.** The figures now match the tree: the five bundles' growth in the original landing (215, 219, 219, 221 and 224 bytes), `conformance/` (this wave's one growth row), and the CHANGELOG's size sentence, which now gives the growth measured from 1.2.0 once (the enhance bundles 2 179 to 2 226 bytes, both reader stylesheets 10 432 bytes, the bootstrap 54 bytes) in place of two sentences that counted the same bytes twice.
- **F5.** One sentence, replacing a false one in the D-9558 entry above (the number's definition is otherwise unchanged), and one in the CHANGELOG: both rules for a comment anchor are new in 1.3.0; at 1.2.0 every comment anchor was its own place.
- **F6.** The case for a closed `details` is titled for what it builds, and a hidden paragraph before an anchor last in the root has its own case, red for A4's variant. The lone-anchor case pins where and how the scroll went again (the reader's own scroll to the block's position less the gap, smooth, and no `scrollIntoView`).
- **F7.** Each row of `part-1.md` says what turns it red: the behavioural unit cases (the whole-text pin excluded), the browser file, and the pin. Small behavioural cases were added where the review found only the pin held a row: the empty-string layout is kept (a falsy check instead of the `null` rule), `mermaidAPI` is frozen, and the get trap answers the build's own inherited names. No row is held by the pin alone.
- **F8.** The page's configuration reaches the build as passed, the same value, an array or a string included (a case each, on each door, red against the first build). The Proxy's other traps are left as they are and named in the README as the wrapper's known limits.
- **F9 (fixed, no golden or layout snapshot moved).** A `details` element's own `summary` (its first `summary` child) counts as focusable, so a jump to it focuses it without `tabindex="-1"` and it stays in the tab order. A case was red first; a second case, from the review of this fix, keeps the rule narrow (a second `summary`, and one inside a `div` in a `details`, still get `tabindex="-1"` and the focus). Each enhance bundle grows 33 bytes for it.
- **F10.** `test/readme.test.ts` ties the README's status line to `package.json`'s version; with the status line at `1.2.0` it is red.

Size after this round: one row, replaced, as in the Size section above (total +1 263, frame +248 against `main`, `x2`).
