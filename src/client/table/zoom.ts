/**
 * Two fingers enlarge the table on a phone for as long as both are down. The zoom of the browser would stay after them, hide the clock
 * and your hand, and a page cannot undo it. Only a transform: nothing is laid out again, and the game goes on below.
 */
import { useEffect, useSyncExternalStore, type RefObject } from 'react';

const MOST = 3;
/** How long the table takes to get back to its size, in milliseconds */
const BACK = 180;

interface Point {
  x: number;
  y: number;
}

const clamp = (v: number, least: number, most: number) => Math.min(most, Math.max(least, v));

export const isZoomed = () => (visualViewport?.scale ?? 1) > 1.01;
export const onZoom = (tell: () => void) => {
  visualViewport?.addEventListener('resize', tell);
  return () => visualViewport?.removeEventListener('resize', tell);
};

/**
 * Whether the browser itself has zoomed in. That cannot begin on the table, but on the pages before it, and then it stays. Only
 * fingers can undo it, so for that long the table leaves them to the browser.
 */
export const useBrowserZoom = (): boolean => useSyncExternalStore(onZoom, isZoomed);

/** Lets two fingers enlarge `table` while `on`. */
export function useZoom(table: RefObject<HTMLElement | null>, on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const box = table.current!;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const fingers = new Map<number, Point>();
    /** The two fingers that hold the table, how far apart they were for a scale of 1, and the spot of the table between them */
    let grip: { a: number; b: number; apart: number; spot: Point } | null = null;
    let back: Animation | null = null;
    /** More than one finger has been down since the last time that there was none. Then nothing is pressed, not even by the last one. */
    let several = false;

    const between = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) });

    const hold = () => {
      const [a, b] = [...fingers.keys()] as [number, number];
      // It may still be on its way back from the last time.
      const now = new DOMMatrix(getComputedStyle(box).transform);
      back?.cancel();
      const { x, y, apart } = between(fingers.get(a)!, fingers.get(b)!);
      grip = { a, b, apart: apart / now.a, spot: { x: (x - now.e) / now.a, y: (y - now.f) / now.a } };
      // What lies under a finger may leave the page, and its events with it.
      for (const id of [a, b]) box.setPointerCapture(id);
      follow();
    };

    const follow = () => {
      const { a, b, apart, spot } = grip!;
      const now = between(fingers.get(a)!, fingers.get(b)!);
      const scale = clamp(now.apart / apart, 1, MOST);
      const x = clamp(now.x - spot.x * scale, box.clientWidth * (1 - scale), 0);
      const y = clamp(now.y - spot.y * scale, box.clientHeight * (1 - scale), 0);
      box.style.transformOrigin = '0 0';
      box.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    };

    const letGo = (smoothly: boolean) => {
      if (!smoothly) back?.cancel();
      if (!grip) return;
      grip = null;
      const from = box.style.transform;
      box.style.transform = '';
      if (smoothly && !calm.matches) back = box.animate({ transform: [from, 'none'] }, { duration: BACK, easing: 'ease-out' });
    };

    const down = (event: PointerEvent) => {
      // The first finger, or a mouse. Whatever was down before is gone, even if nothing has said so.
      if (event.isPrimary) {
        if (fingers.size > 0) reset();
        several = false;
      } else several = true;
      if (event.pointerType !== 'touch' || !box.contains(event.target as Node)) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (!grip && fingers.size > 1) hold();
    };
    const move = ({ pointerId, clientX, clientY }: PointerEvent) => {
      if (!fingers.has(pointerId)) return;
      fingers.set(pointerId, { x: clientX, y: clientY });
      if (pointerId === grip?.a || pointerId === grip?.b) follow();
    };
    const up = ({ pointerId }: PointerEvent) => {
      fingers.delete(pointerId);
      if (pointerId === grip?.a || pointerId === grip?.b) letGo(true);
    };
    const reset = () => {
      fingers.clear();
      letGo(false);
    };
    const click = (event: MouseEvent) => {
      if (!several) return;
      event.stopPropagation();
      event.preventDefault();
    };
    const type = () => void (several = false);
    /** Lists scroll with one finger only. */
    const scroll = (event: TouchEvent) => {
      if (event.touches.length > 1 && event.cancelable) event.preventDefault();
    };
    /** Safari has events of its own for its zoom. */
    const gesture = (event: Event) => event.preventDefault();

    addEventListener('pointerdown', down, true);
    addEventListener('pointermove', move, true);
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', up, true);
    addEventListener('click', click, true);
    addEventListener('keydown', type, true);
    addEventListener('resize', reset);
    document.addEventListener('visibilitychange', reset);
    box.addEventListener('touchmove', scroll, { passive: false });
    box.addEventListener('gesturestart', gesture);
    return () => {
      reset();
      removeEventListener('pointerdown', down, true);
      removeEventListener('pointermove', move, true);
      removeEventListener('pointerup', up, true);
      removeEventListener('pointercancel', up, true);
      removeEventListener('click', click, true);
      removeEventListener('keydown', type, true);
      removeEventListener('resize', reset);
      document.removeEventListener('visibilitychange', reset);
      box.removeEventListener('touchmove', scroll);
      box.removeEventListener('gesturestart', gesture);
    };
  }, [table, on]);
}
