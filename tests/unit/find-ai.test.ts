import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { findAi } from '../../src/server/ai';

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'akakin-find-'))));
afterEach(() => rmSync(folder, { recursive: true }));

const put = (path: string) => {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), '');
  return join(folder, path);
};

test('without AKAKIN_AI there is no AI and nothing to complain about', () => {
  expect(findAi({})).toEqual({});
  expect(findAi({ AKAKIN_AI: '' })).toEqual({});
});

test('what is missing in the folder is named, one thing after the other', () => {
  const find = (more = {}) => findAi({ AKAKIN_AI: folder, ...more });
  expect(find().missing).toContain('is not the folder of the AI');
  const script = put('scripts/serve.py');
  expect(find().missing).toMatch(/Run ".*setup_play/);
  const training = put('tools/env/bin/python');
  expect(find().missing).toContain(`${join(folder, 'weights/model.pth')} is missing. Run "`);
  const model = put('weights/model.pth');
  expect(find()).toEqual({ program: { command: training, args: [script, '--model', model] } });
  // The smaller setup goes first.
  const playing = put(process.platform === 'win32' ? 'tools/play/Scripts/python.exe' : 'tools/play/bin/python');
  expect(find().program!.command).toBe(playing);
  const other = put('elsewhere/best.pth');
  expect(find({ AKAKIN_AI_MODEL: other }).program!.args).toEqual([script, '--model', other]);
  expect(find({ AKAKIN_AI_MODEL: `${other}x` }).missing).toMatch(/best\.pthx is missing$/);
});
