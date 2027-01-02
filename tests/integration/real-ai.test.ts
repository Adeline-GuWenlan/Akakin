/** The real AI, if `AKAKIN_AI` names its folder: three of them play with a scripted player, and the clock never has to play for them. */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { findAi } from '../../src/server/ai';
import { matchLog } from '../../src/server/match-log';
import { seededRandom, sensible } from '../support/players';
import { Server } from './harness';

/** It loads its weights for some seconds. Later a whole match would take too long on a slow computer. */
const [START_MS, PLAY_MS] = [30_000, 30_000];

test.skipIf(!process.env.AKAKIN_AI)('the real AI answers every question itself', { timeout: 120_000 }, async () => {
  const { program, missing } = findAi();
  expect(missing).toBeUndefined();
  const logs = mkdtempSync(join(tmpdir(), 'akakin-real-ai-'));
  const server = await Server.start({ ai: program!, aiPause: () => 0, recordMatch: matchLog(logs) });
  const host = await server.create();
  for (let count = 1; count <= 3; count++) {
    host.act({ type: 'add_ai' });
    await host.until(() => host.room!.seats.filter((seat) => seat.ai).length === count, 'the AI');
  }
  await new Promise((done) => setTimeout(done, START_MS));
  await host.ready();
  host.act({ type: 'start_match' });
  await host.until(() => host.room!.phase === 'table', 'the table');

  const random = seededRandom(5);
  const end = Date.now() + PLAY_MS;
  let answered = -1;
  while (Date.now() < end && host.room!.phase === 'table') {
    const decision = host.room!.table?.decision;
    if (decision && decision.id !== answered) {
      answered = decision.id;
      host.act({ type: 'play', decision: decision.id, action: sensible(host.room!.table!, random) });
    }
    await new Promise((done) => setTimeout(done, 5));
  }
  expect(host.room!.ai).toBe('ready');
  const record = readdirSync(logs).map((file) => readFileSync(join(logs, file), 'utf8')).join('');
  const by = (who: string) => record.split(`"by":"${who}"`).length - 1;
  expect(by('ai')).toBeGreaterThan(20);
  expect(by('clock')).toBe(0);
  await server.stop();
  rmSync(logs, { recursive: true });
});
