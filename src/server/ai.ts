/**
 * The program that plays for the AI seats of all rooms. It runs beside the server and speaks the protocol in `docs/AI_CONNECTOR.md`:
 * one JSON line for each question and each answer.
 *
 * It may be slow, wrong or dead at any time. Then the questions that are open fail at once, so that the clock can play for
 * those seats, and it is started again.
 */
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import type { SeatAgent } from '../engine/connector';
import { RULES_VERSION } from '../engine/scoring/config';
import type { TileId } from '../engine/tiles';
import type { Action } from '../engine/types';
import type { SeatView } from '../engine/view';
import type { HandEvent } from './match-report';

const PROTOCOL = 1;
/** How long a running program may take for one answer, if the clock of the seat allows that much. It needs about 20 ms. */
const PATIENCE_MS = 5_000;
/** How long it may take to start */
const START_MS = 120_000;
const LONGEST_BREAK_MS = 30_000;

/** What an AI gets to decide with: what a person in this seat has seen of the hand, and nothing else. */
export interface Question {
  view: SeatView;
  /** What everybody saw, from the deal on */
  events: HandEvent[];
  /** The seat's own draws, in order */
  draws: TileId[];
}

/** How to start it. */
export interface Program {
  command: string;
  args: string[];
}

const SETUP = process.platform === 'win32' ? 'py scripts\\setup_play.py' : 'bash scripts/setup_play.sh';

/** `AKAKIN_AI` names the folder of the AI, and `AKAKIN_AI_MODEL` its weights if they are somewhere else than usual. */
export function findAi(env: Record<string, string | undefined> = process.env): { program?: Program; missing?: string } {
  const { AKAKIN_AI: folder, AKAKIN_AI_MODEL: weights } = env;
  if (!folder) return {};
  const script = join(folder, 'scripts/serve.py');
  const pythons = [process.platform === 'win32' ? 'tools/play/Scripts/python.exe' : 'tools/play/bin/python', 'tools/env/bin/python'].map((path) => join(folder, path));
  const python = pythons.find((path) => existsSync(path));
  const model = weights || join(folder, 'weights/model.pth');
  if (!existsSync(script)) return { missing: `AKAKIN_AI is not the folder of the AI: ${script} is missing` };
  if (!python) return { missing: `The AI is not installed: ${pythons[0]} is missing. Run "${SETUP}" in its folder` };
  if (!existsSync(model)) return { missing: `The AI has no weights: ${model} is missing${weights ? '' : `. Run "${SETUP}" in its folder`}` };
  return { program: { command: python, args: [script, '--model', model] } };
}

interface Open {
  legal: readonly Action[];
  /** Asked before the program was ready */
  early: boolean;
  timer: NodeJS.Timeout;
  resolve: (action: Action) => void;
  reject: (why: Error) => void;
}

export interface AiOptions {
  /** The time that deadlines are measured in */
  now: () => number;
  /** `stopped` has changed. */
  onChange: () => void;
  patienceMs?: number | undefined;
}

export class Ai {
  /** AI seats get no answers now. */
  stopped = false;
  private child: ChildProcessByStdio<Writable, Readable, Readable> | null = null;
  private ready = false;
  private ended = false;
  private launching: NodeJS.Timeout | undefined;
  /** Since the last good answer */
  private failures = 0;
  private asked = 0;
  private readonly open = new Map<number, Open>();
  private readonly patience: number;

  constructor(
    private readonly program: Program,
    private readonly options: AiOptions,
  ) {
    this.patience = options.patienceMs ?? PATIENCE_MS;
  }

  /** Called for the first AI. Later calls do nothing. */
  start(): void {
    if (!this.child && !this.launching) this.launch();
  }

  end(): void {
    this.ended = true;
    clearTimeout(this.launching);
    const { child } = this;
    this.child = null;
    // It keeps nothing, so nothing is lost. If this server dies without a word, it ends because its input does.
    child?.kill('SIGKILL');
    this.failAll('the server has stopped');
  }

