import { abilitySummary } from '@wwd/engine';
import type {
  Character,
  Command,
  Event,
  PendingKind,
  Plan,
  PlanView,
  PlayerView,
  Seat,
  TargetCard,
} from '@wwd/engine';
import {
  characterParts,
  createLocaliser,
  GrammarError,
  hunterOutlook,
  listForm,
  plainText,
  richMessage,
  type ClientStatus,
  type EventContext,
  type GameClientState,
  type HunterOutlook,
  type Localiser,
  type RichKinds,
  type RichPart,
  type StopReason,
} from '@wwd/client-core';
import { faction, initiative } from './cards.js';

export const characterName = (l: Localiser, c: Character): string =>
  l.t(`character-${c.replaceAll('_', '-')}`);

let english: Localiser | undefined;

/** The card's name as the English edition prints it, or null when `l`'s language is English. */
export function printedName(l: Localiser, card: TargetCard): string | null {
  if (l.language === 'en') return null;
  english ??= createLocaliser('en');
  return card === 'fool' ? english.t('card-fool') : characterName(english, card.character);
}

/** A character card's full accessible name, e.g. "Knight, initiative 3, Human". */
export const cardName = (l: Localiser, c: Character): string =>
  l.t('card-character', {
    character: c,
    initiative: initiative(c),
    faction: l.t(`faction-${faction(c)}`),
  });

/** A card button's accessible name, e.g. "3, Knight, Human. Gain an Hourglass, …". */
export const characterLabel = (l: Localiser, c: Character, shownInitiative: number): string =>
  l.t('card-name', {
    character: c,
    initiative: shownInitiative,
    faction: l.t(`faction-${faction(c)}`),
    ability: abilityText(l, { character: c }),
  });

const TEXT_MARKERS = ['cross', 'fang', 'hourglass', 'potion'] as const;
const TEXT_MARKER_KINDS: RichKinds = Object.fromEntries(
  TEXT_MARKERS.map((marker) => [marker, { marker }]),
);

const cardId = (card: TargetCard): string =>
  card === 'fool' ? 'fool' : card.character.replaceAll('_', '-');

const markerArgs = (l: Localiser): Record<string, string> =>
  Object.fromEntries(TEXT_MARKERS.map((marker) => [marker, l.t(`marker-${marker}`)]));

/** The ability text drawn on a card, with each marker it names marked out. */
export const cardText = (l: Localiser, card: TargetCard): RichPart[] =>
  richMessage(l, `card-text-${cardId(card)}`, markerArgs(l), TEXT_MARKER_KINDS);

/** A card's full ability, as it is read out with the card, e.g. "Gain an Hourglass, then …". */
export const abilityText = (l: Localiser, card: TargetCard): string =>
  l.t(`card-ability-${cardId(card)}`, markerArgs(l));

/** A card's full ability with each marker it names marked out. */
export const abilityParts = (l: Localiser, card: TargetCard): RichPart[] =>
  richMessage(l, `card-ability-${cardId(card)}`, markerArgs(l), TEXT_MARKER_KINDS);

export const targetName = (l: Localiser, card: TargetCard): string =>
  card === 'fool' ? l.t('card-fool') : cardName(l, card.character);

export const planText = (l: Localiser, plan: Plan): string => plainText(l.plan(plan));

/**
 * A plan as short rich text, such as "**Knight** → **Wolfen** + **Fool**", or the summary message's
 * id when a target cannot be named.
 */
export function planSummaryParts(l: Localiser, plan: Plan): RichPart[] {
  const character = plan.character;
  if (plan.targets.length === 0) {
    return richMessage(l, 'plan-summary-short-none', { character }, { character: 'character' });
  }
  const form = listForm(l, 'plan-summary-short');
  let names: RichPart[];
  try {
    names = plan.targets.flatMap((card, i) => {
      const name: readonly RichPart[] =
        card === 'fool'
          ? [{ character: l.t('plan-summary-fool', { ...form }) }]
          : characterParts(l, card.character, form);
      return i === 0 ? [...name] : [{ text: ' + ' }, ...name];
    });
  } catch (error) {
    if (error instanceof GrammarError) return [{ text: 'plan-summary-short' }];
    throw error;
  }
  return richMessage(
    l,
    'plan-summary-short',
    { character, targets: plainText(names) },
    { character: 'character', targets: { parts: names } },
  );
}

