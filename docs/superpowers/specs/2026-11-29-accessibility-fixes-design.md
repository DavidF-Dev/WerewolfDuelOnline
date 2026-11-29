# Accessibility fixes — design

**Date:** 2026-11-29
**Status:** approved by the owner 2026-11-29
**Milestone:** M5 "Reach", the accessibility pass (the last M5 project).
**Source:** the audit `docs/research/2026-11-29-accessibility-audit.md` (WCAG 2.2 AA, 2026-11-29). Finding ids below (S1–S3, M1–M11, minor n) are the audit's. Each finding's evidence and suggested fix are there; this note records what is in scope and the calls the audit left open.

## Intent

Make a whole game, the tutorial and replays comfortable with a screen reader, a keyboard or switch, and low vision, on phones first. The audit found no blockers, but three serious problems hit every round for screen-reader users.

## Goals

- Every audit finding of Serious and Moderate severity is fixed.
- The cheap Minor findings are fixed too: minors 1–8, 12 and 15.
- Each fix has a test that fails without it.

## Non-goals (left for the owner to pick up later)

- Minor 9: keeping the marker "+1 / −1" visible until the next phase.
- Minor 10: a Pause control while Showdown speed is "Auto".
- Minor 11: documenting the reconnect grace window in How to play.
- Minor 13: wrapping the fanned hand at large text sizes.
- Minor 14: allowing the context menu on cards.
- Minor 16: an optional furigana setting for Japanese.
- Minor 17: needs no change.

## Anti-goals

- Hiding information from one group to help another; for example, announcements must not be removed, only re-timed.
- New visual design: the screens look as they do today, except where a fix needs a visible focus or a larger target.
- Information by colour alone; motion that ignores Reduced motion.

## Constraints

- Every screen still fits 360 × 640 and 390 × 844 at 100 % text, in all three languages (spec §8.1).
- New text goes in Fluent in English, German and Japanese. New Japanese text uses characters already in the font subsets (otherwise `fonts:ja` needs the owner's yes again).
- No engine or protocol change.

## Decisions (the audit offered options; these are my calls)

1. **S2, showdown announcements:** showdown events are held back from the game log's live region until the showdown list shows their step. Each "Next result" (or auto step) announces exactly the newly shown step. The round-end lines are announced with the round summary. An unchanged instruction is never announced again. The other live text, such as plans sealed and Hourglasses placed, stays as it is. Events after the first unshown result wait with it, so the log stays in order: for example, an opponent's request for the next round is read once the results before it have been shown.
2. **S1, the game starting:** the table's first mount counts as a screen change. Focus moves to the bar's heading ("Round 1"), and the status line announces once that the game has started, saying your seat and the first thing to do.
3. **S3, the reveal and showdown sides:** the visible lines (You/Opponent, Initiative, the target chips) are exposed to assistive technology instead of hidden. The group keeps a short label ("Your side" / "Opponent's side"), the target chips are a list, and the card is described by the side's text through `aria-describedby`. The description is the side's whole sentence ("You: Knight targeting the Wolfen. Initiative 4. Acts first."), so it repeats the exposed lines on purpose: it is the one place that says the showdown order, and a card reached alone (by Tab or a swipe) is understood without its neighbours. The list holds every target, including those whose chips don't fit; the "+n" chip is only for the eye.
4. **M2, getting to the cards:** the hand and the target grid each become **one Tab stop with arrow keys inside** (a roving tab index). On a new plan phase, focus moves to the first card you can choose in your hand. After a character is chosen, focus moves to the first allowed target. Seal plan follows the targets in Tab order. This replaces focusing the instruction in the plan phase. The plan's focus order is hand, targets, Seal plan (the hand comes first in the DOM; the targets are still drawn above it). Each group is a named list holding one Tab stop: the last item focused, or the first that can be chosen. Up and Down move by the grid's laid-out rows, Left and Right by one card (running on into the next row), Home and End to the ends; cards that can't be chosen are reached, `aria-disabled`. Focus the app moves to a card opens no larger card over the table; arrow keys and Tab do. The round-1 opening keeps the heading (decision 2), and Tab from it reaches the hand at its first offered card.
5. **M3 and M4, read once:** when focus moves to the instruction, its text isn't also pushed to a live region. Coach text is announced as one plain-text sentence, with the rich text `aria-hidden`, as the plan summary already does.
6. **M5, cards that do nothing:**
   - Target cards before a character is chosen are `aria-disabled`, with the reason "Choose a character first" read out. They still look normal, as now.
   - Cards that only open the larger preview are no longer buttons. They are focusable images whose accessible name is the card, and focus still opens the preview.
7. **M1, page titles:** "<screen heading> · Werewolf: Duel! Online" on every screen. At the table: "Round 3 · Your move" or "Round 3 · Waiting · Werewolf: Duel! Online"; in the tutorial: "Tutorial · Werewolf: Duel! Online". Home, whose heading is the app's name, is titled with the name alone. Keyboard focus on a heading or line the app focuses (not a control) is shown by an underline, and in forced colours a ringed part's focus turns its dashed ring solid in `Highlight` (M9, M11).
8. **M8, text spacing:** card text is never clipped. The large and preview cards grow to fit their text, and the medium cards fit it with the existing `fitText` shrinking. This holds under a reader's own spacing style and under the app's extra spacing setting, which also clipped. Medium card text shrinks in `fitText`'s steps to 60 %. A card's name keeps the owner's 75 % floor, but while its letters are spaced out it may shrink to 60 %, since 75 % cut "Wolfsschönheit" and "Dorfbewohner"; at normal spacing nothing changes. Spacing is set in em on each part of a card, so a part shrunk to fit spaces its letters in proportion. Labels are fitted again when a style sheet is added, as a bookmarklet adds one.
9. **M10, target size:** `small` buttons get the 44 px hit area (as icon buttons already have) without changing how they look. The footer's physical-game link gets at least 24 px of height. Every kit button already carried the `hit-area` class, so `small` buttons had the 44 px area; the audit measured their drawn boxes. A test now guards it. The link is padded by 4 px above and below, with negative margins of the same size, so its line and the footer keep their height.
10. **M6, the log sheet:** content sheets focus their heading on opening, not their first control.

## Testing

- **Live regions:** a test helper records what each live region receives and when, so tests can assert exactly what is announced.
- **Keyboard:** e2e tests count the key presses for a plan, from a new phase to sealing.
- **Unit tests** for every changed component.
- **Coverage:** the existing layout, wide and axe suites cover every changed gallery entry in every language.
- **No manual screen-reader pass:** the owner doesn't plan one (2026-11-29). The automated live-region, ARIA-snapshot and axe checks stand in for it. Findings the audit marked as unverified on real assistive technology (S3, M4) are fixed by following established patterns, and stay unverified on devices.
