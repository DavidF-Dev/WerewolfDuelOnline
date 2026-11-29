# Werewolf: Duel! Online: accessibility audit (WCAG 2.2 AA)

Date: 2026-11-29. Scope: `app/apps/web` at commit b124fd8. This audit was read-only: no repository file was changed.

**Method.** I read the code of the shell, the kit, the table, the tutorial, replay, forms and PWA parts. I ran the dev server (`http://localhost:5173`) and drove headless Chromium (the repo's Playwright 1.65.1) from scripts in the scratchpad. The runs covered:

- **Keyboard play:**
  - many rounds of a two-tab local game, every action by Tab, Enter or arrows;
  - the coached tutorial from How to play to the end.
- **Focus tracing:** after every phase change, sheet and dialog, I recorded the focused element, its size, its outline and whether it was covered.
- **Live regions:** a MutationObserver logged what each live region received, and when.
- **ARIA snapshots** of the main screens and gallery entries.
- **Layout:**
  - text-spacing override (1.4.12) at 320 px;
  - 200 % root text at 320 × 640;
  - landscape at 740 × 360.
- **Forced colours** emulation, and light and dark focus screenshots.
- **Token contrast** calculations.

**Not tested** (no hardware or software for it): NVDA, JAWS, VoiceOver and TalkBack themselves. Where a finding depends on how a screen reader behaves, it says so.

## Summary

| Severity | Count |
|---|---|
| Blocker | 0 |
| Serious | 3 |
| Moderate | 11 |
| Minor | 17 |

A whole game and the tutorial can be played by keyboard alone. The three Serious findings are all about what a screen-reader user hears, and when.

---

## Serious

### S1. Focus is lost and nothing is announced when the game starts
- **WCAG:** 2.4.3 Focus Order, 4.1.3 Status Messages.
- **Where:**
  - The table opening inside Host, Join (local) and, by the same code path, the online invite and join screens.
  - `src/screens/Table.svelte:196-225`: `focusPhase` moves focus only to a `[data-phase-focus]` or an enabled phase button. Otherwise it uses `(hadFocus ? instruction : null)`, and `hadFocus` is false on a freshly mounted table.
  - `src/table/LogDrawer.svelte:40-41`: events already held when the table opens are deliberately not read out.
- **Verified:** by a run.
  - The host had focus on "Copy code" while waiting.
  - When the guest joined, the host's focus was on `body`. So was the guest's, after Join was pressed.
  - The "Waiting for an opponent" status is removed. The heading changes to "Round 1" silently, and no live region speaks.
- **Who:** screen-reader users, who get no signal that the game has started, and keyboard users, whose next Tab starts from the top of the document.
- **Fix:** treat the table's first mount as a screen change.
  - Call `showScreenTop()` (focus the h1 "Round 1"), or focus the phase instruction, whenever the table replaces the waiting panel.
  - Also put a one-off "Game started: you are Player 1, Round 1, choose a character" into the table's status line. This parallels `rematchAnnouncement`.

### S2. The showdown is read out all at once, and "Next result" is then silent
- **WCAG:** 4.1.3 Status Messages, 1.3.2 Meaningful Sequence (the speech order does not match the stepped presentation).
- **Where:**
  - `src/table/LogDrawer.svelte:53-62`: every event that is not the seat's own goes into the polite `role="log"` as soon as it arrives.
  - `src/table/ShowdownList.svelte:258`: the stepped `<ol class="steps">` is not live, and `next()` only increments `stepped`.
- **Verified:** by a run. The live-region log of the host, round 1, at about 3.1 s:

  ```
  [log] Plans revealed. You play Hunter targeting the Wolf King ...
  [log] Your Hunter resolves.
  [instruction] Your Hunter is resolving: choose whether to spend a Cross to attack.
  [log] You make no attack ... / Your opponent's Wolf King resolves. / ... misses.
  [log] Round 1 ends. Your opponent takes the Badge. / The card set aside ... was the Wolfen.
  [instruction] The round is over.
  ```

  The visual list then waits for "Next result" (the default speed is step by step). Each press adds a line that no live region reads.
  - The same burst happens in the tutorial's showdown step: seven log lines at the same instant as the coach text.
  - "The round is over." was announced twice: it re-rendered after a Next press.
- **Who:** screen-reader users.
  - The core payoff of each round arrives as an uninterruptible queue of polite messages, mixed with the Hunter prompt.
  - The step-by-step control then gives no feedback at all.
  - Fast results are also cut, because only the last 8 events are kept (`ANNOUNCED = 8`); a round start that arrives in the same message can push earlier lines out.
- **Fix:**
  - Hold back showdown events from the announcer until the showdown list shows them. Drive the announcement from `onStepsShown`, so that each "Next result" (or each auto step) speaks exactly the newly shown step.
  - Announce "Round N ends …" with the round summary.
  - Do not re-announce an unchanged instruction.

### S3. Plan details in the reveal and showdown sides live only in a group's `aria-label`
- **WCAG:** 1.3.1 Info and Relationships, 4.1.2 Name, Role, Value.
- **Where:** `src/table/PlayerSide.svelte:65-99`, which is used by RevealPanel, PlanPanels and Replay.
  - `<div role="group" aria-label="You: Hunter targeting the Wolfen. Initiative 1. Acts first.">` holds the information.
  - Every visible line inside it is `aria-hidden`: who, initiative and the target chips.
  - The only child exposed is the card button, which names the card but not the targets, the side or the initiative.
- **Verified:** by code reading and an ARIA snapshot. The behaviour on a device was not tested.
- **Who:** mobile screen-reader users (VoiceOver on iOS, TalkBack) and some desktop browse-mode readers. These often skip a group's label when moving by swipe or arrow, so they would hear only "1, Hunter, Human …". Which side it is, the targets and the initiative order are then lost. These are the central facts of the reveal and the showdown.
- **Fix:**
  - Expose the text instead of hiding it: keep the visible lines in the accessibility tree, and drop the group label or keep it short ("Your side").
  - Alternatively, add a visually hidden `<p>` holding the full label inside the group.
  - Keep the card button, but give it `aria-describedby` pointing to that text.
  - Verify with VoiceOver on iOS and TalkBack.

---

## Moderate

### M1. The page title never changes
- **WCAG:** 2.4.2 Page Titled.
- **Where:** `src/settings/language.svelte.ts:63`. The title is set once, to `app-title`. `App.svelte` does not update it per route or per game state.
- **Verified:** by a run. Every screen is titled "Werewolf: Duel! Online".
- **Who:**
  - Screen-reader users switching tabs or windows.
  - Local play, which runs in two tabs of the same browser: host and guest tabs are indistinguishable.
  - Anyone returning to a background tab while waiting for their turn.
- **Fix:**
  - Set `document.title` to "<screen heading> · Werewolf: Duel! Online" on every route.
  - On the table, use "Round 3 · Your move" or "Round 3 · Waiting" for the phase.

### M2. After each phase change, many Tab presses are needed to reach the cards
- **WCAG:** 2.4.3 Focus Order.
- **Where:**
  - The focus code: `Table.svelte:217-224` moves focus to the instruction in the footer.
  - The DOM order is: menu, log, the 6 targets, the hand, then the phase bar.
- **Verified:** by a run.
  - At each new plan phase, focus is on "Choose a character" (in the footer, after everything else).
  - It took 8 to 10 Tabs to reach the first hand card, and 6 to 9 more to reach a target.
  - The user must pick from the hand (bottom) first, then go back up to the targets.
  - Sealing then needs about 9 more Tabs.
- **Who:** keyboard and switch users. With roughly 25 key presses per round, a game of 10 or more rounds takes hundreds of presses.
- **Fix:**
  - In the plan phase, focus the first offered hand card (`data-phase-focus`) rather than the instruction.
  - After choosing a character, move focus to the first allowed target.
  - Consider arrow-key roving within the target grid and the hand (`role="group"` with one tab stop each), or a "Jump to hand / targets / actions" skip control in the phase bar.

### M3. The phase instruction is focused and is also a live region, so it is read twice
- **WCAG:** 4.1.3 (chattiness), best practice.
- **Where:** `src/components/PhaseActions.svelte:56`, which is `aria-live="polite"` and `tabindex="-1"`, together with `focusPhase` focusing it.
- **Verified:** by a run. The live log showed "Waiting for your opponent." pushed to the live region, and focus moved to the same element at the same moment. Screen readers speak the focused element and then the queued live text.
- **Who:** screen-reader users.
- **Fix:** do one or the other. When focus is moved to the instruction, suppress the live update for that change (for example, render the live copy in a separate visually hidden status that is cleared when focus moves).

### M4. The coach's rich text is pushed into the live region in fragments
- **WCAG:** 4.1.3.
- **Where:** `PhaseBar.svelte:87-89`. The coach `RichText` is rendered inside the live instruction. It has no `aria-atomic` and no plain-text twin. Compare the plan summary, which correctly uses an `aria-hidden` rich copy plus a plain `visually-hidden` sentence (`PlanSheet.svelte:288-294`).
- **Verified:** by a run. The mutation records arrived as separate nodes, and not in reading order:

  ```
  "Hourglass" / "placed lowers initiative by 1. Place 0." / "Lower initiative acts first: your" / "is 3. …"
  ```

  Whether NVDA or VoiceOver read it scrambled was not verified.
- **Who:** screen-reader users in the tutorial, the first experience most will have.
- **Fix:** do as the plan summary does: render `aria-hidden` rich text plus a `visually-hidden` `plainText(coach.text)`, or set `aria-atomic="true"` on the instruction.

### M5. Card buttons that do nothing are announced as buttons
- **WCAG:** 4.1.2, 3.2.
- **Where:**
  - `CardButton.svelte:362-385` always renders a `<button>`.
  - `TargetGrid.svelte:43` passes no `onselect` until a character is chosen.
  - PlayerSide, RoundSummary, the hand outside the plan phase, and Replay also render inert cards.
- **Verified:** by a run. Before a character is chosen, the 6 target cards are focusable buttons with no description. Enter does nothing. The same applies to the card buttons in the plan sides and the round summary.
- **Who:** screen-reader and keyboard users, who press and get no result.
- **Fix:**
  - Give inert cards a description ("Choose a character first", or "Shows the card larger" for preview-only cards), as the coach's `description` already does.
  - Or expose them as non-button focusable items (for example `role="img"` with `tabindex="0"` when only the preview applies).

### M6. Opening the game log puts focus at the bottom of the sheet
- **WCAG:** 2.4.3.
- **Where:** `src/kit/Sheet.svelte:524-527`. It focuses the first button, link or input in the body. In the log sheet, that is "Full rules" at the bottom.
- **Verified:** by a run. The log sheet opened with focus on "Full rules" (y = 717 of 780). The log, the rules summary and the legend are all above it.
- **Who:** screen-reader and keyboard users. A screen reader starts reading after the log they opened the sheet to read.
- **Fix:** focus the sheet's heading (`tabindex="-1"`) or the log list, or for content sheets fall back to the Close button rather than the first control.

### M7. Replay steps announce only their position
- **WCAG:** 4.1.3.
- **Where:** `src/screens/Replay.svelte:180-181`. Only `replay-position` is a status. The "Events at this step" area is not live.
- **Verified:** by a run. Two ArrowRight presses announced only "Step 2 of 68, round 1" and "Step 3 of 68, round 1".
- **Who:** screen-reader users, who must leave the controls to read each step.
- **Fix:** include the step's events in the status ("Step 3 of 68, round 1: Your opponent seals a plan…"), or add a polite region for the step's events.

### M8. Card text is clipped under user text-spacing overrides
- **WCAG:** 1.4.12 Text Spacing.
- **Where:** `src/components/CardFace.svelte` (the ability text box has `overflow: hidden`, about line 289).
- **Verified:** by a run with the WCAG spacing override.
  - The ability text was clipped on 4 of 9 large cards and 9 of 13 medium cards in the cards gallery.
  - The large card is also the long-press and focus preview, so there is no visual fallback. Example: Wolf King "…costs a Fang", Witch "…the Fool".
  - At 320 px on the table, "Wolf Beauty" was cut in the target grid.
  - The app's own "Extra letter and line spacing" setting does not clip, because the cards adapt to it. A user stylesheet or bookmarklet does clip.
- **Who:** low-vision and dyslexic users with their own spacing styles.
- **Fix:** size the card text by measurement rather than a fixed box. Shrink to fit (the `fitText` action already exists), or let large and preview cards grow. At minimum, never clip the large preview card.

### M9. Phase focus targets show no focus indicator
- **WCAG:** 2.4.7 (spirit; not a strict failure, since they are not controls). Also the spec, §8.5.
- **Where:** `src/theme/base.css:181`, `AppBar.svelte:91`, `PhaseActions.svelte:90`.
- **Verified:** by a run. After sealing, confirming, and at each new phase, focus sat on `phase-instruction` with `outline: none`.
- **Who:** sighted keyboard users, who after every phase lose track of where focus is. The next Tab leaves the page or wraps to the menu.
- **Fix:** together with M2, prefer focusing a control, which shows its ring. If a non-control must take focus, show a subtle `:focus-visible` style on it, such as an underline or a left bar.

### M10. Small targets fall short of the project's own 44 px commitment
- **WCAG:** 2.5.8 passes (24 px). This is a gap against spec §8.5.
- **Where:**
  - Kit `small` buttons (`base.css:238-244`, `min-height: 0`): "Copy code", "Export", "Import", "Clear history", "Delete all data", "Learn to play" and the update banner's "Reload" measured 31 px tall.
  - The physical-game footer link is 15 px tall.
  - IconButtons draw at 32 px. They do have a 44 px `hit-area`, which is fine.
- **Verified:** by a run (bounding boxes).
- **Who:** users with tremor or motor impairments, especially on a phone.
- **Fix:** give `small` buttons the `hit-area` treatment, or `min-height: var(--target)`. Pad the footer link to 24 px or more.

### M11. Focus on parts the coach rings is shown only by a box-shadow
- **WCAG:** 2.4.7 in forced colours.
- **Where:** `src/screens/Table.svelte:558-568`. `.coach-ring` takes the outline with `!important`, and the focus is drawn as a `box-shadow`, which forced-colours mode removes.
- **Verified:** by code reading. Forced-colours emulation confirmed that other focus rings survive.
- **Who:** Windows Contrast Themes users in the tutorial, on exactly the elements they are told to use.
- **Fix:** under `@media (forced-colors: active)`, draw the focus with a second outline style (for example change the outline to `solid Highlight` on `:focus-visible`) or with a `border`.

---

## Minor

1. **Empty "App updates" landmark on every screen.** `UpdateBanner.svelte` and `Banner` always render a labelled region holding an empty status. This adds landmark clutter. Render the region only when an update is waiting, and keep a bare status node for the announcement.
2. **The phase bar's step text ("Plan", "Reveal"…) is outside every landmark.** It is a `p` next to the "Actions" region in the footer. Put it inside the region, or make the footer a labelled region.
3. **My area has no heading, unlike the opponent's.** The opponent strip has an h2 with their name; "You: Player 1" has none. Add a matching h2 for heading navigation. (`MyArea.svelte`)
4. **"Seal plan" is natively `disabled`.** It is removed from the tab order, so the "not a complete plan yet" description can't be reached by Tab. Use `aria-disabled`, as the other buttons do. (`PlanSheet.svelte:299-312`)
5. **The PIN and seat errors are not linked to their fields.** `aria-invalid` is set, but the `role="alert"` messages are not in `aria-describedby`. CodeField does this correctly. (`Rejoin.svelte:183-198, 177-179`)
6. **The QR code's accessible name is the raw URL.** A screen reader spells out a long link. Name it "QR code of the invite link"; the link is shown as text below anyway. (`QrCode.svelte:22`)
7. **"Dismiss" alone is ambiguous** on the newcomer card and the install card ("Dismiss" or "Close"). Use "Dismiss tutorial suggestion" or similar. (Focus after dismissing is handled well: it moved to "History".)
8. **"Describe table" has a grammar glitch:** "…Hourglasses: 0 and Holds the Badge." It also lives two steps deep, in the game menu. Consider a shortcut key or a button in the phase bar. Replay has no Describe at all.
9. **The marker change "+1 / −1" is 10 px and lasts 1.2 s.** It is also `aria-hidden`. Colour plus sign is good, but it is fleeting for low-vision users. The log covers it, so this is minor. Consider keeping the change marked until the next phase. (`MarkerCount.svelte`)
10. **The "Auto" showdown speed steps every 1.2 s with no pause.** It is opt-in, the default is step by step, and reduced motion makes it instant. So it is not a 2.2.2 failure by default, but add Pause or Step to the bar while Auto runs. (`ShowdownList.svelte:192-196`)
11. **The reconnect grace window is a time limit on the absent player.** It is set by the host to 5, 10 or 30 minutes, needs the opponent to confirm, and can be extended by "Keep waiting". This meets 2.2.1's adjustable and extend options. Document in How to play that switching apps closes the connection, because assistive-technology users who switch apps often may hit it.
12. **Low-contrast boundaries (`--line`):** 1.3 to 1.5:1 in light and dark on secondary buttons, unselected segments, the off switch track and panel borders. Text or ON/OFF labels identify every control, so this is not a strict 1.4.11 failure. Raising `--line` for control borders to 3:1 (as `--control-line` already is) would help low-vision users find controls.
13. **The fanned hand overlaps.** Each medium card's text is partly covered by its neighbour. The full text is in the accessible name and the preview, but low-vision users rely on the preview. Consider wrapping the hand at large text sizes.
14. **The context menu is suppressed on cards** (`CardButton.svelte:215`). Some users rely on the context menu for "Inspect", reading tools or "Speak selection". Consider allowing it on keyboard-invoked `contextmenu`.
15. **Mixed-language text:** "Werewolf: Duel!" and the publisher name appear in DE and JA pages with no `lang="en"`. Proper names are exempt, but marking `-game-name` with `lang="en"` helps Japanese voices. Language options correctly carry `lang`. The "System (English)" option's embedded name does not.
16. **Japanese:** `word-break: auto-phrase` and the taller line height are good. No ruby is offered for kanji such as 十字架 or 砂時計. This is not required for AA, but an optional furigana setting would help young or learning readers.
17. **Native modal behaviour:** Tab cycles out to the browser chrome (`body`) between the last and first control. This is expected for `<dialog>` and not a trap, but worth knowing for testers.

---

## Already good (brief)

- A complete local game and the tutorial are playable by keyboard alone. I found no keyboard traps.
- Escape closes the dialogs, sheets and the card preview, and focus returns to the opener: verified for the game menu, the log, the plan confirmation and the preview.
- **Dialogs:** native `<dialog>` with `showModal`, labelled. The confirm dialog focuses the safe answer ("Keep choosing"). The name prompt focuses its field.
- **Phase changes move focus well:** "Place 0 Hourglasses", "Next result", the Hunter choice and "Next round" were each focused automatically. Game over focuses the result heading.
- **Cards:**
  - Full, label-in-name accessible names that start with the visible initiative and name.
  - `aria-pressed` for the choice.
  - `aria-disabled` with a spoken and shown reason.
  - Keyboard focus opens the same large preview as a long press, so there is no long-press-only feature.
  - A tick and an outline, not colour alone. Faction is shown by an icon as well as colour, and there is a colour-blind pattern option.
- The plan summary uses an `aria-hidden` rich copy plus a plain-text sentence: the right pattern.
- **Live regions are mostly well scoped:**
  - opponent actions only, not your own echo;
  - a reconnect brings back the same offer silently;
  - the rematch announcement;
  - the pause status;
  - the update banner announces once across screens;
  - the countdown text is not live.
- Forms have programmatic labels and hints. `aria-invalid` with a linked error on the join code. `autocomplete="nickname"` on display names. Numeric input mode for the PIN. Paste allowed everywhere.
- **Accessible authentication (3.3.8):** codes can be pasted or arrive in the link, and a PIN-less "Ask to rejoin" exists.
- **Reflow:** no horizontal scroll at 320 px with spacing overrides on Home, Settings, Join, the rules and How to play. The fit table keeps the bar and the phase bar on screen and scrolls the middle (focusable when it scrolls). Landscape at 740 × 360 is still usable.
- **Motion:** the app's reduced-motion setting follows the system by default. It removes all animation and transitions, makes the showdown instant, keeps the marker changes as a still ring, and has a reduced-motion spinner.
- **Forced colours:** handled in about 10 components (step bars, pills, markers, spinner, cards).
- High-contrast themes reach 21:1 on lines.
- **Measured contrast:** focus 4.0 to 4.4:1 against the light backgrounds; accent text 5:1 or more; badge icon 3.7:1 or more.
- Stats uses real tables with row and column headers. History links have full descriptive names.
- The pseudo-locale is reachable only in development builds (the dev hook and the gallery).

---

## Prioritised recommendations

1. **Fix the start-of-game silence (S1).** It is cheap (one focus call and one status string) and affects every game, online and local.
2. **Re-plumb showdown announcements to follow the stepped list (S2).** This is the heart of the game for screen-reader users. It also removes the duplicate "round is over" and the 8-line truncation risk.
3. **Expose the reveal and showdown side text (S3), then verify with VoiceOver on iOS and TalkBack.** The spec targets phones first, and these screens carry the bluff's outcome.
4. **Cut the key presses per round (M2, M9).** Focus the first actionable card rather than the instruction, then add arrow-key roving or skip controls. This is the biggest keyboard and switch-access win, and it removes the invisible-focus problem.
5. **Fix the live-region hygiene (M3, M4).** Don't both focus and announce. Give the coach a plain-text twin.
6. **Make per-screen and per-turn page titles (M1).** Small and broad: it helps two-tab local play at once.
7. **Fix the inert-card semantics (M5), the log sheet's first focus (M6) and the replay step announcements (M7).**
8. **Make card text fit under user spacing (M8), and give small buttons full targets (M10) to honour the project's 44 px rule.**
9. **Fix the forced-colours focus on coached parts (M11), then work through the Minor list.**
10. **Run the manual screen-reader pass that §10 calls for** (NVDA with Chrome, VoiceOver on iOS with Safari, TalkBack with Chrome) on the plan, the reveal, the showdown and the tutorial, to confirm S2, S3 and M4 on real assistive technology.