  /** Plays one seat for one decision. */
  agent(events: HandEvent[], draws: TileId[]): SeatAgent {
    return { decide: (view, legal, deadline) => this.ask({ view, events, draws }, legal, deadline) };
  }

  private ask(question: Question, legal: readonly Action[], deadline: number): Promise<Action> {
    return new Promise((resolve, reject) => {
      const { child } = this;
      if (!child) return reject(new Error('it is not running'));
      const id = (this.asked += 1);
      const early = !this.ready;
      // The first start takes ten seconds or more, and nothing is wrong then: the question waits for as long as the clock lets it.
      const patience = early && this.failures === 0 ? Infinity : this.patience;
      const timer = setTimeout(() => this.late(id), Math.max(0, Math.min(patience, deadline - this.options.now())));
      this.open.set(id, { legal, early, timer, resolve, reject });
      child.stdin.write(`${JSON.stringify({ id, ...question })}\n`);
    });
  }

  private late(id: number): void {
    const { early, reject } = this.take(id)!;
    reject(new Error('it was late'));
    if (early) this.setStopped(true);
    else this.fail(this.child, 'it did not answer in time');
  }

  private launch(): void {
    this.ready = false;
    const child = spawn(this.program.command, this.program.args, { stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child;
    child.on('error', (error) => this.fail(child, error.message));
    child.on('close', (code, signal) => this.fail(child, `it ended with ${signal ?? `code ${code}`}`));
    // A line for a program that has just died. Its end is reported above.
    child.stdin.on('error', () => {});
    createInterface({ input: child.stdout }).on('line', (line) => child === this.child && this.read(child, line));
    // Once it plays, an error could name tiles, and whoever reads this terminal may be at the table.
    child.stderr.on('data', (text: Buffer) => this.ready || process.stderr.write(text));
    this.launching = setTimeout(() => this.fail(child, 'it did not start in time'), START_MS);
    this.launching.unref();
  }

  private read(child: Ai['child'], line: string): void {
    let message: Record<string, unknown> | null = null;
    try {
      message = JSON.parse(line) as Record<string, unknown> | null;
    } catch {
      // Handled as the next case is.
    }
    if (!message || typeof message !== 'object') return this.fail(child, 'it said something that is not in the protocol');
    if (!this.ready) {
      if (message.ready !== true || message.protocol !== PROTOCOL || message.rulesVersion !== RULES_VERSION) {
        return this.fail(child, 'it does not fit this version of the game');
      }
      clearTimeout(this.launching);
      this.ready = true;
      return this.setStopped(false);
    }
    // Nobody waits any more for an answer that comes late.
    const open = this.take(message.id as number);
    if (!open) return;
    const action = Number.isInteger(message.action) ? open.legal[message.action as number] : undefined;
    if (!action) {
      open.reject(new Error('it was wrong'));
      return this.fail(child, 'an answer was wrong');
    }
    this.failures = 0;
    open.resolve(action);
    this.setStopped(false);
  }

  private take(id: number): Open | undefined {
    const open = this.open.get(id);
    clearTimeout(open?.timer);
    this.open.delete(id);
    return open;
  }

  private failAll(why: string): void {
    for (const id of [...this.open.keys()]) this.take(id)!.reject(new Error(why));
  }

  /** Away with it, and start it again: at once, and after a growing break if that does not help. */
  private fail(child: Ai['child'], why: string): void {
    if (!child || child !== this.child || this.ended) return;
    const wait = this.failures === 0 ? 0 : Math.min(LONGEST_BREAK_MS, 500 * 2 ** this.failures);
    this.failures += 1;
    console.error(`The AI has stopped: ${why}. It starts again${wait > 0 ? ` in ${wait / 1000} seconds` : ''}.`);
    this.child = null;
    child.kill('SIGKILL');
    clearTimeout(this.launching);
    this.launching = setTimeout(() => this.launch(), wait);
    this.launching.unref();
    this.failAll(why);
    this.setStopped(true);
  }

  private setStopped(stopped: boolean): void {
    if (stopped === this.stopped) return;
    this.stopped = stopped;
    if (!this.ended) this.options.onChange();
  }
}
