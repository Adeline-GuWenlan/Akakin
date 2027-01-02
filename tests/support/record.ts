/** Plays a seeded match in a real room, clock included, and lets the match log write it. Time is a number here. */
import type { MatchOptions } from '../../src/engine/match';
import type { MatchState } from '../../src/engine/types';
import { Room, type RoomOptions } from '../../src/server/room';
import { SEATS } from '../../src/shared/seats';
import { inPlace } from './draw';
import { seededRandom, type Style } from './players';

/** Names that cannot come up by chance in a file. */
export const NAMES = ['Zebedee', 'Quillon', 'Xanthippe', 'Wolfgang'] as const;
export const ROOM_ID = 'zyxwvutsrqpn';

export interface Recorded {
  room: Room;
  /** The state at the end of each hand, as the server had it. */
  ends: MatchState[];
  hands: number;
}

/**
 * One in fifty decisions runs into the clock. `hands` stops the server in the middle of the hand with that number, after a few
 * actions. `watch` is called before every action.
 */
export function recordMatch(
  { match, seed, choose, hands = Infinity }: { match: MatchOptions; seed: number; choose: Style; hands?: number },
  options: Pick<RoomOptions, 'recordMatch' | 'recordDeal' | 'extraRound' | 'timeLimit'>,
  watch: (room: Room) => void = () => {},
): Recorded {
  let now = Date.UTC(2031, 3, 6, 7, 8, 9) + seed * 1_000_000;
  const ends: MatchState[] = [];
  const log = options.recordMatch;
  const room = new Room(ROOM_ID, {
    ...options,
    now: () => now,
    newMatch: () => match,
    drawSeats: inPlace,
    ...(log && {
      recordMatch: (start) => {
        const write = log(start);
        return (state, notes) => (ends.push(state), write(state, notes));
      },
    }),
  });
  const act = (seat: (typeof SEATS)[number], action: object) =>
    room.apply(seat, { v: 1, seat, epoch: room.epoch, seq: room.nextSeq(seat), ...action } as Parameters<Room['apply']>[1]);
  for (const seat of SEATS) room.claim(seat, NAMES[seat]);
  for (const seat of SEATS) act(seat, { type: 'set_ready', ready: true });
  act(0, { type: 'start_match' });

  const random = seededRandom(seed);
  let dealt = 1;
  let shuffle = room.view(0).table!.shuffleId;
  let inHand = 0;
  while (room.phase === 'table') {
    watch(room);
    const views = SEATS.map((seat) => room.view(seat).table!);
    if (views[0]!.shuffleId !== shuffle) {
      shuffle = views[0]!.shuffleId;
      dealt += 1;
      inHand = 0;
    }
    inHand += 1;
    if (dealt === hands && inHand > 9) {
      room.close();
      break;
    }
    const asked = views.filter((view) => view.decision);
    now += Math.floor(random() * 4_000);
    // Somebody else's time may have run out meanwhile.
    if (room.expire()) continue;
    // Nobody is asked while the server discards after a riichi.
    if (asked.length === 0 || random() < 0.02) {
      now = Math.max(now, room.nextDeadline()!);
      room.expire();
      continue;
    }
    const view = asked[Math.floor(random() * asked.length)]!;
    act(view.you, { type: 'play', decision: view.decision!.id, action: choose(view, random) });
  }
  return { room, ends, hands: dealt };
}
