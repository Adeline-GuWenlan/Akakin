/**
 * Tiles that move. The table itself always shows the new position at once, and nothing waits for a move: this only draws copies
 * over it, hides the tile below a copy until that has landed, and lets the others close up from where they were. Everything is
 * a Web Animation, so nothing is left on an element when it has ended.
 */
import { Component, createRef } from 'react';
import type { PublicEvent } from '../../engine/types';
import type { TileId } from '../../engine/tiles';
import type { TableView } from '../../shared/protocol';
import { positionOf, type Position, type Seat } from '../../shared/seats';
import { FADE, GOLD, TIMES, TURN, arrival, closeFrames, comeFrames, copyFrames, edgeFrames, flight, pathOf, shadeFrames, type Aloft, type Place, type Way } from './motion';

interface Props {
  table: TableView;
  online: boolean;
  phone: boolean;
}

/** One tile of a row that shows its back to you, or lies open in an Open Riichi */
interface Standing {
  el: Element;
  place: Place;
  back: boolean;
  drawn: boolean;
}

/** Where the tiles that can move are seen now, also in the middle of a move */
interface Seen {
  own: Map<string, Standing>;
  rows: Map<Position, Standing[]>;
  melds: Map<Element, Place>;
  /** The tile that is called now, in its river */
  called: Place | null;
}

interface Copy {
  /** The tile, if it can be found again under this name */
  id: string | null;
  target: Element;
  to: Place;
  at: (p: number) => Aloft;
  way: Way;
  parts: HTMLElement[];
  clock: Animation;
  hidden: Animation;
}

/** Something of the page that moves itself */
interface Mover {
  animations: Animation[];
  shade: HTMLElement | null;
  /** It closes up in your own hand, where you may be pressing it. */
  own: boolean;
  /** It passes over the others. */
  far: boolean;
}

const POSITIONS: readonly Position[] = ['bottom', 'right', 'top', 'left'];
const CLOSING = { delay: 0, duration: 300 };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const same = (a: Place, b: Place) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.25;

export class Moves extends Component<Props> {
  private readonly over = createRef<HTMLDivElement>();
  private readonly under = createRef<HTMLDivElement>();
  private readonly copies = new Set<Copy>();
  private readonly movers = new Map<Element, Mover>();
  /** The connection was lost, so the next view may be about anything. */
  private stale = false;
  private release: ReturnType<typeof setTimeout> | undefined;

  override render() {
    return (
      <>
        <div ref={this.under} className="moves under" aria-hidden />
        <div ref={this.over} className="moves" aria-hidden />
      </>
    );
  }

  override componentDidMount() {
    // The first use of this code takes a browser much longer than the next ones. It should not be in the first move.
    const here: Place = { x: 0, y: 0, w: 1, flat: 1, turn: 0, down: 0 };
    for (const at of [flight(here, here, { side: 'bottom', open: [0, 1] }), arrival(here, 1)]) for (let i = 0; i < 5; i++) shadeFrames(pathOf(at), 1, 1);
    addEventListener('resize', this.finish);
    document.addEventListener('visibilitychange', this.finish);
    calm.addEventListener('change', this.finish);
    this.stage.addEventListener('pointerover', this.pass, true);
    addEventListener('pointerdown', this.press, true);
    addEventListener('pointerup', this.letGo, true);
    addEventListener('pointercancel', this.letGo, true);
  }

  override componentWillUnmount() {
    this.finish();
    removeEventListener('resize', this.finish);
    document.removeEventListener('visibilitychange', this.finish);
    calm.removeEventListener('change', this.finish);
    this.stage.removeEventListener('pointerover', this.pass, true);
    removeEventListener('pointerdown', this.press, true);
    removeEventListener('pointerup', this.letGo, true);
    removeEventListener('pointercancel', this.letGo, true);
  }

  /** The last moment before the page changes: a tile leaves from where it is seen, raised or still in the air. */
  override getSnapshotBeforeUpdate({ table: before }: Props): Seen | null {
    const { table } = this.props;
    const moves =
      table.events.no === before.events.no + 1 && table.shuffleId === before.shuffleId && !table.result && !before.result && !this.stale && !document.hidden && !calm.matches;
    return moves ? this.look(table) : null;
  }

  override componentDidUpdate({ table: before }: Props, _: unknown, seen: Seen | null) {
    const { table, online } = this.props;
    if (seen) this.move(before, seen);
    else if (table.events.no !== before.events.no || table.shuffleId !== before.shuffleId) this.finish();
    if (!online) this.stale = true;
    else if (table !== before) this.stale = false;
  }

