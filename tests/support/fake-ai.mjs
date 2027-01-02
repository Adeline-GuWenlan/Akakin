/**
 * Stands in for the program of the AI. It speaks the protocol of docs/AI_CONNECTOR.md and plays a little like a person.
 *
 *     node fake-ai.mjs [port] [mode]
 *
 * It tells whoever listens on that port its own process id as `{ pid }`, then every line that it gets. The mode says what goes wrong:
 * `silent` never answers, `deaf` is never ready, `old` knows other rules, `wrong` answers with an action that is not there, `error` with an
 * error, `babble` with something else than JSON, and `exit` ends at once.
 */
import { connect } from 'node:net';
import { createInterface } from 'node:readline';

const [port, mode] = process.argv.slice(2);
const listener = port ? connect(Number(port), '127.0.0.1') : null;
listener?.on('error', () => {});
listener?.unref();
const note = (line, done) => (listener ? listener.write(`${line}\n`, done) : done?.());
const say = (line) => process.stdout.write(`${typeof line === 'string' ? line : JSON.stringify(line)}\n`);

// Like the real one: Ctrl+C reaches it too, and it ends when its input does.
process.on('SIGINT', () => {});
// Its start is known before anybody can end it.
note(JSON.stringify({ pid: process.pid }), () => {
  if (mode === 'exit') process.exit(3);
  if (mode !== 'deaf') say({ ready: true, protocol: 1, rulesVersion: mode === 'old' ? 1 : 2, filter: 'none', model: 'fake' });
});

const lines = createInterface({ input: process.stdin });
lines.on('line', (line) => {
  note(line);
  const { id, view } = JSON.parse(line);
  if (['silent', 'deaf', 'exit'].includes(mode)) return;
  if (mode === 'wrong') return say({ id, action: 999 });
  if (mode === 'error') return say({ id, error: 'ValueError: the tile 5pr is not known' });
  if (mode === 'babble') return say('Traceback (most recent call last):');
  say({ id, action: choose(view, id) });
});
lines.on('close', () => process.exit(0));

/** Collects pairs and neighbours, and calls now and then. */
function choose({ hand, drawn, decision: { actions } }, id) {
  const first = (...types) => actions.findIndex((action) => types.includes(action.type));
  const wanted = [first('tsumo', 'ron'), first('riichi'), id % 3 === 0 ? first('pon', 'chi', 'kan') : -1, first('pass')].find((i) => i >= 0);
  if (wanted !== undefined) return wanted;
  const held = drawn ? [...hand, drawn] : hand;
  const use = (tile) =>
    held.reduce((sum, other) => {
      if (other[1] !== tile[1]) return sum;
      const distance = Math.abs(Number(other[0]) - Number(tile[0]));
      return sum + (distance === 0 ? 3 : tile[1] !== 'z' && distance <= 2 ? 3 - distance : 0);
    }, 0);
  let best = -1;
  for (const [i, action] of actions.entries()) {
    if (action.type === 'discard' && (best < 0 || use(action.tile) < use(actions[best].tile))) best = i;
  }
  return best;
}
