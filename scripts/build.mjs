#!/usr/bin/env node

// The production build (`bun run build`, Vercel's buildCommand). The steps run in order; i18n:check
// reads only the source, takes about 30 s and needs no step's output, so it runs beside them.
//
// Nothing passes that did not pass in series: the build is green only when every step and i18n:check
// are. A failing i18n:check stops the step that is running. Its output is held back and printed in one
// piece, so it never mixes with a step's.

import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { pathToFileURL } from 'node:url';

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const KILL_AFTER_MS = 5_000;

const BESIDE = ['bun', 'run', 'i18n:check'];
const STEPS = [
  ['next', 'typegen'], // first, so the typecheck sees the generated route types
  [
    // Seconds, and an upload that breaks loses people's files. e2e/library-upload has the full run.
    'bun',
    'test',
    'src/lib/library/multipartStorageUpload.test.ts',
    'src/lib/library/resumableStorageUpload.test.ts',
    'src/lib/library/uploadMediaAsset.test.ts',
    'src/components/library/useMediaUpload.test.ts',
  ],
  ['bun', 'run', 'typecheck:build'],
  ['next', 'build'],
  ['node', 'scripts/compile-hints.mjs'],
  ['bun', 'run', 'bundle:check'],
];

/** One command in its own process group, so stopping it also stops what it started. */
function start([command, ...args], stdio) {
  const child = spawn(command, args, { stdio, detached: true });
  const task = { name: [command, ...args].join(' '), output: '', running: true };
  child.stdout?.on('data', (chunk) => (task.output += chunk));
  child.stderr?.on('data', (chunk) => (task.output += chunk));
  const signalGroup = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch {} // the group is already gone
  };
  task.stop = (signal = 'SIGTERM') => {
    if (!task.running || !child.pid) return;
    task.stopped = true;
    signalGroup(signal);
    setTimeout(() => task.running && signalGroup('SIGKILL'), KILL_AFTER_MS).unref();
  };
  task.done = new Promise((resolve) => {
    const end = (code) => {
      task.running = false;
      resolve(code);
    };
    child.on('error', (error) => {
      console.error(`build: could not run ${command} (${error.message})`);
      end(127);
    });
    child.on('close', (code, signal) => end(code ?? 128 + constants.signals[signal]));
  });
  return task;
}

/** Runs `steps` in order with `beside` next to them; resolves the exit code. */
export async function build(steps, beside) {
  let current;
  let stoppedBy;
  const check = start(beside, ['ignore', 'pipe', 'pipe']);
  const onSignal = (signal) => {
    stoppedBy ??= signal;
    current?.stop(signal);
    check.stop(signal);
  };
  for (const signal of SIGNALS) process.on(signal, onSignal);

  let checkCode;
  const checked = check.done.then((code) => {
    checkCode = code;
    if (code) current?.stop();
  });
  let failed;
  for (const step of steps) {
    if (stoppedBy || checkCode) break;
    current = start(step, 'inherit');
    const code = await current.done;
    if (code && !stoppedBy && !checkCode) {
      failed = { name: current.name, code };
      check.stop();
      break;
    }
  }
  await checked;
  for (const signal of SIGNALS) process.off(signal, onSignal);

  process.stdout.write(
    `\n--- ${check.name}${check.stopped ? ' (stopped early)' : ''}\n${check.output}`,
  );
  if (stoppedBy) {
    console.error(`build: stopped by ${stoppedBy}`);
    return 128 + constants.signals[stoppedBy];
  }
  if (failed) {
    console.error(`build: ${failed.name} failed (exit ${failed.code}); its output is above`);
    return failed.code;
  }
  if (checkCode) console.error(`build: ${check.name} failed (exit ${checkCode})`);
  return checkCode;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  process.exitCode = await build(STEPS, BESIDE);
