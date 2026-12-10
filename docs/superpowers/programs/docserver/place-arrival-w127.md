# Where a reader arrives, library landing (wave 127): notes for the ledger

What the programme ledger should learn from this landing, for the coordinator to fold in. Five parts, one pull request from `main` at `59d4d18` (1.2.0). The mutation records are [`place-mutations/part-1.md`](../../plans/place-mutations/part-1.md) to [`part-5.md`](../../plans/place-mutations/part-5.md).

- **Scope.**
  - Part 1: a mark at the opening hash.
  - Part 2: a comment anchor's place is its heading.
  - Part 3: a static tint under reduced motion.
  - Part 4: `DocFrame.goto(id, from?, how?)` with `{ holdBar: false }`, and the wire's `hold: 'false'` on `goto`.
  - Part 5: focus goes back to a link the host took with the keyboard (ccrc D-9278).
  - No version surface, tag, release workflow or registry was touched. The CHANGELOG's `## Unreleased` entry is a minor by its policy (1.3.0 when released): a new argument and wire field, and moved asset hashes.
- **Part 1 is the default, not an option.** The seed has closed keys, so an option would be a seed field an older frame refuses, and the bootstrap had 87 bytes left. A host that also jumps at `ready` shows one mark, never two in sequence. A `goToHash` to a place whose mark is still on (that instance's own flash timer, not the class) does not draw it again; the jump still runs. Accepted trade-off: Back or Forward within 1.9 s to the same place does not restart the mark.
- **Part 2's place rule.**
  - The heading directly before the anchor, skipping a run of anchors, decided when the reader starts (before its controls sit between).
  - Otherwise the anchor's list item or quote, else the next block, else the anchor itself. No id is written, and `onHash` hears the id as written.
  - The anchor scroll margins count the heading's box per level, at phone width, in sans and for a numbered h2. Measured in Chromium: the heading's top was 6.73 px above the window's top on desktop and 1.34 px below it on a phone; both now land at 62 px (the 48 px bar plus 14). Anchor runs and numbered headings now land within 0.5 px.
  - Known misses, written in the stylesheet: a multi-line heading, the first h2 after the byline, an In short h2, and an anchor right after the title.
- **Part 3.**
  - Every mark kind shows `--accent-soft` with no animation.
  - A code block keeps its own ground and gets the ring only. Its ink is held to that ground, so a tinted ground would be a new pair, and that is a stop.
  - The lead-in strip of a changed block's bar keeps its rose.
  - No new colour or appearance slot.
- **Pre-existing, not changed (for a follow-up).** Without reduced motion, an `!important` ground beats the flash animation, so the fading mark does not show on:
  - a changed block (`.chg`);
  - the cells of a changed or flagged row (`tr.chg`, `tr.attn`, `tr.risk`);
  - a code block's ground.
- **Part 4 compatibility.**
  - The default `goto` message is byte-identical to 1.2.0's.
  - A frame older than this release refuses a `goto` that carries `hold` with the `keys` reason, so nothing happens there; an older host never sends `hold`.
  - A wrong-typed `hold` is refused with the `type` reason, and `hold` on another command name with `keys`.
  - On the host side, a bad `how` (not a plain object, an unknown or inherited key, a getter, or a non-boolean `holdBar`) is a `TypeError`.
  - `COMMAND_OPS` and `COMMAND_NAMES` are unchanged.
  - `conformance/bridge-cases.json` gains 8 cases (2 accepted, 6 refused). No existing verdict moved.
- **Part 5.** The frame tells by its own window `focus` event, so nothing is added to the wire. Measured in Chromium, through the real host and frame:
  - Before the change: a focusout from the link with no related target, then the window's blur, then its focus 22 ms later, and the active element is the body.
  - After the change: the link is the active element at the window's focus, and the scroll position is unchanged.
  - Known limits:
    - The first window focus spends the memory, so a host that never gives focus back but later focuses the frame briefly puts focus on the link first.
    - The byline's item links handle their own clicks and are not remembered.
    - Chromium fires the window's focus before the focusin of an element focused in the frame, so the browser case cannot reach the focusin guard. The unit cases hold that guard.
- **Size.** One `x2` growth row, `{"design":"x2","total":5336069,"frame":4591879}`. Against `main`:
  - total: +16 398 of the 444 858 left in the share;
  - frame: +11 110 of the 59 281 left.

  The bootstrap is 32 735 of its 32 768 bytes (33 left).
- **Goldens and layout snapshots.**
  - No render golden moved.
  - Five layout snapshots moved by one line each, by the coordinator's ruling (option A, no deviation number): `nav/names` in the default layout and in classic, editorial, review and guided. That case opens at `initialHash` and its scope lists `flash`, so its opening h2 now carries the opening mark.
  - The case is hostile, and its `.md` and options are unchanged.
- **Measurement.**
  - Browser runs were local Chromium, because WebKit cannot launch on the worker box directly. The hosted CI runs both engines.
  - The exception is the fix round of part 5. The first hosted run was red on both WebKit legs, because WebKit sends the window's `blur` before the link's `focusout` and Chromium sends them the other way round. That case was then measured in WebKit locally, in the official Playwright container. The order proved stable in each engine, and the case now holds each engine to its own order. The rows are in `part-5.md`.
