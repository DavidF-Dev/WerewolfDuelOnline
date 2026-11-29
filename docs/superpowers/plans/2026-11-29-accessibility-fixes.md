# Accessibility Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the 2026-11-29 accessibility audit's Serious and Moderate findings and its cheap Minor ones, so a game, the tutorial and replays work well with a screen reader, a keyboard and low vision.

**Architecture:** Four tasks, by kind of fix:
1. announcements (live regions follow what is shown);
2. semantics (what assistive technology is told);
3. keyboard and focus (fewer key presses, visible focus, page titles);
4. visual (text spacing, target size, contrast) and the docs.

Each task works on the existing Svelte components. Nothing changes in the engine or the protocol.

**Tech Stack:** Svelte 5, TypeScript, Fluent, Vitest, Playwright with axe.

**Spec:**
- `docs/superpowers/specs/2026-11-29-accessibility-fixes-design.md` (the scope and the calls).
- `docs/research/2026-11-29-accessibility-audit.md` (each finding's evidence, file:line and suggested fix).

## Global Constraints

- No git state changes by Claude; the owner commits.
- The engine and protocol stay unchanged.
- Every screen fits 360 × 640 and 390 × 844 at 100 % text with no scrolling, doesn't scroll sideways at 320 px, and stays whole at 150 % text with 24-character names, in EN, DE, JA and the pseudo-locale (spec §8.1).
- New text goes in Fluent in EN, DE and JA, in the same task that adds it. Sentence case, British English. New Japanese text uses only characters already in the committed font subsets; a fix must never need `fonts:ja`.
- Never information by colour alone. Reduced motion is respected. Screens look as they do today, except where a fix needs a visible focus or a larger target.
- Comments follow CLAUDE.md: one-line `//`, no file paths, no dependent comments.
- Playwright suites run one at a time. No downloads. Never touch Cloudflare.

## Review Focus

1. **Announcements across a whole online game.** Run two rounds through `e2e:online` with the live-region recorder. Expected: the start, each sealed plan, each placement and each showdown step are each announced exactly once, in order, and no text is announced twice. Covered by Task 1: `a two-round online game announces each thing once, in order`.
2. **The tutorial with a screen reader.** Expected: each coach step is announced once as a single sentence, and the showdown steps follow "Next result". Covered by Task 1: `the tutorial announces one coach sentence per step`.
3. **Keyboard play at 150 % text and in German** (longer labels, wrapped grids). Expected: the arrow keys follow the visual order in the target grid's rows. Covered by Task 3: `arrow keys follow the grid's rows at 150 % text`.
4. **Replays.** The replay screen uses the same sides and cards. Expected: the step's events are announced with its position, and preview-only cards aren't buttons. Covered by Task 1 (`a replay step announces its events`) and Task 2 (`replay cards are focusable images`).
5. **Windows contrast themes** on the coach ring, the new focus styles and the enlarged targets. Expected: every focused thing still shows a focus indicator. Covered by Task 3: `forced colours keep a focus indicator on ringed and phase-focus elements`.

---

### Task 1: Announcements (S1, S2, M3, M4, M7)

**Files:**
- Modify: `app/apps/web/src/table/LogDrawer.svelte` (the announcer), `table/ShowdownList.svelte`, `screens/Table.svelte` (`focusPhase`, the start of the game), `components/PhaseActions.svelte`, `table/PhaseBar.svelte` (the coach), `screens/Replay.svelte`, Fluent `ui.ftl` (three languages) for the start message.
- Create: `app/apps/web/e2e/live-regions.ts`, a recorder that collects every live-region change with a timestamp.
- Test: `e2e/announcements.spec.ts` (local), `e2e/announcements-online.spec.ts` (online), and unit tests beside each changed component.

**Interfaces:**
- Produces:
  - ```ts
    recordLiveRegions(page: Page): Promise<() => Promise<Array<{
      region: string;
      text: string;
      at: number;
    }>>>
    ```
  - Fluent `table-game-started` (args: `$seat`, `$round`, `$instruction`).

- [ ] **Step 1: Write the failing tests:**
  - `the game start moves focus to the heading and announces it once` (host and guest, local);
  - `showdown results are announced step by step with Next result`;
  - `round end is announced once, with the summary`;
  - `an unchanged instruction is not announced again`;
  - `a focused instruction is not also announced`;
  - `the tutorial announces one coach sentence per step`;
  - `a replay step announces its events`;
  - `a two-round online game announces each thing once, in order`.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement design decisions 1, 2 and 5.**
  - The announcer stops keeping only the last 8 lines. Each event is announced once.
  - With Showdown speed "instant" or reduced motion, every step is announced together, in order.
- [ ] **Step 4: Run `pnpm test`, `pnpm lint`, then `e2e` and `e2e:online`.** Expected: all pass.

### Task 2: Semantics (S3, M5, M6, minors 1–8 and 15)

**Files:**
- Modify:
  - `table/PlayerSide.svelte`, `components/CardButton.svelte`, `table/TargetGrid.svelte`, `table/RoundSummary.svelte`, `screens/Replay.svelte`, `kit/Sheet.svelte`, `components/UpdateBanner.svelte` and `kit/Banner.svelte`, `table/PhaseBar.svelte`, `table/MyArea.svelte`, `table/PlanSheet.svelte`, `screens/Rejoin.svelte`, `components/QrCode.svelte`;
  - the newcomer and install cards, the table description text, and `-game-name` usage;
  - Fluent text, in three languages.
- Test: unit tests beside each, plus `e2e/semantics.spec.ts`.

**Interfaces:**
- Produces: `CardButton` gains `mode: 'choose' | 'preview' | 'inert'`.
  - `choose` is today's button.
  - `preview` renders a focusable `role="img"` that still opens the preview on focus.
  - `inert` is `aria-disabled` with a reason.

- [ ] **Step 1: Write the failing tests:**
  - `a side's who, initiative and targets are in the accessibility tree` (an ARIA snapshot of the reveal and showdown sides);
  - `the card is described by its side's text`;
  - `targets before a character is chosen are aria-disabled with the reason`;
  - `preview-only cards are focusable images that open the preview`;
  - `replay cards are focusable images`;
  - `the log sheet opens with focus on its heading`;
  - one test per minor (1–8, 15) as the audit describes it, for example `no empty update landmark`, `Seal plan stays focusable while not ready`, `the PIN error is linked to its field`.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement design decisions 3, 6 and 10, and each minor's fix from the audit.**
  - New Fluent text: "Your side", "Opponent's side", "Choose a character first", "QR code of the invite link", and the clearer Dismiss labels, in three languages.
- [ ] **Step 4: Run `pnpm test`, `pnpm lint`, `e2e` and `e2e:online`.** Expected: all pass. The axe checks must stay green on every entry.

### Task 3: Keyboard and focus (M1, M2, M9, M11)

**Files:**
- Create: `app/apps/web/src/kit/roving.ts`, an attachment for arrow-key roving.
- Modify: `table/HandFan.svelte`, `table/TargetGrid.svelte`, `screens/Table.svelte` (`focusPhase`, titles), `App.svelte` and `settings/language.svelte.ts` (titles), `theme/base.css` and `components/PhaseActions.svelte` (focus style), the coach ring's CSS (forced colours).
- Test: `test/kit/roving.test.ts`, `e2e/keyboard.spec.ts`.

**Interfaces:**
- Produces: `roving(node: HTMLElement, opts: { items: string; columns?: () => number }): () => void`.
  - One Tab stop per group.
  - Arrow keys move between items, by rows and columns when there are columns; Home and End go to the ends.
  - Disabled items can be reached but not chosen.
  - It remembers the last item.

- [ ] **Step 1: Write the failing tests:**
  - `roving` unit tests (arrows, rows, Home/End, disabled items, remembering);
  - `a plan takes at most 8 key presses from a new phase to sealing` (Knight → one target → Seal);
  - `a new plan phase focuses the first offered hand card`;
  - `choosing a character focuses the first allowed target`;
  - `arrow keys follow the grid's rows at 150 % text`;
  - `every screen sets its page title`, with the table's "Round n · Your move / Waiting";
  - `phase focus targets show a focus indicator`;
  - `forced colours keep a focus indicator on ringed and phase-focus elements`.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement design decisions 4 and 7, M9's visible `:focus-visible` style on non-control focus targets, and M11's forced-colours focus.**
  - The tutorial's "only the taught move" still works with roving: disallowed items are reachable but `aria-disabled`.
- [ ] **Step 4: Run `pnpm test`, `pnpm lint`, `e2e` and `e2e:online`.** Expected: all pass.

### Task 4: Visual, and the docs (M8, M10, minor 12)

**Files:**
- Modify: `components/CardFace.svelte` (text never clipped), `theme/base.css` (`small` button hit area, `--line` on control borders to 3:1), the footer link, spec §8.5, `CLAUDE.md` (status), README if it mentions accessibility.
- Test: `e2e/text-spacing.spec.ts`, and layout checks for target sizes.

- [ ] **Step 1: Write the failing tests:**
  - `card text is never clipped under the WCAG text-spacing override`, for every card entry at 360 px and on the table at 320 px;
  - `small buttons have a 44 px hit area`;
  - `the footer link is at least 24 px tall`;
  - `control borders reach 3:1 in light and dark`.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement design decisions 8 and 9, and minor 12.**
  - Large and preview cards grow to fit their text; medium cards fit it with `fitText`.
  - Screens must still fit at 100 % text.
- [ ] **Step 4: Update the docs.**
  - Spec §8.5 records what was fixed and what is left (minors 9–11, 13, 14, 16), and that no manual screen-reader pass is planned (owner, 2026-11-29).
  - CLAUDE.md status: M5 is complete.
- [ ] **Step 5: Run `pnpm test`, `pnpm lint`, then `e2e --grep-invert @pseudo`, `e2e --grep @pseudo`, `e2e:online` and `e2e:pwa`, one at a time.** Expected: all pass.