  /** Everything lies where it belongs, now. */
  private readonly finish = () => {
    clearTimeout(this.release);
    for (const copy of this.copies) this.land(copy);
    for (const el of this.movers.keys()) this.stop(el);
  };

  private land(copy: Copy): void {
    this.copies.delete(copy);
    copy.clock.onfinish = null;
    copy.hidden.cancel();
    for (const part of copy.parts) part.remove();
  }

  private stop(el: Element): void {
    const mover = this.movers.get(el);
    this.movers.delete(el);
    for (const animation of mover?.animations ?? []) animation.cancel();
    mover?.shade?.remove();
    // It has come to rest under the pointer, and nothing else would say so.
    if (mover?.far && el.matches(':hover')) el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
  }

  /** After a discard the pointer still lies on the hand. The drawn tile that passes below it does not light up all of its kind. */
  private readonly pass = (event: PointerEvent) => {
    const tile = (event.target as Element).closest('.own-tile');
    if (tile && this.movers.get(tile)?.far) event.stopPropagation();
  };

  /** A click needs a tile that stays under the pointer. So the hand stands still for as long as it is pressed, but never for long. */
  private readonly press = (event: PointerEvent) => {
    if (!(event.target as Element).closest?.('.own-hand')) return;
    for (const { own, animations } of this.movers.values()) {
      for (const animation of own ? animations : []) {
        const { currentTime } = animation;
        animation.pause();
        // Now, and not with the next frame
        animation.currentTime = currentTime;
      }
    }
    clearTimeout(this.release);
    this.release = setTimeout(this.letGo, 400);
  };
  private readonly letGo = () => {
    clearTimeout(this.release);
    for (const { own, animations } of this.movers.values()) if (own) for (const animation of animations) if (animation.playState === 'paused') animation.play();
  };

  // --- Looking ---

  private get stage(): HTMLElement {
    return this.over.current!.parentElement!;
  }
  private area = (position: Position): Element => this.stage.querySelector(`.seat-area.${position}`)!;
  private meldsOf = (position: Position): Element => (position === 'bottom' ? this.stage.querySelector('.own-melds')! : this.area(position));

  /** Where the table is on the screen now, and how many pixels one of its own takes there. Two fingers may be enlarging it. */
  private seen() {
    const { left, top, width } = this.stage.getBoundingClientRect();
    return { left, top, scale: width / parseFloat(getComputedStyle(this.stage).width) };
  }

  /** In pixels of the table, as the player at `position` sees it */
  private place(el: Element, position: Position, stage = this.seen()): Place {
    const { scale } = stage;
    const box = el.getBoundingClientRect();
    const across = position === 'left' || position === 'right', sideways = el.classList.contains('sideways');
    const [w, h] = across === sideways ? [box.width, box.height] : [box.height, box.width];
    return {
      x: (box.left + box.width / 2 - stage.left) / scale,
      y: (box.top + box.height / 2 - stage.top) / scale,
      w: w / scale,
      flat: (h / w) * 0.75,
      turn: TURN[position] - (sideways ? 90 : 0),
      down: TURN[position],
    };
  }

  private look({ events, players, you }: TableView): Seen {
    const stage = this.seen();
    const standing = (el: Element, position: Position): Standing => ({
      el,
      place: this.place(el, position, stage),
      back: el.classList.contains('back'),
      drawn: el.closest('.drawn') !== null,
    });
    const own = new Map<string, Standing>();
    // Only where something happens
    const acting = new Set(events.list.flatMap((event) => ('seat' in event ? [positionOf(you, event.seat)] : [])));
    if (acting.has('bottom')) for (const el of this.stage.querySelectorAll<HTMLElement>('.own-hand .tile')) own.set(el.dataset.tile!, standing(el, 'bottom'));
    const rows = new Map<Position, Standing[]>();
    const melds = new Map<Element, Place>();
    for (const position of acting) {
      if (position !== 'bottom') rows.set(position, [...this.area(position).querySelectorAll('.backs > .tile, .row-of-backs > .tile')].map((el) => standing(el, position)));
      for (const el of this.meldsOf(position).querySelectorAll('.meld .tile')) melds.set(el, this.place(el, position, stage));
    }
    // The page may show it still in its river, or already in the meld.
    const call = events.list.find(({ type }) => type === 'chi' || type === 'pon' || type === 'daiminkan') as Extract<PublicEvent, { seat: Seat }> | undefined;
    const meld = call && players[call.seat]!.melds.at(-1)!;
    const flying = meld && [...this.copies].find(({ id }) => id === meld.called);
    const lying = meld && this.area(positionOf(you, meld.from!)).querySelector(`.river [data-tile="${meld.called}"]`);
    const called = flying ? aloft(flying) : lying ? this.place(lying, positionOf(you, meld.from!)) : null;
    return { own, rows, melds, called };
  }

