#!/usr/bin/env node
/**
 * Compiles i420Simd.rs into the base64 module the video export loads. Needs rustc with the
 * wasm32-unknown-unknown target; nothing else does, because the result is checked in.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const dir = resolve(import.meta.dirname, '../src/StudioCanvas/utils/splice');
const source = join(dir, 'i420Simd.rs');
const work = mkdtempSync(join(tmpdir(), 'i420-'));
try {
  const wasm = join(work, 'i420.wasm');
  const flags = [
    ...['--edition', '2021', '--crate-type', 'cdylib', '--target', 'wasm32-unknown-unknown'],
    ...['-C', 'opt-level=3', '-C', 'target-feature=+simd128', '-C', 'panic=abort'],
    ...['-C', 'strip=symbols', '-C', 'link-arg=--import-memory', '-C', 'link-arg=--no-entry'],
    ...['-C', 'link-arg=--stack-first', '-C', 'link-arg=-zstack-size=65536'],
  ];
  execFileSync('rustc', [...flags, '-o', wasm, source], { stdio: 'inherit' });
  const hash = createHash('sha256').update(readFileSync(source)).digest('hex');
  writeFileSync(
    join(dir, 'i420SimdWasm.ts'),
    `// Generated from i420Simd.rs by \`bun run build:i420\`. Do not edit.
export const I420_SIMD_SOURCE_SHA256 =
  '${hash}';
export const I420_SIMD_WASM_BASE64 =
  '${readFileSync(wasm).toString('base64')}';
`,
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}
