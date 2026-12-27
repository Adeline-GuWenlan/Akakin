/** `npm run shuffles`: reads the shuffle log. See the README for its three forms. */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { shuffledWall } from '../engine/wall';
import { logPath } from './shuffle-log';
import { ShuffleCounter, dealText, findDeals, listText, parseLog, statisticsText } from './shuffle-report';

const [first, second] = process.argv.slice(2);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function simulate(deals: number): void {
  if (!Number.isInteger(deals) || deals < 1) fail('Say how many deals, for example: npm run shuffles -- --simulate 100000');
  const counter = new ShuffleCounter();
  // As in a game: a random seed for each match, and several deals out of each seed.
  for (let i = 0, seed = ''; i < deals; i++) {
    if (i % 10 === 0) seed = randomBytes(32).toString('hex');
    counter.add(shuffledWall(seed, i % 10));
  }
  console.log(`Simulated with the shuffle of the game, 10 deals for each match.\n${statisticsText(counter.statistics())}`);
}

function read() {
  const path = logPath(import.meta.url);
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return fail(`There is no shuffle log yet (${path}). It gets a line when a hand ends.`);
  }
  const { records, broken } = parseLog(text);
  if (broken > 0) console.error(`${broken} lines of the log are damaged and were left out.`);
  return records;
}

if (first === '--simulate') simulate(Number(second));
else if (first === undefined) {
  const records = read();
  const counter = new ShuffleCounter();
  for (const { tiles } of records) counter.add(tiles);
  console.log(`${listText(records, 30)}\n\n${statisticsText(counter.statistics())}`);
} else {
  const found = findDeals(read(), first);
  if (found.length === 0) fail(`No finished hand has the shuffle ${first}. A hand is written to the log when it ends.`);
  console.log(found.map(dealText).join('\n\n'));
}
