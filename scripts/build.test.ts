import { afterAll, describe, expect, it, setDefaultTimeout } from 'bun:test';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = mkdtempSync(path.join(tmpdir(), 'build-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

setDefaultTimeout(30_000); // each test starts several processes, which is slow on a loaded machine

type Command = string[];
const sh = (script: string): Command => ['sh', '-c', script];
let runs = 0;

/** Runs build() with stub commands in a process of its own, as `bun run build` does. */
function start(steps: Command[], beside: Command) {
  const file = path.join(dir, `run-${++runs}.mjs`);
  const script = path.join(import.meta.dir, 'build.mjs');
  writeFileSync(
    file,
    `import { build } from ${JSON.stringify(script)};
process.exitCode = await build(${JSON.stringify(steps)}, ${JSON.stringify(beside)});`,
  );
  const child = spawn('node', [file], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const ended = new Promise<{ code: number | null; output: string }>((resolve) =>
    child.on('close', (code) => resolve({ code, output })),
  );
  const saw = async (text: string) => {
    while (!output.includes(text)) await Bun.sleep(10);
  };
  return { child, ended, saw };
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const pidIn = (file: string) => Number(readFileSync(file, 'utf8'));

describe('build', () => {
  it('passes when every step and the check pass, with the check output in one piece', async () => {
    const { code, output } = await start(
      [sh('echo step-1; sleep 0.2'), sh('echo step-2')],
      sh('echo check-a; sleep 0.1; echo check-b'),
    ).ended;
    expect(code).toBe(0);
    expect(output).toMatch(/step-1\nstep-2\n[\s\S]*check-a\ncheck-b\n/);
  });

  it('stops the running step and its children when the check fails early', async () => {
    const pidFile = path.join(dir, 'early.pid');
    const { code, output } = await start(
      [sh(`sleep 60 & echo $! > ${pidFile}; echo step-1; wait`), sh('echo step-2')],
      sh(`while [ ! -s ${pidFile} ]; do sleep 0.02; done; echo missing-key; exit 3`),
    ).ended;
    expect(code).toBe(3);
    expect(output).toContain('missing-key');
    expect(output).not.toContain('step-2');
    expect(alive(pidIn(pidFile))).toBe(false);
  });

  it('fails when the check fails after the last step has passed', async () => {
    const marker = path.join(dir, 'late');
    const { code, output } = await start(
      [sh('echo step-1'), sh(`echo step-2; touch ${marker}`)],
      sh(`while [ ! -e ${marker} ]; do sleep 0.02; done; sleep 0.3; echo missing-key; exit 1`),
    ).ended;
    expect(code).toBe(1);
    expect(output).toMatch(/step-2\n[\s\S]*missing-key\n[\s\S]*failed \(exit 1\)/);
  });

  it('fails with a failing step, skips the rest and stops the check', async () => {
    const pidFile = path.join(dir, 'step.pid');
    const { code, output } = await start(
      [
        sh(`while [ ! -s ${pidFile} ]; do sleep 0.02; done; echo type-error; exit 2`),
        sh('echo step-2'),
      ],
      sh(`echo half-done; echo $$ > ${pidFile}; exec sleep 60`),
    ).ended;
    expect(code).toBe(2);
    expect(output).toContain('type-error');
    expect(output).toMatch(/stopped early\)\nhalf-done/);
    expect(output).toContain('failed (exit 2)');
    expect(output).not.toContain('step-2');
    expect(alive(pidIn(pidFile))).toBe(false);
  });

  it('forwards SIGTERM to the step and the check, then exits 143', async () => {
    const pidFile = path.join(dir, 'signal.pid');
    const run = start(
      [
        sh(
          `trap 'echo step-got-term; exit 0' TERM; while [ ! -s ${pidFile} ]; do sleep 0.02; done; echo ready; while :; do sleep 0.05; done`,
        ),
        sh('echo step-2'),
      ],
      sh(`echo $$ > ${pidFile}; exec sleep 60`),
    );
    await run.saw('ready');
    run.child.kill('SIGTERM');
    const { code, output } = await run.ended;
    expect(code).toBe(143);
    expect(output).toContain('step-got-term');
    expect(output).not.toContain('step-2');
    expect(alive(pidIn(pidFile))).toBe(false);
  });

  it('fails when a command does not exist', async () => {
    const { code, output } = await start([['no-such-command-here']], sh('exit 0')).ended;
    expect(code).toBe(127);
    expect(output).toContain('could not run no-such-command-here');
  });
});
