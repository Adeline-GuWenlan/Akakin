/** The update at the start, with a folder in the place of GitHub. The tests mostly wait for git, so they run side by side. */
import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { AI, update, type UpdateOptions } from '../../scripts/update.mjs';

/** Without the settings of whoever runs the tests, and without waiting for the disk. */
const ENV = {
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_TEMPLATE_DIR: '',
  ...{ GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsync', GIT_CONFIG_VALUE_0: 'none' },
  ...Object.fromEntries(['AUTHOR', 'COMMITTER'].flatMap((who) => [[`GIT_${who}_NAME`, 'Test'], [`GIT_${who}_EMAIL`, 'test@example.invalid']])),
};
const git = (cwd: string, ...args: string[]) => promisify(execFile)('git', args, { cwd, env: ENV });

/** An author, a player, and between them a folder that plays the part of GitHub. */
class World {
  readonly author: string;
  readonly player: string;
  constructor(readonly folder: string) {
    [this.author, this.player] = [join(folder, 'author'), join(folder, 'player')];
  }

  async publish(name: string, text: string, message: string): Promise<void> {
    writeFileSync(join(this.author, name), text);
    await git(this.author, 'add', name);
    await git(this.author, 'commit', '-q', '-m', message);
    await git(this.author, 'push', '-q', 'origin', 'main');
  }

  game = () => readFileSync(join(this.player, 'game.txt'), 'utf8');

  /** Start once. Returns what was said, asked and installed. */
  async start(answer: string | null, options: UpdateOptions = {}) {
    const seen = { said: '', asked: 0, installed: 0 };
    await update({
      root: this.player,
      env: ENV,
      log: (line) => (seen.said += `${line}\n`),
      ask: answer === null ? null : async () => ((seen.asked += 1), answer),
      install: async () => ((seen.installed += 1), true),
      ...options,
    });
    return seen;
  }
}

/** Only against waiting for ever: git writes hundreds of small files, and a folder for temporary files on a slow network drive takes them one by one. */
const LONG = 120_000;

// The three repositories are made once, and every test gets a copy. Their addresses are relative, so copies stay apart.
let all: string;
let copies = 0;
beforeAll(async () => {
  all = mkdtempSync(join(tmpdir(), 'akakin-update-'));
  const first = new World(join(all, 'first'));
  mkdirSync(first.author, { recursive: true });
  await git(first.folder, 'init', '-q', '--bare', '-b', 'main', 'github');
  await git(first.author, 'init', '-q', '-b', 'main');
  await git(first.author, 'remote', 'add', 'origin', '../github');
  await first.publish('package-lock.json', '1', 'Packages');
  await first.publish('game.txt', 'old', 'First version');
  await git(first.folder, 'clone', '-q', 'github', 'player');
  await git(first.player, 'remote', 'set-url', 'origin', '../github');
}, LONG);
afterAll(() => rmSync(all, { recursive: true, force: true }), LONG);
const world = (): World => {
  const folder = join(all, `copy-${(copies += 1)}`);
  cpSync(join(all, 'first'), folder, { recursive: true });
  return new World(folder);
};

describe.concurrent('the update at the start', { timeout: LONG }, () => {
  test('nothing is asked when there is nothing new', async () => {
    expect(await world().start('y')).toEqual({ said: 'This is the newest version.\n', asked: 0, installed: 0 });
  });

  test('Enter or yes updates, and packages are installed only if they changed', async () => {
    const w = world();
    await w.publish('game.txt', 'new', 'Blue \u001b[31msticks');
    const first = await w.start('');
    expect(first).toMatchObject({ asked: 1, installed: 0 });
    expect(first.said).toContain('(1 change):\n  - Blue [31msticks\n');
    expect(w.game()).toBe('new');
    await w.publish('package-lock.json', '2', 'New packages');
    expect(await w.start('yes')).toMatchObject({ asked: 1, installed: 1 });
    expect(await w.start('y')).toMatchObject({ asked: 0, installed: 0 });
  });

  test('no keeps the version, and the next start asks again', async () => {
    const w = world();
    await w.publish('game.txt', 'new', 'Second version');
    expect((await w.start('n')).said).toContain('Not updated.');
    expect(w.game()).toBe('old');
    expect((await w.start('n')).asked).toBe(1);
  });

  test('always updates now, and later without asking', async () => {
    const w = world();
    await w.publish('game.txt', 'new', 'Second version');
    expect((await w.start('a')).asked).toBe(1);
    expect(w.game()).toBe('new');
    await w.publish('game.txt', 'newer', 'Third version');
    expect((await w.start('n')).asked).toBe(0);
    expect(w.game()).toBe('newer');
  });

  test('without a terminal it only tells, and it can be switched off', async () => {
    const w = world();
    await w.publish('game.txt', 'new', 'Second version');
    expect((await w.start(null)).said).toContain('git pull');
    expect(await w.start('y', { env: { ...ENV, AKAKIN_UPDATE: 'off' } })).toEqual({ said: '', asked: 0, installed: 0 });
    expect(w.game()).toBe('old');
  });

  test('changes made here are never overwritten', async () => {
    const w = world();
    await w.publish('game.txt', 'new', 'Second version');
    writeFileSync(join(w.player, 'game.txt'), 'mine');
    expect((await w.start('y')).said).toContain('Starting the version you have.');
    expect(w.game()).toBe('mine');
    await git(w.player, 'commit', '-q', '-a', '-m', 'Mine');
    expect(await w.start('y')).toMatchObject({ asked: 0, said: expect.stringContaining('commits of its own') });
    expect(w.game()).toBe('mine');
  });

  test('the game starts when GitHub cannot be reached', async () => {
    const w = world();
    rmSync(join(w.folder, 'github'), { recursive: true });
    expect((await w.start('y')).said).toBe('Could not look for a newer version. Starting the one you have.\n');
  });

  test('new packages that cannot be installed stop the start', async () => {
    const w = world();
    await w.publish('package-lock.json', '2', 'New packages');
    await expect(w.start('y', { install: async () => false })).rejects.toThrow('npm install');
  });

  test('the AI is updated in the same way, and installed again if something that it needs is new', async () => {
    const w = world();
    const start = () => w.start('y', { program: AI });
    expect((await start()).said).toBe('This is the newest version of the AI.\n');
    await w.publish('game.txt', 'new', 'Know the new rule');
    const first = await start();
    expect(first).toMatchObject({ asked: 1, installed: 0 });
    expect(first.said).toContain('There is a newer version of the AI (1 change):\n  - Know the new rule\n');
    await w.publish('requirements-play.txt', '2', 'New packages');
    expect(await start()).toMatchObject({ asked: 1, installed: 1 });
    await w.publish('requirements-play.txt', '3', 'Newer packages');
    await expect(w.start('y', { program: AI, install: async () => false })).rejects.toThrow('"bash scripts/setup_play.sh" in its folder');
  });

  test('a copy without its own history is left alone', async () => {
    // As from a ZIP file, unpacked inside of another repository.
    const w = world();
    const inner = join(w.player, 'unpacked');
    mkdirSync(inner);
    await w.publish('game.txt', 'new', 'Second version');
    expect(await w.start('y', { root: inner })).toEqual({ said: '', asked: 0, installed: 0 });
    expect(await w.start('y', { root: w.folder, env: { ...ENV, GIT_CEILING_DIRECTORIES: all } })).toEqual({ said: '', asked: 0, installed: 0 });
    expect(w.game()).toBe('old');
    expect(existsSync(join(inner, 'game.txt'))).toBe(false);
  });
});
