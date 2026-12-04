import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  Game,
  defaultRulesConfig,
  type Command,
  type Event,
  type EventKind,
  type Plan,
  type Seat,
} from '@wwd/engine';
import { loadEngineForNode } from '@wwd/engine/test-support';
import { encode, parseClientMessage, type ServerMessage } from '@wwd/protocol';
import { createInMemoryPair, type Transport } from '@wwd/transport';
import {
  autoAnswer,
  createLocaliser,
  eventContext,
  GameClient,
  hunterOutlook,
  type AutoAnswers,
  type SequencedEvent,
} from '../src/index.js';
import { Xorshift, flush, joinReferee, playOut, step, testReferee } from './helpers.js';

beforeAll(loadEngineForNode);

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
});

const BOTH: AutoAnswers = { hunter: true, hourglasses: true };
const ZERO: Command = { place_hourglasses: { n: 0 } };
const SPEND: Command = { hunter_spend_cross: { spend: true } };
const KEEP: Command = { hunter_spend_cross: { spend: false } };

const ev = (kind: EventKind): Event => ({ visibility: 'public', kind });

/** A round in which p0's Hunter targets `targets` and p1 plays `opponent`, resolving in `order`. */
function round(
  targets: Plan['targets'],
  opponent: Plan['character'] = 'wolfen',
  order: [Seat, Seat] = ['p0', 'p1'],
  potionHit = false,
): SequencedEvent[] {
  const kinds: EventKind[] = [
    { round_started: { round: 1, badge: 'p0' } },
    {
      plans_revealed: {
        plans: [
          { character: 'hunter', targets },
          { character: opponent, targets: [{ character: 'seer' }] },
        ],
        effective: [1, 4],
        order,
      },
    },
    ...(potionHit
      ? [{ potion_resolved: { target: opponent, victim: 'p1', hit: true, health_lost: 1 } }]
      : []),
    { character_resolved: { seat: 'p0', character: 'hunter' } },
  ] as EventKind[];
  return kinds.map((kind, i) => [i, ev(kind)]);
}

describe('hunterOutlook', () => {
  it('names the hit on a character that is still to act', () => {
    expect(hunterOutlook(round([{ character: 'wolfen' }]), 'p0')).toEqual({
      wouldHit: true,
      character: 'wolfen',
      targets: 1,
    });
  });

  it('is a miss with no target on the character, after it acted, or after the Potion', () => {
    expect(hunterOutlook(round(['fool']), 'p0')?.wouldHit).toBe(false);
    expect(hunterOutlook(round([{ character: 'wolf_king' }, 'fool']), 'p0')).toEqual({
      wouldHit: false,
      character: 'wolfen',
      targets: 2,
    });
    const acted = round([{ character: 'wolfen' }], 'wolfen', ['p1', 'p0']);
    expect(hunterOutlook(acted, 'p0')?.wouldHit).toBe(false);
    const potion = round([{ character: 'wolfen' }], 'wolfen', ['p0', 'p1'], true);
    expect(hunterOutlook(potion, 'p0')?.wouldHit).toBe(false);
  });

  it('is null for a seat that did not play the Hunter, or before the reveal', () => {
    expect(hunterOutlook(round([{ character: 'wolfen' }]), 'p1')).toBeNull();
    expect(hunterOutlook(round([{ character: 'wolfen' }]).slice(0, 1), 'p0')).toBeNull();
  });
});

describe('autoAnswer', () => {
  const events = round(['fool']);

  it('places 0 Hourglasses only when that is the one move', () => {
    expect(autoAnswer([ZERO], events, 'p0', BOTH)).toEqual(ZERO);
    expect(autoAnswer([ZERO, { place_hourglasses: { n: 1 } }], events, 'p0', BOTH)).toBeNull();
    expect(autoAnswer([ZERO], events, 'p0', { hunter: true, hourglasses: false })).toBeNull();
  });

  it('keeps the Cross only when the Hunter would miss', () => {
    expect(autoAnswer([SPEND, KEEP], events, 'p0', BOTH)).toEqual(KEEP);
    expect(autoAnswer([SPEND, KEEP], round([{ character: 'wolfen' }]), 'p0', BOTH)).toBeNull();
    expect(
      autoAnswer([SPEND, KEEP], events, 'p0', { hunter: false, hourglasses: true }),
    ).toBeNull();
  });
});

