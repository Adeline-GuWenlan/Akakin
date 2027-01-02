// Looks for a newer version on GitHub when the game starts, and installs it if the player agrees. See "Updates" in README.md.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const MODES = ['ask', 'auto', 'off'];
const FETCH_MS = 8_000;
const SHOWN = 5;

const GAME = {
  name: 'Akakin',
  /** If one of these is new, `install` has to run. */
  needs: ['package-lock.json'],
  install: npmInstall,
  byHand: 'npm install',
};
const WINDOWS = process.platform === 'win32';
/** The AI beside the game (`AKAKIN_AI`). It has to know the rules of the game that it plays, so both are brought up to date together. */
export const AI = {
  name: 'the AI',
  needs: ['requirements-play.txt', 'native/akakin.patch', 'scripts/setup.sh', WINDOWS ? 'scripts/setup_play.py' : 'scripts/setup_play.sh'],
  install: (root) => (WINDOWS ? shown(pythonOf(root), ['scripts/setup_play.py'], { cwd: root }) : shown('bash', ['scripts/setup_play.sh'], { cwd: root })),
  byHand: WINDOWS ? 'py scripts\\setup_play.py' : 'bash scripts/setup_play.sh',
};

/**
 * Bring the clone in `root` up to date. Whatever goes wrong before anything has changed, the game still starts with the
 * version that is there. Only a failed installation throws, because the new version may not run without it.
 */
export async function update({
  root = fileURLToPath(new URL('..', import.meta.url)),
  env = process.env,
  log = console.log,
  ask = process.stdin.isTTY && process.stdout.isTTY ? askPlayer : null,
  program = GAME,
  install = program.install,
} = {}) {
  const { name, needs, byHand } = program;
  const its = name === GAME.name ? '' : ` of ${name}`;
  const git = (...args) => run('git', args, { cwd: root, env });
  const read = async (...args) => {
    const { ok, text } = await git(...args);
    return ok ? text : null;
  };

  // A downloaded ZIP has no history. Inside another repository, git would answer for that one.
  if ((await read('rev-parse', '--show-prefix')) !== '') return;
  let mode = env.AKAKIN_UPDATE || (await read('config', 'akakin.update')) || 'ask';
  if (!MODES.includes(mode)) {
    log(`The update setting has to be ${MODES.join(', ')}, not "${mode}". Asking.`);
    mode = 'ask';
  }
  if (mode === 'off') return;
  const branch = await read('symbolic-ref', '--short', 'HEAD');
  const remote = branch && (await read('config', `branch.${branch}.remote`));
  if (!remote || (await read('rev-parse', '@{upstream}')) === null) return;

  // Never stop at a question for a password: whoever cannot fetch plays the version they have.
  const ssh = env.GIT_SSH_COMMAND || (await read('config', 'core.sshCommand')) || 'ssh';
  const quiet = { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_SSH_COMMAND: `${ssh} -o BatchMode=yes -o ConnectTimeout=5` };
  const fetched = await run('git', ['fetch', '--quiet', remote], { cwd: root, env: { ...env, ...quiet }, timeout: FETCH_MS });
  if (!fetched.ok) return log(`Could not look for a newer version${its}. Starting the one you have.`);

  const newer = Number(await read('rev-list', '--count', 'HEAD..@{upstream}'));
  if (newer === 0) return log(`This is the newest version${its}.`);
  if (Number(await read('rev-list', '--count', '@{upstream}..HEAD')) > 0) {
    return log(`There is a newer version${its}, but this copy has commits of its own. Combine them yourself with git pull.`);
  }
  // Control characters in a commit message could change what the terminal shows.
  const changes = (await read('log', '--format=%s', 'HEAD..@{upstream}')).split('\n').map((line) => line.replace(/\p{Cc}/gu, ''));
  log(`\nThere is a newer version of ${name} (${newer} ${newer === 1 ? 'change' : 'changes'}):`);
  for (const line of changes.slice(0, SHOWN)) log(`  - ${line}`);
  if (newer > SHOWN) log(`  … and ${newer - SHOWN} more`);

  if (mode === 'ask') {
    if (!ask) return log(`Install it with: git pull && ${byHand}`);
    const answer = await ask('Update now? [Y]es, [n]o, [a]lways without asking: ');
    if (/^a/i.test(answer)) await git('config', 'akakin.update', 'auto');
    else if (!/^(y.*)?$/i.test(answer)) return log('Not updated.');
  }

  const packages = async () => (await Promise.all(needs.map((file) => read('rev-parse', `HEAD:${file}`)))).join();
  const before = await packages();
  // Only ever forward. Git refuses if that would overwrite a file that was changed here.
  const merged = await git('merge', '--ff-only', '--quiet', '@{upstream}');
  if (!merged.ok) return log(`Not updated. Git says:\n${merged.errors}\nStarting the version you have.`);
  if ((await packages()) !== before) {
    log('Installing packages…');
    if (!(await install(root))) throw new Error(`The packages of the new version${its} are missing. Run "${byHand}"${its && ' in its folder'}, then "npm start" again.`);
  }
  log('Updated.');
}

function run(command, args, { timeout, ...options }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let [text, errors] = ['', ''];
    child.stdout.on('data', (data) => (text += data));
    child.stderr.on('data', (data) => (errors += data));
    const done = (ok) => {
      clearTimeout(timer);
      resolve({ ok, text: text.trim(), errors: errors.trim() });
    };
    const timer = timeout && setTimeout(() => (child.kill(), done(false)), timeout);
    child.on('error', () => done(false));
    child.on('close', (code) => done(code === 0));
  });
}

/** The Python that the AI was installed with, because `py` could be a newer one that it does not run with */
function pythonOf(root) {
  const own = resolve(root, 'tools/play/Scripts/python.exe');
  return existsSync(own) ? own : 'py';
}

function npmInstall(root) {
  return shown('npm', ['install', '--no-audit', '--no-fund'], { cwd: root, shell: process.platform === 'win32' });
}

const shown = (command, args, options) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { ...options, stdio: 'inherit' });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  });

/** The answer, trimmed. A closed input means no. */
async function askPlayer(question) {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  lines.on('SIGINT', () => process.exit(130));
  const closed = new Promise((resolve) => lines.on('close', () => resolve('no')));
  const answer = await Promise.race([lines.question(question), closed]);
  lines.close();
  return answer.trim();
}