  // --- Moving ---

  private move(before: TableView, seen: Seen): void {
    const { table, phone } = this.props;
    const { events, players, you } = table;
    const now = this.look(table);
    /** Everything is measured before anything starts, because a move changes what is measured. */
    const ends: (() => void)[] = [];
    const starts: (() => void)[] = [];
    const closing = new Map<Position, { delay: number; duration: number }>();
    const arrived = new Set<Element>();
    const launched = new Set<Element>();
    const unit = phone ? 0.75 : 1;

    const launch = (target: Element | null | undefined, position: Position, from: Place | undefined | null, way: Way, delay: number, duration: number, face?: Element) => {
      if (!target || !from) return;
      const to = this.place(target, position);
      launched.add(target);
      starts.push(() => this.launch(target, from, to, way, delay, duration, face));
    };
    /**
     * Where a tile of a hand leaves from. Of the others you see only backs: from the drawn one if the view says that it was
     * drawn, and otherwise from the middle of the row, wherever the tile really stood.
     */
    const leave = (position: Position, tiles: readonly TileId[], drawn: boolean): (Place | undefined)[] => {
      if (position === 'bottom') return tiles.map((tile) => seen.own.get(tile)?.place);
      const row = seen.rows.get(position)!;
      const last = row.at(-1);
      const backs = row.filter((tile) => tile.back && !tile.drawn);
      const first = Math.max(0, Math.floor((backs.length - tiles.length) / 2));
      const gone = drawn && last?.drawn ? [last] : backs.slice(first, first + tiles.length);
      seen.rows.set(position, row.filter((tile) => !gone.includes(tile)));
      return gone.map(({ place }) => place);
    };

    // One message may hold several events. Each begins when the one before it is half over.
    let start = 0;
    for (const event of events.list) {
      if (!('seat' in event)) continue;
      const { seat } = event, position = positionOf(you, seat);
      const { melds, discards } = players[seat]!;
      const others = position !== 'bottom';
      if (event.type === 'draw') {
        const tile = others ? now.rows.get(position)!.find(({ drawn }) => drawn) : table.drawn && now.own.get(table.drawn);
        if (tile) {
          const delay = start;
          arrived.add(tile.el);
          // After a kan it may be the same back that has just come.
          const again = this.movers.has(tile.el);
          if (again) ends.push(() => this.stop(tile.el));
          starts.push(() => this.arrive(tile.el, again ? this.place(tile.el, position) : tile.place, (others ? 46 : 118) * unit, delay, unit));
        }
        start += TIMES.draw / 2;
      } else if (event.type === 'discard') {
        const { drawn, riichi } = discards.findLast(({ tile }) => tile === event.tile)!;
        const time = riichi ? TIMES.riichi : TIMES.discard;
        const target = this.area(position).querySelector(`.river [data-tile="${event.tile}"]`);
        const [from] = leave(position, [event.tile], drawn);
        launch(target, position, from, { side: position, open: [others ? 0 : 1, 1], turning: target?.classList.contains('sideways') ? [0, 0.5] : [0.1, 0.7] }, start, time);
        closing.set(position, { delay: start + 0.4 * time, duration: 0.95 * time });
        start += time / 2;
      } else if (event.type !== 'riichi') {
        const time = TIMES.call;
        const area = this.meldsOf(position);
        const find = (tile: TileId) => area.querySelector(`.meld [data-tile="${tile}"]`);
        const way: Way = { side: position, bend: 0.1, arrive: -0.08, open: [others ? 0 : 1, 1] };
        if (event.type === 'kakan') {
          const meld = melds.find(({ type }, i) => type === 'kakan' && before.players[seat]!.melds[i]?.type === 'pon');
          const tile = meld?.tiles.at(-1);
          if (tile) launch(find(tile), position, leave(position, [tile], false)[0], way, start, time);
        } else {
          const { tiles, called } = melds.at(-1)!;
          if (called) launch(find(called), position, seen.called, { side: position, bend: -0.12, arrive: -0.1, turning: [0.08, 0.6] }, start, time);
          // The newest meld stands first. Two tiles of a closed kan are turned over in it, and are any that it does not show.
          const lying = [...(area.querySelector('.meld')?.children ?? [])] as HTMLElement[];
          const own = tiles.filter((tile) => tile !== called);
          const turned = own.filter((tile) => !lying.some(({ dataset }) => dataset.tile === tile));
          const targets = lying.filter(({ dataset }) => dataset.tile !== called).map((el) => ({ el, tile: (el.dataset.tile as TileId | undefined) ?? turned.shift()! }));
          const from = leave(position, targets.map(({ tile }) => tile), false);
          targets.forEach(({ el, tile }, i) => {
            const hidden = el.dataset.tile === undefined;
            const delay = start + time * (0.04 + 0.05 * (targets.length - 1 - i));
            launch(el, position, from[i], { ...way, lift: 0.6, open: [others ? 0 : 1, hidden ? 0 : 1] }, delay, time * 0.8, hidden ? seen.own.get(tile)?.el : undefined);
          });
        }
        closing.set(position, { delay: start + 0.2 * time, duration: 0.8 * time });
        start += time / 2;
      }
    }
    // The bet comes with the riichi if nobody could call the tile, and otherwise in a later message.
    for (const { seat, stick } of players) {
      if (!stick || before.players[seat]!.stick) continue;
      const position = positionOf(you, seat);
      const target = this.stage.querySelector(`.slot.${position} .stick`);
      // It passes over the place of the tile, so that is almost down before.
      const delay = events.list.some(({ type }) => type === 'riichi') ? TIMES.riichi * 0.7 : 0;
      if (target) {
        const to = this.place(target, position);
        starts.push(() => this.launch(target, to, to, { side: position }, delay, TIMES.stick, undefined, arrival({ ...to, flat: 1 }, -120 * unit, 0.45)));
      }
    }

    // What is on its way goes on, unless its tile has gone or lies somewhere else now.
    for (const copy of this.copies) {
      const target = copy.target.isConnected ? copy.target : copy.id && this.stage.querySelector(`.seat-area [data-tile="${copy.id}"], .own-melds [data-tile="${copy.id}"]`);
      const taken = !target || launched.has(target);
      if (target) launched.add(target);
      const position = POSITIONS.find((position) => TURN[position] === copy.to.down)!;
      const to = taken ? copy.to : this.place(target, position);
      if (!taken && target === copy.target && same(to, copy.to)) {
        if (!target.classList.contains('latest')) for (const part of copy.parts) part.querySelector('.gold')?.remove();
        continue;
      }
      const from = aloft(copy), left = Math.max(200, Number(copy.clock.effect!.getComputedTiming().endTime) - Number(copy.clock.currentTime));
      ends.push(() => this.land(copy));
      if (!taken) starts.push(() => this.launch(target, from, to, { side: position, bend: 0, arrive: 0, open: [Math.round(from.open), copy.way.open?.[1] ?? 1] }, 0, left));
    }

    // The tiles that stay close up. What was still doing so goes on from where it was seen.
    const settle = (el: Element, position: Position, from: Place | undefined, to: Place, far = false) => {
      if (!from || launched.has(el) || arrived.has(el) || same(from, to)) return;
      const moved = el.closest('.own-tile') ?? el;
      const running = [moved, el].filter((one) => this.movers.has(one));
      const { delay, duration } = closing.get(position) ?? CLOSING;
      for (const one of running) ends.push(() => this.stop(one));
      starts.unshift(() => {
        const place = running.length > 0 ? this.place(el, position) : to;
        starts.push(() => this.close(moved, from, place, far && Math.abs(from.x - place.x) > 1.15 * place.w, delay, duration));
      });
    };
    for (const [tile, { el, place }] of now.own) settle(el, 'bottom', seen.own.get(tile)?.place, place, tile === before.drawn);
    for (const [position, row] of now.rows) {
      const old = seen.rows.get(position)!;
      const stayed = row.filter(({ el }) => !arrived.has(el));
      if (old.length !== stayed.length) continue;
      stayed.forEach(({ el, place, back }, i) => {
        const from = old[i]!;
        // What an Open Riichi shows can be read at once, in its full size.
        settle(el, position, from.back === back ? from.place : { ...from.place, w: place.w }, place);
      });
    }
    for (const [el, place] of now.melds) settle(el, POSITIONS.find((position) => TURN[position] === place.down)!, seen.melds.get(el), place);

    for (const el of this.movers.keys()) if (!el.isConnected) this.stop(el);
    for (const end of ends) end();
    for (const go of starts) go();
  }

