# Where a reader arrives, library landing (wave 127): notes for the ledger

What the programme ledger should learn from this landing, for the coordinator to fold in. Five parts, one pull request from `main` at `59d4d18` (1.2.0). The mutation records are [`place-mutations/part-1.md`](../../plans/place-mutations/part-1.md) to [`part-5.md`](../../plans/place-mutations/part-5.md).

- **Scope.**
  - Part 1: a mark at the opening hash.
  - Part 2: a comment anchor's place is its heading.
  - Part 3: a static tint under reduced motion.
  - Part 4: `DocFrame.goto(id, from?, how?)` with `{ holdBar: false }`, and the wire's `hold: 'false'` on `goto`.
  - Part 5: focus goes back to a link the host took with the keyboard (ccrc D-9278).
  - No version surface, tag, release workflow or registry was touched. The CHANGELOG's `## Unreleased` entry is a minor by its policy (1.3.0 when released): a new argument and wire field, and moved asset hashes.
- **Part 1 is the default, not an option.** The seed has closed keys, so an option would be a seed field an older frame refuses, and the bootstrap had 87 bytes left. A host that also jumps at `ready` shows one mark, never two in sequence, however late `ready` comes (review fix round 1, F1: the frame posts `ready` after its diagrams settle, unbounded, and after the face probe, up to 1.5 s, so in a document with diagrams the opening's 1.9 s mark can be over before the host's jump arrives).
  - The rule is tied to the opening, not to the mark's timer: the instance remembers the place its opening marked, and the host's first jump (`goToHash`, which the frame's `goto` reaches) to that same place draws no mark. Everything else that jump does is unchanged.
  - What spends the memory: the host's first jump whatever its target (any arm: `from`, the top, an id that names nothing, an id), any jump inside the document (`goTo`: a link, `j` or `k`, the quick jump) and destroy.
  - The reader's own scroll or input does not spend it. Without a jump the host's history has not moved, so the host's jump to that place is the opening repeated. A scroll rule would also be spent by the opening itself: the landing's pin, relayout and keep scroll the page too, and no scroll event says who moved it. Every reader jump already goes through `goTo`.
  - Known limit: the memory has no time limit, so a host that does not jump at `ready` and whose first jump, much later, goes to the opening's place (its own outline, say) gets that jump without a mark.
  - Every other jump marks its place, and a mark that is on starts again, as in 1.2.0 (F6: the first build's rule skipped a host jump to any place whose mark was on, so a host jump within 1.9 s of an in-frame jump to the same place did not restart the mark; that regression is gone).
- **Part 2's place rule.**
  - The heading directly before the anchor, skipping a run of anchors, decided when the reader starts (before its controls sit between).
  - Otherwise the anchor's list item or quote, else the next block, else the anchor itself. No id is written, and `onHash` hears the id as written.
  - The anchor scroll margins count the heading's box per level, at phone width, in sans and for a numbered h2. Measured in Chromium: the heading's top was 6.73 px above the window's top on desktop and 1.34 px below it on a phone; both now land at 62 px (the 48 px bar plus 14). Anchor runs and numbered headings now land within 0.5 px.
  - Known misses, written in the stylesheet: a multi-line heading, the first h2 after the byline, an In short h2, and an anchor right after the title.
- **Part 3.**
  - Every mark kind shows `--accent-soft` with no animation.
  - A code block keeps its own ground and gets the ring only. Its ink is held to that ground, so a tinted ground would be a new pair, and that is a stop.
  - The lead-in strip of a changed block's bar keeps its rose.
  - A changed code block in a hosted root keeps the hosted four-stripe bar beside the ring (review fix round 1, F8: the first build's rule drew the unhosted two-stripe bar there for the mark's 1.9 s). Only that one rule needed a hosted variant: the others set a ground only, or exclude `.chg`, and were measured in both engines.
  - No new colour or appearance slot.
- **Pre-existing, not changed (for a follow-up).** Without reduced motion, an `!important` ground beats the flash animation, so the fading mark does not show on:
  - a changed block (`.chg`);
  - the cells of a changed or flagged row (`tr.chg`, `tr.attn`, `tr.risk`);
  - a code block's ground.
- **Part 4 compatibility.**
  - The default `goto` message is byte-identical to 1.2.0's.
  - A frame older than this release refuses a `goto` that carries `hold` with the `keys` reason, so nothing happens there; an older host never sends `hold`.
  - A wrong-typed `hold` is refused with the `type` reason, and `hold` on another command name with `keys`.
  - On the host side, a bad `how` (not a plain object, an unknown own key, a getter, or a non-boolean `holdBar`) is a `TypeError`; an inherited `holdBar` is not read, so the default message is sent.
  - `COMMAND_OPS` and `COMMAND_NAMES` are unchanged.
  - `conformance/bridge-cases.json` gains 8 cases (2 accepted, 6 refused). No existing verdict moved.
- **Part 5.** It acts for any host that gives `onLink` (`enhance()` on a page as well as the frame). The frame tells by its own window `focus` event, so nothing is added to the wire. Measured in Chromium, through the real host and frame:
  - Before the change: a focusout from the link with no related target, then the window's blur, then its focus 22 ms later, and the active element is the body.
  - After the change: the link is the active element at the window's focus, and the scroll position is unchanged.
  - Known limits:
    - The first window focus spends the memory, so a host that never gives focus back but later focuses the frame briefly puts focus on the link first.
    - The byline's item links handle their own clicks and are not remembered.
    - Chromium fires the window's focus before the focusin of an element focused in the frame, so the browser case cannot reach the focusin guard. The unit cases hold that guard.
- **Size.** One `x2` growth row, `{"design":"x2","total":5337120,"frame":4592677}`. Against `main`:
  - total: +17 449 of the 444 858 left in the share (427 409 left after it);
  - frame: +11 908 of the 59 281 left (47 373 left after it).

  Review fix round 1 added 1 051 to the total and 798 to the frame (the hosted tint rule, 720, and the opening's memory, 78), within the same one row.

  The bootstrap is 32 735 of its 32 768 bytes (33 left).
- **Goldens and layout snapshots.**
  - No render golden moved.
  - Five layout snapshots moved by one line each, by the coordinator's ruling (option A, no deviation number): `nav/names` in the default layout and in classic, editorial, review and guided. That case opens at `initialHash` and its scope lists `flash`, so its opening h2 now carries the opening mark.
  - The case is hostile, and its `.md` and options are unchanged.
- **Measurement.**
  - Browser runs of the first build were local Chromium, because WebKit cannot launch on the worker box directly. The hosted CI runs both engines.
  - From the part 5 fix round on, WebKit was run locally in the official Playwright container matching this repository's `playwright-core` (1.63.0). Review fix round 1 ran its gates in both engines: `place.test.ts` 37, `place-tint-hosted.test.ts` 3, `frame-opening-mark.test.ts` 2, `frame-focus-back.test.ts` 4, `frame-goto-hold.test.ts` 3 and the layout corpus 280, each passed in each engine. The corpus had passed 280 in WebKit three times alone and once beside a loaded unit run before this round.
  - The opening's mark goes on and off exactly as before this round (only what a later host jump does changed), so the snapshot margin measured for the five `nav/names` cases still holds.
  - The exception is the fix round of part 5. The first hosted run was red in the WebKit run of both Node legs (22 and 24), because WebKit sends the window's `blur` before the link's `focusout` and Chromium sends them the other way round. That case was then measured in WebKit locally, in the official Playwright container. The order proved stable in each engine, and the case now holds each engine to its own order. The rows are in `part-5.md`.

## ccrc D-9552 (issued by the coordinator for this landing): existing test files the wave edited

The brief said existing suites run unchanged; the coordinator's first ruling relaxed that for the five `nav/names` snapshots only. The wave edited eight existing test files. Five of them only gained or widened:

- `test/enhance-styles.test.ts` and `test/host-mount.test.ts`: additions only.
- `test/browser/frame-host-page.ts` (a helper, not a suite): two type lines widened (the `onPlace` callback name and the frame's `goto`), plus additive options.
- `test/enhance-seams.test.ts`: the case for the window's listeners now covers six events, `onFocus` added; nothing was dropped.
- `test/frame-protocol.test.ts`: the `command` key list and the `goto` type pin gain `hold`, and the refusal model learns `hold`. The `jump` case that counts three keys now also requires no `hold`, because a new three-key `jump` case with `hold` exists.

Three replaced an assertion of 1.2.0:

- `test/frame-layouts.test.ts`: the asset hashes, policy hashes, srcdoc pins and enhance size are re-measured, because the assets moved, as at every landing that moves them.
- `test/enhance-nav.test.ts`: the 1.2.0 case "initialHash ... no flash" now requires the opening mark. That is part 1's change of default, which the brief asked for.
- `test/frame-runtime.test.ts`: the one assertion loosened. In 1.2.0 the reader's `goto` arguments had no `from` key when the message had none (`Object.hasOwn(args, 'from') === false`). Dispatch now always hands `{ id, from, holdBar }`, with `from` and `holdBar` undefined when absent, so the assertion became "`from` is undefined". Behaviour and wire are unchanged: the reader reads an undefined key as absent. Restoring absence would cost bootstrap bytes, and 33 are left. The coordinator accepted the widened argument object (review fix round 1, F4), on condition that the suite pins what is now true: the default `goto` and the `hold` case are checked for exactly the keys `id`, `from` and `holdBar`, so a stray key reds.