describe('the kept Cross line', () => {
  const l = createLocaliser('en');
  const kept = (events: SequencedEvent[], seat: Seat | null): string => {
    const seq = events.length;
    const all: SequencedEvent[] = [
      ...events,
      [seq, ev({ attack_forfeited: { seat: 'p0', reason: 'declined' } })],
    ];
    return l.renderEvent(all[seq]![1], seat, eventContext(all, seq));
  };

  it('says the targets would miss when none could hit, for both players', () => {
    expect(kept(round([{ character: 'wolf_king' }, 'fool']), 'p0')).toBe(
      'You make no attack: its targets would miss, so the Cross is kept.',
    );
    expect(kept(round(['fool']), 'p1')).toBe(
      'Your opponent makes no attack: its target would miss, so the Cross is kept.',
    );
  });

  it('says only that the Cross was kept when it would have hit', () => {
    expect(kept(round([{ character: 'wolfen' }]), 'p0')).toBe(
      'You make no attack: the Cross was kept.',
    );
  });

  it('has no context for other events', () => {
    const events = round(['fool']);
    expect(eventContext(events, 1)).toEqual({});
    expect(eventContext(events, 99)).toEqual({});
  });
});

/** A client with automatic answers wired to a hand-driven server end, recording what it sends. */
function scripted(answers: AutoAnswers | undefined): {
  client: GameClient;
  server: Transport;
  commands: Command[];
  reconnect(): void;
} {
  const client = new GameClient({ room: 'ABCDEF', ...(answers ? { autoAnswer: answers } : {}) });
  const commands: Command[] = [];
  const result = {
    client,
    server: undefined as unknown as Transport,
    commands,
    reconnect(): void {
      const [clientEnd, server] = createInMemoryPair();
      server.onMessage((text) => {
        const parsed = parseClientMessage(text);
        if (parsed.ok && parsed.msg.type === 'command') commands.push(parsed.msg.cmd);
      });
      result.server = server;
      client.attach(clientEnd);
    },
  };
  result.reconnect();
  cleanups.push(() => client.dispose());
  return result;
}

function send(server: Transport, msg: ServerMessage): void {
  server.send(encode(msg));
}

function offer(server: Transport, events: SequencedEvent[], legal: Command[]): void {
  send(server, {
    type: 'welcome',
    seat: 'p0',
    seat_token: 'a'.repeat(32),
    room: 'ABCDEF',
    config: defaultRulesConfig(),
    pin: '1234',
    game: 0,
  });
  send(server, {
    type: 'events',
    game: 0,
    from_seq: 0,
    events: events.map(([seq, event]) => [seq, event]),
    // Any view will do: these tests read only the offer.
    view: Game.create('0a'.repeat(32), defaultRulesConfig()).view({ seat: 'p0' }),
    legal,
    pending: { seats: ['p0'], kind: 'hunter_choice' },
  });
}

