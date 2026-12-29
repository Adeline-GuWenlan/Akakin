/** `npm run matches`: reads the match log. See the README for its three forms. */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { matchFolder } from './match-log';
import { Mismatch, exportMatch, parseMatch, replay, summary, type MatchRecord } from './match-report';

const [option, target, ...more] = process.argv.slice(2);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const entries = (folder: string): string[] => {
  try {
    return readdirSync(folder).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
};

const folder = matchFolder(import.meta.url);
const files = entries(folder).filter((name) => name.endsWith('.jsonl'));

/** Does something with each match in the order in which they were played. Returns how many could not be used. */
function each(use: (match: MatchRecord, name: string) => void): number {
  let bad = 0;
  for (const name of files) {
    try {
      use(parseMatch(readFileSync(join(folder, name), 'utf8')), name);
    } catch (error) {
      if (!(error instanceof Mismatch)) throw error;
      console.error(`${name}: ${error.message}.`);
      bad += 1;
    }
  }
  return bad;
}

const wrongUse = (option !== undefined && option !== '--check' && option !== '--export') || more.length > 0 || (option === '--export') !== (target !== undefined);
if (wrongUse) fail('Use npm run matches, npm run matches -- --check, or npm run matches -- --export <new folder>.');
if (files.length === 0) fail(`There is no recorded match yet (${folder}). A match gets its file when it starts.`);

if (option === undefined) {
  if (each((match) => console.log(summary(match))) > 0) process.exitCode = 1;
} else if (option === '--check') {
  let hands = 0;
  const bad = each((match) => {
    replay(match);
    hands += match.hands.length;
  });
  console.log(`${files.length - bad} of ${files.length} matches played again, ${hands} hands: ${bad === 0 ? 'every result is the same' : 'see the others above'}.`);
  if (bad > 0) process.exitCode = 1;
} else {
  if (entries(target!).length > 0) fail(`${target} is not empty. Choose a new folder.`);
  mkdirSync(target!, { recursive: true });
  let count = 0;
  let decisions = 0;
  const bad = each((match) => {
    const lines = exportMatch(match);
    count += 1;
    decisions += lines.filter((line) => line.type === 'decision').length;
    writeFileSync(join(target!, `match-${String(count).padStart(4, '0')}.jsonl`), lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
  });
  console.log(`${count} matches with ${decisions} decisions are in ${target}.${bad > 0 ? ` ${bad} were left out, see above.` : ''}`);
  if (bad > 0) process.exitCode = 1;
}