export function planStatus(l: Localiser, plan: PlanView): string {
  if (plan === 'none') return l.t('plan-status-none');
  if ('hidden' in plan) return l.t('plan-status-hidden', { count: plan.hidden.target_count });
  return l.t('plan-status-revealed', { plan: planText(l, plan.revealed) });
}

export function commandLabel(l: Localiser, cmd: Command): string {
  if (cmd === 'next_round') return l.t('command-next-round');
  if (cmd === 'resign') return l.t('cli-resign');
  if ('submit_plan' in cmd)
    return l.t('command-submit-plan', { plan: planText(l, cmd.submit_plan) });
  if ('place_hourglasses' in cmd) {
    return l.t('command-place-hourglasses', { n: cmd.place_hourglasses.n });
  }
  if ('choose_potion_target' in cmd) {
    return l.t('command-choose-potion-target', { card: cmd.choose_potion_target.card });
  }
  return l.t(
    cmd.hunter_spend_cross.spend
      ? 'command-hunter-spend-cross-yes'
      : 'command-hunter-spend-cross-no',
  );
}

/**
 * One line of the visible game log; the game start is shown without its seed commitment.
 * `before` is what the line needs from earlier events.
 */
export const logLine = (
  l: Localiser,
  event: Event,
  seat: Seat | null,
  before: EventContext = {},
): string =>
  'game_started' in event.kind ? l.t('log-game-started') : l.renderEvent(event, seat, before);

/** `logLine` with player and character names and markers marked out. */
export const logParts = (
  l: Localiser,
  event: Event,
  seat: Seat | null,
  before: EventContext = {},
): RichPart[] =>
  'game_started' in event.kind
    ? [{ text: l.t('log-game-started') }]
    : l.richEvent(event, seat, before);

export const statusText = (l: Localiser, status: ClientStatus): string =>
  l.t(`status-${status.replaceAll('_', '-')}`);

const REJECTION_IDS: Readonly<Record<string, string>> = {
  unknown_room: 'rejected-unknown-room',
  room_full: 'rejected-room-full',
  protocol_version: 'rejected-protocol-version',
  superseded: 'rejected-superseded',
  wrong_pin: 'rejected-wrong-pin',
  pin_locked: 'rejected-pin-locked',
};

/** Why the referee refused this client; `online` words a refusal it cannot name for a game server. */
export function rejectionText(l: Localiser, code: string | null, online = false): string {
  const id = code === null ? undefined : REJECTION_IDS[code];
  return l.t(id ?? (online ? 'rejected-other-online' : 'rejected-other'));
}

const INSTRUCTIONS: Readonly<Record<PendingKind, string>> = {
  plan: 'phase-plan',
  place_hourglasses: 'phase-reveal-hourglass',
  choose_potion_target: 'phase-reveal-potion',
  hunter_choice: 'phase-hunter-choice',
  next_round: 'phase-round-over',
  none: 'phase-none',
};

/** Whether the game was won in a showdown: every win but a resignation is decided in one. */
function endedInShowdown(state: GameClientState): boolean {
  const phase = state.view?.phase;
  return (
    typeof phase === 'object' && 'game_over' in phase && phase.game_over.reason !== 'resignation'
  );
}

/** What this seat's Hunter would do at the choice it is asked now; null when it is not asked. */
export function hunterChoice(state: GameClientState): HunterOutlook | null {
  if (state.seat === null || state.pending?.kind !== 'hunter_choice') return null;
  if (!state.legal.some((cmd) => typeof cmd === 'object' && 'hunter_spend_cross' in cmd)) {
    return null;
  }
  return hunterOutlook(state.events, state.seat);
}