describe('GameClient automatic answers', () => {
  it('sends the answer once and offers nothing meanwhile', async () => {
    const { client, server, commands } = scripted(BOTH);
    offer(server, round(['fool']), [SPEND, KEEP]);
    await flush();
    expect(commands).toEqual([KEEP]);
    expect(client.current.legal).toEqual([]);
    offer(server, round(['fool']), [SPEND, KEEP]);
    await flush();
    expect(commands).toEqual([KEEP]);
    expect(client.current.legal).toEqual([]);
  });

  it('asks when the Hunter would hit, and answers nothing without the option', async () => {
    const asked = scripted(BOTH);
    offer(asked.server, round([{ character: 'wolfen' }]), [SPEND, KEEP]);
    await flush();
    expect(asked.commands).toEqual([]);
    expect(asked.client.current.legal).toEqual([SPEND, KEEP]);

    const manual = scripted(undefined);
    offer(manual.server, round(['fool']), [ZERO]);
    await flush();
    expect(manual.commands).toEqual([]);
    expect(manual.client.current.legal).toEqual([ZERO]);
  });

  it('leaves placing 0 Hourglasses to the player when told to, as in the tutorial', async () => {
    const { client, server, commands } = scripted({ hunter: true, hourglasses: false });
    offer(server, round(['fool']).slice(0, 1), [ZERO]);
    await flush();
    expect(commands).toEqual([]);
    expect(client.current.legal).toEqual([ZERO]);
  });

  it('answers again after a reconnect that brings back the same offer', async () => {
    const run = scripted(BOTH);
    offer(run.server, round(['fool']).slice(0, 1), [ZERO]);
    await flush();
    expect(run.commands).toEqual([ZERO]);
    run.reconnect();
    offer(run.server, round(['fool']).slice(0, 1), [ZERO]);
    await flush();
    expect(run.commands).toEqual([ZERO, ZERO]);
  });

  it('hands the choice back when the referee refuses the answer', async () => {
    const { client, server, commands } = scripted(BOTH);
    offer(server, round(['fool']), [SPEND, KEEP]);
    await flush();
    send(server, { type: 'error', code: 'rate_limited' });
    await flush();
    expect(client.current.legal).toEqual([SPEND, KEEP]);
    offer(server, round(['fool']), [SPEND, KEEP]);
    await flush();
    expect(commands).toEqual([KEEP]);
    expect(client.current.legal).toEqual([SPEND, KEEP]);
  });

  it('plays whole games against a referee without a refusal', async () => {
    for (const seed of [1, 2, 3]) {
      const referee = testReferee(seed, cleanups);
      const room = referee.createRoom(defaultRulesConfig());
      const clients = [0, 1].map(() => {
        const client = new GameClient({ room, autoAnswer: BOTH });
        const [clientEnd, serverEnd] = createInMemoryPair();
        referee.accept(serverEnd);
        client.attach(clientEnd);
        cleanups.push(() => client.dispose());
        return client;
      });
      await flush();
      await playOut(clients, new Xorshift(seed));
      for (const client of clients) {
        expect(client.current.errorCount).toBe(0);
        expect(client.current.replayVerified).toBe(true);
      }
      const kinds = clients[0]!.current.events.map(([, event]) => event.kind);
      expect(kinds.some((kind) => 'hourglasses_placed' in kind)).toBe(true);
    }
  });

  it('lets an automatic client play against one without automatic answers', async () => {
    const referee = testReferee(5, cleanups);
    const room = referee.createRoom(defaultRulesConfig());
    const auto = new GameClient({ room, autoAnswer: BOTH });
    const [clientEnd, serverEnd] = createInMemoryPair();
    referee.accept(serverEnd);
    auto.attach(clientEnd);
    cleanups.push(() => auto.dispose());
    await flush();
    const manual = joinReferee(referee, room, cleanups);
    await flush();
    await playOut([auto, manual], new Xorshift(5));
    expect(auto.current.errorCount + manual.current.errorCount).toBe(0);
  });
});

/** A transport that records the commands sent over it, and loses those `drop` picks. */
function recordingPair(commands: Command[]): {
  client: Transport;
  server: Transport;
  drop: (cmd: Command) => boolean;
} {
  const [clientEnd, serverEnd] = createInMemoryPair();
  const pair = {
    drop: (_cmd: Command): boolean => false,
    server: serverEnd,
    client: {
      send: (text: string) => {
        const parsed = parseClientMessage(text);
        if (parsed.ok && parsed.msg.type === 'command') {
          commands.push(parsed.msg.cmd);
          if (pair.drop(parsed.msg.cmd)) return;
        }
        clientEnd.send(text);
      },
      onMessage: (cb: (text: string) => void) => clientEnd.onMessage(cb),
      onClose: (cb: () => void) => clientEnd.onClose(cb),
      close: () => clientEnd.close(),
      get open() {
        return clientEnd.open;
      },
    } satisfies Transport,
  };
  return pair;
}

/** The automatic answers among `commands`: every placement of 0 and every kept Cross. */
const automatic = (commands: Command[]): Command[] =>
  commands.filter(
    (cmd) =>
      typeof cmd === 'object' &&
      (('place_hourglasses' in cmd && cmd.place_hourglasses.n === 0) ||
        ('hunter_spend_cross' in cmd && !cmd.hunter_spend_cross.spend)),
  );

/** The events of `client`'s seat that an automatic answer can make. */
const answeredEvents = (client: GameClient): number =>
  client.current.events.filter(([, { kind }]) => {
    const seat = client.current.seat;
    if ('hourglasses_placed' in kind) {
      return kind.hourglasses_placed.seat === seat && kind.hourglasses_placed.n === 0;
    }
    return (
      'attack_forfeited' in kind &&
      kind.attack_forfeited.seat === seat &&
      kind.attack_forfeited.reason === 'declined'
    );
  }).length;

