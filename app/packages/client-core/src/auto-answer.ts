import { attackWouldHit } from '@wwd/engine';
import type { Character, Command, Event, Seat } from '@wwd/engine';

/** An event with its sequence number, as the log holds it. */
export type SequencedEvent = readonly [number, Event];

/** What the Hunter's owner faces at its choice, from the public events of the round. */
export interface HunterOutlook {
  /** Whether spending the Cross would hit the opponent's character. */
  wouldHit: boolean;
  /** The opponent's character, which a hit would eliminate. */
  character: Character;
  /** How many target cards the Hunter's plan has. */
  targets: number;
}

/** What a line about an event needs from the events before it. */
export interface EventContext {
  /** For a Cross kept at the Hunter's choice: what the attack would have done. */
  hunter?: HunterOutlook;
}

const other = (seat: Seat): Seat => (seat === 'p0' ? 'p1' : 'p0');
const index = (seat: Seat): 0 | 1 => (seat === 'p0' ? 0 : 1);

/**
 * The outlook of `seat`'s Hunter from the events before `end`, back to this round's reveal; null
 * when the reveal is not among them or `seat` did not play the Hunter.
 */
export function hunterOutlook(
  events: readonly SequencedEvent[],
  seat: Seat,
  end: number = events.length,
): HunterOutlook | null {
  let eliminated = false;
  for (let i = end - 1; i >= 0; i--) {
    const kind = events[i]![1].kind;
    if ('potion_resolved' in kind) {
      const { victim, hit } = kind.potion_resolved;
      if (hit && victim === other(seat)) eliminated = true;
    } else if ('plans_revealed' in kind) {
      const { plans, order } = kind.plans_revealed;
      const mine = plans[index(seat)];
      if (mine.character !== 'hunter') return null;
      return {
        wouldHit: attackWouldHit(plans, order, seat, eliminated),
        character: plans[index(other(seat))].character,
        targets: mine.targets.length,
      };
    } else if ('round_started' in kind || 'segment_started' in kind) {
      return null;
    }
  }
  return null;
}

/** The position of the event numbered `seq` in `events`, which are in sequence order; -1 if absent. */
function position(events: readonly SequencedEvent[], seq: number): number {
  let low = 0;
  let high = events.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const at = events[mid]![0];
    if (at === seq) return mid;
    if (at < seq) low = mid + 1;
    else high = mid - 1;
  }
  return -1;
}

/** What the line for the event numbered `seq` needs from the events before it in `events`. */
export function eventContext(events: readonly SequencedEvent[], seq: number): EventContext {
  const at = position(events, seq);
  const kind = events[at]?.[1].kind;
  if (kind === undefined || !('attack_forfeited' in kind)) return {};
  const { seat, reason } = kind.attack_forfeited;
  if (reason !== 'declined') return {};
  const hunter = hunterOutlook(events, seat, at);
  return hunter === null ? {} : { hunter };
}

/** Which of a seat's choices its client makes for it, when the choice is no choice. */
export interface AutoAnswers {
  /** Keeps the Cross when the Hunter's attack would miss. */
  hunter: boolean;
  /** Places 0 Hourglasses when the seat holds none. */
  hourglasses: boolean;
}

const HOURGLASSES_ZERO: Command = { place_hourglasses: { n: 0 } };
const KEEP_CROSS: Command = { hunter_spend_cross: { spend: false } };

/**
 * The command `seat`'s client sends for it, or null when the seat must choose: placing 0
 * Hourglasses when that is its only move, and keeping the Cross when its Hunter would miss.
 */
export function autoAnswer(
  legal: readonly Command[],
  events: readonly SequencedEvent[],
  seat: Seat,
  answers: AutoAnswers,
): Command | null {
  const [only] = legal;
  if (
    answers.hourglasses &&
    legal.length === 1 &&
    typeof only === 'object' &&
    'place_hourglasses' in only &&
    only.place_hourglasses.n === 0
  ) {
    return HOURGLASSES_ZERO;
  }
  const asked = legal.some((cmd) => typeof cmd === 'object' && 'hunter_spend_cross' in cmd);
  if (answers.hunter && asked) {
    const outlook = hunterOutlook(events, seat);
    if (outlook !== null && !outlook.wouldHit) return KEEP_CROSS;
  }
  return null;
}
