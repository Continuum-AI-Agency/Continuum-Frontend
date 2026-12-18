import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// auth-js signs out GLOBALLY unless told otherwise: `auth.signOut()` with no scope, and
// `auth.admin.signOut(jwt)` with no second argument, end every session of the account on every
// device — the customer's own devices too when support is holding an impersonated session
// (PP-DT-C-signout-ends-every-device). This ratchet reads every signOut call in the Frontend and
// fails on one with no explicit scope, or with scope 'global' anywhere except
// logoutEverywhereAction (Settings → "Sign out of all devices", which refuses under impersonation).

const FRONTEND = join(import.meta.dir, '../../..');
const SCANNED_DIRS = ['src', 'e2e'];
const GLOBAL_ALLOWED_IN = 'logoutEverywhereAction';
/** The one sanctioned indirection: actions.ts endSessions(scope) forwards a typed scope. */
const FORWARDER = { file: 'src/lib/auth/actions.ts', fn: 'endSessions' };
const SELF = 'src/lib/auth/signOutScope.ratchet.test.ts';
/**
 * Calls that predate the ratchet, as `file:line`. This list may only shrink: a new violation
 * fails, and so does an entry that no longer matches (delete it once the call is fixed).
 */
const BASELINE = new Set<string>([]);

type Violation = { file: string; line: number; reason: string };

/** Blanks comments and string/template contents (same length), so braces inside them never count. */
function maskNonCode(source: string): string {
  const out = source.split('');
  let i = 0;
  const blank = (from: number, to: number) => {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' ';
  };
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      const stop = end === -1 ? source.length : end;
      blank(i, stop);
      i = stop;
    } else if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      blank(i, stop);
      i = stop;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      let k = i + 1;
      while (k < source.length && source[k] !== ch) k += source[k] === '\\' ? 2 : 1;
      blank(i + 1, k);
      i = k + 1;
    } else {
      i += 1;
    }
  }
  return out.join('');
}

function matchingClose(masked: string, openIndex: number, open: string, close: string): number {
  let depth = 0;
  for (let k = openIndex; k < masked.length; k += 1) {
    if (masked[k] === open) depth += 1;
    else if (masked[k] === close) {
      depth -= 1;
      if (depth === 0) return k;
    }
  }
  return -1;
}

type FunctionSpan = { name: string; start: number; end: number };

