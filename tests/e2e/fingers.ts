/** Real touches, each finger by itself: Playwright has a tap with one finger only. */
import type { CDPSession, Page } from '@playwright/test';

export interface Point {
  x: number;
  y: number;
}

export class Fingers {
  private readonly down = new Map<number, Point>();
  private constructor(private readonly page: Page, private readonly browser: CDPSession) {}
  static on = async (page: Page): Promise<Fingers> => new Fingers(page, await page.context().newCDPSession(page));

  /** `at` is the time in milliseconds that the page is told. */
  private async send(type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', at?: number): Promise<void> {
    await this.browser.send('Input.dispatchTouchEvent', { type, touchPoints: [...this.down].map(([id, point]) => ({ id, ...point })), ...(at && { timestamp: at / 1000 }) });
  }
  async put(finger: number, point: Point, at?: number): Promise<void> {
    this.down.set(finger, point);
    await this.send('touchStart', at);
  }
  async move(to: Record<number, Point>): Promise<void> {
    for (const [finger, point] of Object.entries(to)) this.down.set(Number(finger), point);
    await this.send('touchMove');
  }
  async lift(finger: number, at?: number): Promise<void> {
    this.down.delete(finger);
    await this.send('touchEnd', at);
  }
  /** As the system does when it takes the touches for itself */
  async cancel(): Promise<void> {
    this.down.clear();
    await this.send('touchCancel');
  }

  async tap(point: Point, at?: number): Promise<void> {
    await this.put(0, point, at);
    await this.lift(0, at);
  }
  /** Taps with so many milliseconds from the end of each to the start of the next, however slow this computer is */
  async taps(point: Point, ...gaps: number[]): Promise<void> {
    let at = Date.now();
    await this.tap(point, at);
    for (const gap of gaps) await this.tap(point, (at += gap));
  }

  /** Puts two fingers down, one after the other, and moves them. They stay there. */
  async spread(from: [Point, Point], to: [Point, Point], steps = 5): Promise<void> {
    await this.put(0, from[0]);
    await this.put(1, from[1]);
    for (let i = 1; i <= steps; i++) {
      const on = (n: 0 | 1) => ({ x: from[n].x + ((to[n].x - from[n].x) * i) / steps, y: from[n].y + ((to[n].y - from[n].y) * i) / steps });
      await this.move({ 0: on(0), 1: on(1) });
    }
    await this.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
  }
}
