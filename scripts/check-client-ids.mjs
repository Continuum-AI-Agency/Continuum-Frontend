#!/usr/bin/env node
// Blocks real Meta ad-account ids (`act_` + 8 or more digits) and long numeric Meta ids
// (15 to 19 digits: pages, Instagram accounts, businesses, pixels, campaigns, ad sets, ads)
// from entering this repository. The repo is public: a client's ids belong in the database
// or in a bench's environment, never in source, tests or fixtures.
//
// Default mode reads the lines ADDED by the staged diff, so content that predates the guard
// never blocks an unrelated edit. `--all` audits every tracked file instead.
//
// Neutral fixture ids pass: a run of five or more zeros (act_000000000000,
// 100000000000001, 700000000001001), at most two distinct digits, or a 12345678 /
// 98765432 counting run. Anything else that is genuinely public (a Meta Help Centre
// article id, for instance) can stay on a line that carries `client-ids: allow`.
//
// Usage: node scripts/check-client-ids.mjs [--all]
//        bun run check:client-ids

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const ALLOW_MARKER = 'client-ids: allow';

const ACT_ID = /(?<![A-Za-z0-9])act_(\d{8,})/g;
// Standalone digit runs: not inside a word or hex string, not a decimal fraction.
const LONG_ID = /(?<![\w.])(\d{15,19})(?![\dA-Za-z])/g;
// Dates and timestamps written as digits (20261119204418100) are not ids.
const DATE_PREFIX = /^20[2-3]\d(0[1-9]|1[0-2])[0-3]\d/;
// Integer limits that tests legitimately spell out.
const NUMERIC_LIMITS = new Set([
  '9223372036854775807',
  '9223372036854775808',
  '9007199254740991',
  '9007199254740992',
  '9007199254740993',
  '18446744073709551615',
]);

/** True for digit strings that are obviously placeholders, not real platform ids. */
export function isNeutralDigits(digits) {
  if (/0{5,}/.test(digits)) return true;
  if (new Set(digits).size <= 2) return true;
  if (digits.includes('12345678') || digits.includes('98765432')) return true;
  if (/(\d)\1{5,}/.test(digits)) return true;
  return false;
}

/** The real-looking ids on one line of text, in order of appearance. */
export function findClientIds(line) {
  if (line.includes(ALLOW_MARKER)) return [];
  const found = [];
  for (const match of line.matchAll(ACT_ID)) {
    if (!isNeutralDigits(match[1])) found.push(match[0]);
  }
  for (const match of line.matchAll(LONG_ID)) {
    const digits = match[1];
    const isActSuffix = line.slice(Math.max(0, match.index - 4), match.index) === 'act_';
    if (isActSuffix || NUMERIC_LIMITS.has(digits) || DATE_PREFIX.test(digits)) continue;
    if (!isNeutralDigits(digits)) found.push(digits);
  }
  return found;
}

/** Files whose content is data the guard cannot read line by line. */
const BINARY_PATH = /\.(png|jpe?g|gif|webp|avif|ico|pdf|zip|gz|xlsx|xls|docx|pptx|mp4|mov|webm|mp3|wav|woff2?|ttf|otf|glb|gltf|bin|wasm|lockb)$/i;

/** Lines added by the staged diff, as { file, line, text }. */
export function parseAddedLines(diff) {
  const added = [];
  let file = null;
  let lineNo = 0;
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('+++ ')) {
      file = raw === '+++ /dev/null' ? null : raw.replace(/^\+\+\+ b\//, '');
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      lineNo = Number(hunk[1]);
      continue;
    }
    if (!file || raw.startsWith('--- ')) continue;
    if (raw.startsWith('+')) {
      added.push({ file, line: lineNo, text: raw.slice(1) });
      lineNo += 1;
    } else if (!raw.startsWith('-') && !raw.startsWith('\\')) {
      lineNo += 1;
    }
  }
  return added;
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
}

function stagedFindings() {
  const diff = git(['diff', '--cached', '--no-color', '--no-ext-diff', '-U0', '--diff-filter=ACMR']);
  return parseAddedLines(diff)
    .filter(({ file }) => !BINARY_PATH.test(file))
    .flatMap(({ file, line, text }) => findClientIds(text).map((id) => ({ file, line, id })));
}

function allFindings() {
  const files = git(['ls-files', '-z']).split('\0').filter((f) => f && !BINARY_PATH.test(f));
  const findings = [];
  for (const file of files) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    if (text.includes('\0')) continue;
    text.split('\n').forEach((line, index) => {
      for (const id of findClientIds(line)) findings.push({ file, line: index + 1, id });
    });
  }
  return findings;
}

function main() {
  const all = process.argv.includes('--all');
  const findings = all ? allFindings() : stagedFindings();
  if (findings.length === 0) {
    console.log(`[check-client-ids] OK (${all ? 'all tracked files' : 'staged lines'})`);
    return;
  }
  console.error('[check-client-ids] Real-looking Meta ids found. This repo is public:');
  for (const { file, line, id } of findings.slice(0, 50)) console.error(`  ${file}:${line}  ${id}`);
  if (findings.length > 50) console.error(`  … and ${findings.length - 50} more`);
  console.error(
    'Use a neutral fixture id (act_000000000000, 100000000000001), read real ids from the\n' +
      `bench environment, or mark a genuinely public id with a "${ALLOW_MARKER}" comment.`,
  );
  process.exit(1);
}

if (import.meta.main ?? process.argv[1]?.endsWith('check-client-ids.mjs')) main();
