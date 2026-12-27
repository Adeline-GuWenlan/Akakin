// Type check, tests and production build. They do not depend on each other, so they run at the same time.
import { spawn } from 'node:child_process';

const tasks = ['typecheck', 'test', 'build'];

const results = await Promise.all(
  tasks.map(
    (task) =>
      new Promise((resolve) => {
        const started = Date.now();
        const child = spawn('npm', ['run', '--silent', task], { shell: process.platform === 'win32' });
        let output = '';
        child.stdout.on('data', (data) => (output += data));
        child.stderr.on('data', (data) => (output += data));
        child.on('error', (error) => (output += String(error)));
        child.on('close', (code) => {
          const seconds = ((Date.now() - started) / 1000).toFixed(1);
          console.log(`\n=== ${task}: ${code === 0 ? 'passed' : 'FAILED'} in ${seconds}s ===\n${output.trim()}`);
          resolve(code === 0);
        });
      }),
  ),
);

process.exit(results.every(Boolean) ? 0 : 1);
