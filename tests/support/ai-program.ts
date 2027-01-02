/** The stand-in for the program of the AI (`fake-ai.mjs`), and what it reports to the test: over a socket, because reading a file that it writes can take seconds. */
import { createServer, type AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { Program, Question } from '../../src/server/ai';

export const SCRIPT = resolve('tests/support/fake-ai.mjs');

export async function aiProgram(mode = 'plays') {
  const pids: number[] = [];
  const questions: (Question & { id: number })[] = [];
  const server = createServer((socket) => {
    socket.on('error', () => {});
    createInterface({ input: socket }).on('line', (text) => {
      const line = JSON.parse(text) as { pid: number } | (Question & { id: number });
      if ('pid' in line) pids.push(line.pid);
      else questions.push(line);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const args = [SCRIPT, String((server.address() as AddressInfo).port), mode];
  const program: Program = { command: process.execPath, args };
  return {
    program,
    /** The process ids of its starts */
    pids,
    /** Everything that it was asked */
    questions,
    close: () => new Promise<void>((done) => void server.close(() => done())),
  };
}

export function alive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}