  /** A copy flies to its target, which is transparent until then. It can still be clicked. */
  private launch(target: Element, from: Place, to: Place, way: Way, delay: number, duration: number, face?: Element, at = flight(from, to, way)): void {
    const { phone } = this.props;
    const stick = target.classList.contains('stick'), unit = phone ? 0.75 : 1;
    const timing = { delay, duration, fill: 'both' } as const;
    const id = (target as HTMLElement).dataset.tile ?? null;
    const path = pathOf(at);
    const parts: HTMLElement[] = [];
    const shade = document.createElement('i');
    shade.className = 'shade';
    const size = (part: HTMLElement) => {
      if (stick) Object.assign(part.style, { width: `${to.w}px`, height: `${to.w * to.flat * (4 / 3)}px` });
      else part.style.setProperty('--w', `${to.w}px`);
    };
    size(shade);
    parts.push(shade);
    shade.animate(shadeFrames(path, to.w, unit, stick ? 0.5 : 0.62), timing);

    const sides = stick ? (['stick'] as const) : (['back', 'face'] as const).filter((side) => (way.open ?? [1]).some((open) => (side === 'face') === open > 0.5));
    let clock!: Animation;
    for (const side of sides) {
      const part = side === 'face' ? bare(face ?? target) : document.createElement(stick ? 'i' : 'span');
      part.className = side === 'stick' ? 'stick' : side === 'back' ? 'tile back' : 'tile';
      size(part);
      clock = part.animate(copyFrames(path, to.w, side), timing);
      if (side !== 'stick' && (from.turn !== from.down || to.turn !== to.down || from.down !== to.down)) part.animate(edgeFrames(path, to.w, side), timing);
      if (side === 'face' && target.classList.contains('latest')) {
        const gold = document.createElement('i');
        gold.className = 'gold';
        gold.animate(GOLD, timing);
        part.append(gold);
      }
      parts.push(part);
    }
    this.over.current!.append(...parts);
    const hidden = target.animate({ opacity: [0, 0] }, { duration: delay + duration });
    const copy: Copy = { id, target, to, at, way, parts, clock, hidden };
    this.copies.add(copy);
    clock.onfinish = () => this.land(copy);
  }

