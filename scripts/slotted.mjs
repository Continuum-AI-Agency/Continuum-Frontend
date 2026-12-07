#!/usr/bin/env node
// Run a heavy check through the monorepo's machine-wide slot (scripts/factory/slots.mjs), which
// queues it behind other agents' checks and, on the devbox, caps it in app-validate.slice.
// Unslotted, agents' tsc runs pile up: three at once held the devbox's memory cap for 49 minutes.
// A checkout without the monorepo around it (CI, Vercel, a standalone clone) runs the command directly.
//   node scripts/slotted.mjs <slot-kind> <command> [args...]
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { constants } from 'node:os';
import path from 'node:path';

const [kind, ...command] = process.argv.slice(2);
let slots;
try {
  // The main checkout sits inside the monorepo; worktrees reach it through the shared git dir.
  const gitDir = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
  slots = path.resolve(gitDir, '../../scripts/factory/slots.mjs');
} catch {}
const [cmd, ...args] =
  slots && existsSync(slots) ? [process.execPath, slots, kind, '--', ...command] : command;
const child = spawn(cmd, args, { stdio: 'inherit' });
// Forward stop signals, so stopping the wrapper never leaves its tsc running.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('error', (error) => {
  console.error(`slotted: could not run ${cmd} (${error.message})`);
  process.exit(127);
});
child.on('exit', (code, signal) => process.exit(code ?? 128 + constants.signals[signal]));