/** The arguments of the question asked when the Hunter's attack would hit `character`. */
export const hunterQuestionArgs = (
  character: Character,
): { hunter: Character; character: Character } => ({
  hunter: 'hunter',
  character,
});

/**
 * The rule reminder at the Hunter's choice: what attacking would cost the opponent, given their
 * `health`, or only that it takes a Cross when the attack is not known to hit.
 */
export function hunterHint(l: Localiser, outlook: HunterOutlook | null, health: number): string {
  if (outlook?.wouldHit !== true) return l.t('hint-hunter-choice-ask');
  const { damage } = abilitySummary('hunter');
  return health <= damage
    ? l.t('hint-hunter-choice-wins')
    : l.t('hint-hunter-choice', { n: damage });
}

/** The one-line instruction for what this seat should do now. */
export function instructionText(l: Localiser, state: GameClientState): string {
  if (state.status === 'game_over' && endedInShowdown(state)) return l.t('phase-final-showdown');
  if (state.status !== 'playing') return statusText(l, state.status);
  if (state.legal.length === 0) return l.t('phase-waiting');
  const hunter = hunterChoice(state);
  if (hunter?.wouldHit === true) {
    return l.t('phase-hunter-choice-hit', hunterQuestionArgs(hunter.character));
  }
  return l.t(INSTRUCTIONS[state.pending?.kind ?? 'none']);
}

/** Each marker count of a player, in display order; the Potion and the Badge are said apart. */
export function markerLines(l: Localiser, player: PlayerView): string[] {
  return [
    l.t('count-health', { n: player.health }),
    l.t('count-cross', { n: player.cross }),
    l.t('count-fang', { n: player.fang }),
    l.t('count-hourglass', { n: player.hourglass }),
    ...(player.placed > 0 ? [l.t('count-placed', { n: player.placed })] : []),
  ];
}

const listFormats = new Map<string, Intl.ListFormat>();

/** `items` joined as a list, in the localiser's language. */
export function listText(l: Localiser, items: string[]): string {
  let format = listFormats.get(l.locale);
  if (format === undefined) {
    format = new Intl.ListFormat(l.locale, { type: 'conjunction' });
    listFormats.set(l.locale, format);
  }
  return format.format(items);
}

/** Describes a problem code: an engine message id, a protocol code, or a local message id. */
export function problemText(l: Localiser, code: string, online = false): string {
  if (code.startsWith('error-') || code.startsWith('problem-')) return l.t(code);
  if (code === 'rate_limited') return l.t('problem-rate-limited');
  return l.t(online ? 'problem-other-online' : 'problem-other');
}

/** Why an online connection stopped, or null when there is nothing to explain. */
export function stopReasonText(
  l: Localiser,
  reason: StopReason | null,
  lastError: string | null,
): string | null {
  if (reason === null) return null;
  if (reason === 'rejected') return rejectionText(l, lastError, true);
  return l.t(`stop-${reason.replaceAll('_', '-')}`);
}

/** A run of a message's text, and whether it is one of the names that stay in English. */
export interface NameRun {
  text: string;
  english: boolean;
}

/**
 * `text` split around the game's and the publisher's names, which are English in every language,
 * so that they can be marked as English; English text is one run.
 */
export function nameRuns(l: Localiser, text: string): NameRun[] {
  if (l.language === 'en') return [{ text, english: false }];
  const names = [l.t('game-name'), l.t('publisher-name')];
  const runs: NameRun[] = [];
  let rest = text;
  while (rest !== '') {
    let at = -1;
    let found = '';
    for (const name of names) {
      const index = rest.indexOf(name);
      if (index !== -1 && (at === -1 || index < at)) {
        at = index;
        found = name;
      }
    }
    if (at === -1) {
      runs.push({ text: rest, english: false });
      break;
    }
    if (at > 0) runs.push({ text: rest.slice(0, at), english: false });
    runs.push({ text: found, english: true });
    rest = rest.slice(at + found.length);
  }
  return runs;
}