/** Named functions: `function name(`, and `name = (…) =>` / `name = async function`. */
function functionSpans(masked: string): FunctionSpan[] {
  const spans: FunctionSpan[] = [];
  const declaration =
    /\bfunction\s+([A-Za-z_$][\w$]*)\s*[(<]|\b([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)/g;
  for (const match of masked.matchAll(declaration)) {
    const name = match[1] ?? match[2];
    const bodyOpen = masked.indexOf('{', match.index + match[0].length - 1);
    if (!name || bodyOpen === -1) continue;
    const bodyClose = matchingClose(masked, bodyOpen, '{', '}');
    if (bodyClose !== -1) spans.push({ name, start: bodyOpen, end: bodyClose });
  }
  return spans;
}

function enclosingFunction(spans: FunctionSpan[], offset: number): string | null {
  const containing = spans
    .filter((span) => span.start < offset && offset < span.end)
    .sort((a, b) => a.end - a.start - (b.end - b.start));
  return containing[0]?.name ?? null;
}

function splitTopLevelArgs(text: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if ('([{'.includes(ch)) depth += 1;
    if (')]}'.includes(ch)) depth -= 1;
    if (ch === ',' && depth === 0) {
      args.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim()) args.push(current.trim());
  return args;
}

type Scope = { kind: 'literal'; value: string } | { kind: 'variable' } | { kind: 'missing' };

function readScope(arg: string | undefined, isAdminApi: boolean): Scope {
  if (!arg) return { kind: 'missing' };
  if (isAdminApi) {
    const literal = /^(['"`])(\w+)\1$/.exec(arg);
    return literal ? { kind: 'literal', value: literal[2] } : { kind: 'variable' };
  }
  const literal = /\bscope\s*:\s*(['"`])(\w+)\1/.exec(arg);
  if (literal) return { kind: 'literal', value: literal[2] };
  if (/\bscope\s*(?::|,|\})/.test(arg)) return { kind: 'variable' };
  return { kind: 'missing' };
}

export function scanSignOutCalls(file: string, source: string): Violation[] {
  const masked = maskNonCode(source);
  const spans = functionSpans(masked);
  const violations: Violation[] = [];
  const lineOf = (offset: number) => source.slice(0, offset).split('\n').length;

  // Only the auth API's signOut: `<x>.auth.signOut`, `auth.signOut`, `<x>.auth.admin.signOut`.
  for (const match of masked.matchAll(/\bauth\s*\.\s*(admin\s*\.\s*)?signOut\b/g)) {
    const at = match.index;
    const isAdminApi = Boolean(match[1]);
    const afterName = at + match[0].length;
    const parenOpen = masked.slice(afterName).search(/\S/) + afterName;
    if (masked[parenOpen] !== '(') {
      violations.push({
        file,
        line: lineOf(at),
        reason: 'signOut is referenced without being called; call it with an explicit scope',
      });
      continue;
    }
    const parenClose = matchingClose(masked, parenOpen, '(', ')');
    const args = splitTopLevelArgs(source.slice(parenOpen + 1, parenClose));
    const scope = readScope(isAdminApi ? args[1] : args[0], isAdminApi);
    const fn = enclosingFunction(spans, at);

    if (scope.kind === 'missing') {
      violations.push({
        file,
        line: lineOf(at),
        reason: 'signOut without an explicit scope (auth-js defaults to global)',
      });
    } else if (scope.kind === 'variable') {
      if (!(file === FORWARDER.file && fn === FORWARDER.fn)) {
        violations.push({
          file,
          line: lineOf(at),
          reason: `signOut scope is not a literal; only ${FORWARDER.fn} in ${FORWARDER.file} may forward one`,
        });
      }
    } else if (scope.value === 'global' && fn !== GLOBAL_ALLOWED_IN) {
      violations.push({
        file,
        line: lineOf(at),
        reason: `signOut with scope 'global' outside ${GLOBAL_ALLOWED_IN}`,
      });
    }
  }

  // The forwarder takes its scope from its callers, so each call of it is held to the same rule.
  if (file === FORWARDER.file) {
    for (const match of masked.matchAll(new RegExp(`\\b${FORWARDER.fn}\\s*\\(`, 'g'))) {
      const fn = enclosingFunction(spans, match.index);
      const declaration = /function\s*$/.test(
        masked.slice(Math.max(0, match.index - 20), match.index),
      );
      if (declaration) continue;
      const open = match.index + match[0].length - 1;
      const arg = source.slice(open + 1, matchingClose(masked, open, '(', ')')).trim();
      const literal = /^(['"`])(\w+)\1$/.exec(arg)?.[2];
      if (!literal) {
        violations.push({
          file,
          line: lineOf(match.index),
          reason: `${FORWARDER.fn} called without a literal scope`,
        });
      } else if (literal === 'global' && fn !== GLOBAL_ALLOWED_IN) {
        violations.push({
          file,
          line: lineOf(match.index),
          reason: `${FORWARDER.fn}('global') outside ${GLOBAL_ALLOWED_IN}`,
        });
      }
    }
  }
  return violations;
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return /\.(?:ts|tsx|js|jsx|mjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts')
      ? [path]
      : [];
  });
}

describe('signOut scope ratchet: the scanner', () => {
  const scan = (source: string, file = 'src/x.ts') => scanSignOutCalls(file, source);

  it('flags a user signOut with no scope', () => {
    expect(scan('async function a() { await supabase.auth.signOut(); }')).toHaveLength(1);
    expect(scan('async function a() { await supabase.auth.signOut({}); }')).toHaveLength(1);
  });

  it('flags an admin signOut with no scope argument', () => {
    expect(scan('async function a() { await admin.auth.admin.signOut(jwt); }')).toHaveLength(1);
  });

  it("flags scope 'global' outside logoutEverywhereAction, for both APIs", () => {
    expect(scan("function a() { supabase.auth.signOut({ scope: 'global' }); }")).toHaveLength(1);
    expect(scan("function a() { admin.auth.admin.signOut(jwt, 'global'); }")).toHaveLength(1);
  });

  it("allows scope 'global' inside logoutEverywhereAction and local/others anywhere", () => {
    expect(
      scan(
        "export async function logoutEverywhereAction() { await s.auth.signOut({ scope: 'global' }); }",
      ),
    ).toEqual([]);
    expect(scan("const a = async () => { await s.auth.signOut({ scope: 'local' }); };")).toEqual(
      [],
    );
    expect(scan("function a() { s.auth.admin.signOut(jwt, 'others'); }")).toEqual([]);
  });

  it('flags a forwarded scope outside the sanctioned forwarder', () => {
    expect(scan('function a(scope) { s.auth.signOut({ scope }); }')).toHaveLength(1);
  });

  it("holds the forwarder's callers to the same rule", () => {
    const actions = `
      export async function logoutAction() { return endSessions('local'); }
      export async function logoutEverywhereAction() { return endSessions('global'); }
      async function endSessions(scope: 'local' | 'global') {
        const { error } = await supabase.auth.signOut({ scope });
      }`;
    expect(scanSignOutCalls(FORWARDER.file, actions)).toEqual([]);
    const leaky = actions.replace("endSessions('local')", "endSessions('global')");
    expect(scanSignOutCalls(FORWARDER.file, leaky)).toHaveLength(1);
  });

  it('ignores signOut in comments and strings, and a bare call of something else', () => {
    expect(scan("// supabase.auth.signOut()\nconst s = 'x.auth.signOut()'; signOut();")).toEqual([]);
    expect(scan('results.signOut = { landedOn: "/login" };')).toEqual([]);
  });

  it('flags a detached reference that would be called later', () => {
    expect(scan('const end = supabase.auth.signOut;')).toHaveLength(1);
  });
});

describe('signOut scope ratchet: the Frontend', () => {
  const files = SCANNED_DIRS.flatMap((dir) => sourceFiles(join(FRONTEND, dir)))
    .map((path) => ({ file: relative(FRONTEND, path), source: readFileSync(path, 'utf8') }))
    .filter(({ file, source }) => file !== SELF && source.includes('signOut'));

  it('finds no signOut without an explicit scope, and no global scope outside logoutEverywhereAction', () => {
    const found = files.flatMap(({ file, source }) => scanSignOutCalls(file, source));
    expect(found.filter((v) => !BASELINE.has(`${v.file}:${v.line}`))).toEqual([]);
  });

  it('keeps the baseline honest: every entry still matches a call, so a fixed one is removed', () => {
    const found = new Set(
      files.flatMap(({ file, source }) => scanSignOutCalls(file, source)).map((v) => `${v.file}:${v.line}`),
    );
    expect([...BASELINE].filter((entry) => !found.has(entry))).toEqual([]);
  });

  it('still sees the sanctioned calls, so a moved or renamed one cannot pass vacuously', () => {
    const actions = files.find(({ file }) => file === FORWARDER.file)?.source ?? '';
    expect(actions).toContain(`function ${GLOBAL_ALLOWED_IN}(`);
    expect(actions).toContain('.auth.signOut({ scope })');
    expect(files.filter(({ source }) => source.includes('auth.admin.signOut(')).length).toBeGreaterThan(1);
  });
});