  /** A drawn tile comes by itself, without a copy, so that you can raise it on the way. */
  private arrive(el: Element, place: Place, far: number, delay: number, unit: number): void {
    const path = pathOf(arrival(place, far));
    const timing = { delay, duration: TIMES.draw, fill: 'backwards' } as const;
    const shade = document.createElement('i');
    shade.className = 'shade';
    shade.style.setProperty('--w', `${place.w}px`);
    this.under.current!.append(shade);
    shade.animate(shadeFrames(path, place.w, unit), { ...timing, fill: 'both' });
    this.run(el, [el.animate(comeFrames(path, place), { ...timing, composite: 'add' }), el.animate(FADE, timing)], { shade });
  }

  private close(el: Element, from: Place, to: Place, far: boolean, delay: number, duration: number): void {
    if (same(from, to)) return;
    const timing = { delay, duration, fill: 'backwards' } as const;
    const animations = [el.animate(closeFrames(from, to, far ? to.w * 0.58 : 0), { ...timing, composite: 'add' })];
    if (far) animations.push(el.animate({ zIndex: [2, 2] }, { duration: delay + duration }));
    this.run(el, animations, { own: el.classList.contains('own-tile'), far });
  }

  private run(el: Element, animations: Animation[], more: Partial<Mover>): void {
    this.movers.set(el, { shade: null, own: false, far: false, ...more, animations });
    animations[0]!.onfinish = () => this.stop(el);
  }
}

/** Where a copy is now */
function aloft({ at, clock }: Copy): Aloft {
  const { delay, duration } = clock.effect!.getComputedTiming();
  return at(Math.max(0, Math.min(1, (Number(clock.currentTime) - delay!) / Number(duration))));
}

/** A tile without anything by which the page, or a screen reader, could take it for the real one */
function bare(tile: Element): HTMLElement {
  const copy = tile.cloneNode(true) as HTMLElement;
  copy.querySelector('.shine')?.remove();
  const picture = copy.querySelector('img')!;
  picture.alt = '';
  picture.removeAttribute('title');
  for (const name of Object.keys(copy.dataset)) delete copy.dataset[name];
  return copy;
}