describe('automatic answers against a referee', () => {
  /** Two clients with automatic answers seated in a fresh room, recording what each sends. */
  async function room(seed: number) {
    const referee = testReferee(seed, cleanups);
    const code = referee.createRoom(defaultRulesConfig());
    const sent: Command[][] = [[], []];
    const clients = [0, 1].map((i) => {
      const client = new GameClient({ room: code, autoAnswer: BOTH });
      const pair = recordingPair(sent[i]!);
      referee.accept(pair.server);
      client.attach(pair.client);
      cleanups.push(() => client.dispose());
      return client;
    });
    await flush();
    return { referee, code, clients, sent };
  }

  it('answers each decision once in a rematch game too', async () => {
    const { clients, sent } = await room(11);
    await playOut(clients, new Xorshift(11));
    for (const client of clients) client.requestRematch();
    await flush();
    expect(clients.map((c) => c.current.game)).toEqual([1, 1]);
    const before = sent.map((commands) => automatic(commands).length);
    await playOut(clients, new Xorshift(12));
    clients.forEach((client, i) => {
      expect(client.current.errorCount).toBe(0);
      expect(client.current.replayVerified).toBe(true);
      // Each automatic answer sent in the rematch made an event of the rematch; none was repeated.
      expect(automatic(sent[i]!).length - before[i]!).toBeLessThanOrEqual(answeredEvents(client));
    });
  });

  it('answers a decision again after going offline and back only if it was lost', async () => {
    const { referee, clients, sent } = await room(12);
    const rng = new Xorshift(12);
    let reconnects = 0;
    for (let i = 0; i < 5_000 && clients.some((c) => c.current.status !== 'game_over'); i++) {
      // Every few steps the first client loses its connection, its last answer with it.
      if (i % 7 === 3) {
        const pair = recordingPair(sent[0]!);
        referee.accept(pair.server);
        clients[0]!.attach(pair.client);
        reconnects += 1;
        await flush();
      }
      if (!(await step(clients, rng))) await flush();
    }
    expect(reconnects).toBeGreaterThan(3);
    for (const client of clients) {
      expect(client.current.status).toBe('game_over');
      expect(client.current.errorCount).toBe(0);
    }
  });

  it('sends a lost answer again on the new connection, once', async () => {
    const { referee, clients, sent } = await room(13);
    const rng = new Xorshift(13);
    // Plays until the first client answers by itself, over a connection that loses the answer.
    const lossy = recordingPair(sent[0]!);
    const first = clients[0]!;
    // An automatic answer is the one command sent while the client offers nothing.
    lossy.drop = () => first.current.legal.length === 0;
    referee.accept(lossy.server);
    clients[0]!.attach(lossy.client);
    await flush();
    let lost = 0;
    for (let i = 0; i < 2_000 && lost === 0; i++) {
      lost = automatic(sent[0]!).length;
      if (lost === 0 && !(await step(clients, rng))) await flush();
    }
    expect(lost).toBe(1);
    expect(clients[0]!.current.legal).toEqual([]);
    const back = recordingPair(sent[0]!);
    referee.accept(back.server);
    clients[0]!.attach(back.client);
    await flush();
    expect(automatic(sent[0]!)).toHaveLength(2);
    await playOut(clients, rng);
    for (const client of clients) expect(client.current.errorCount).toBe(0);
  });

  it('a seat rejoined on a new device answers for itself, and the old device no more', async () => {
    const { referee, code, clients, sent } = await room(14);
    const rng = new Xorshift(14);
    for (let i = 0; i < 6; i++) await step(clients, rng);
    const old = clients[1]!;
    const pin = old.current.pin;
    if (pin === null) throw new Error('no PIN');
    const device = new GameClient({ room: code, rejoin: { seat: 'p1', pin }, autoAnswer: BOTH });
    const deviceSent: Command[] = [];
    const pair = recordingPair(deviceSent);
    referee.accept(pair.server);
    device.attach(pair.client);
    cleanups.push(() => device.dispose());
    await flush();
    expect(device.current.seat).toBe('p1');
    expect(old.current.status).toBe('rejected');
    const oldSent = sent[1]!.length;
    const players = [clients[0]!, device];
    await playOut(players, rng);
    expect(sent[1]!.length).toBe(oldSent);
    for (const client of players) {
      expect(client.current.errorCount).toBe(0);
      expect(client.current.replayVerified).toBe(true);
    }
  });

  it('an unrelated error leaves an answer in flight alone', async () => {
    const { client, server, commands } = scripted(BOTH);
    offer(server, round(['fool']), [SPEND, KEEP]);
    await flush();
    expect(commands).toEqual([KEEP]);
    send(server, { type: 'error', code: 'not_pausable' });
    await flush();
    expect(client.current.legal).toEqual([]);
  });
});
