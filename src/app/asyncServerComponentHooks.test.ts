import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from '@babel/parser';

// A hook in an async Server Component reads a promise with `use()`. While that promise is still
// pending React throws its suspension signal out of an async function, where it cannot be
// caught, and the render dies with "Expected a suspended thenable" (Settings > Knowledge did,
// from `useLocale()` in BrandGuidelineSection). Async server code awaits `next-intl/server`.

type Node = { type: string; [key: string]: unknown };

const SRC = path.join(import.meta.dir, '..');
const HOOK = /^use([A-Z]|$)/;
const FUNCTION = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(file);
    return file.endsWith('.tsx') && !/\.(test|spec|stories)\./.test(file) ? [file] : [];
  });
}

function children(node: Node): Node[] {
  return Object.entries(node).flatMap(([key, value]) =>
    key === 'loc' || key === 'extra'
      ? []
      : (Array.isArray(value) ? value : [value]).filter(
          (child): child is Node => typeof (child as Node | null)?.type === 'string',
        ),
  );
}

function hookCalls(body: Node, found: string[] = []): string[] {
  for (const child of children(body)) {
    if (FUNCTION.has(child.type)) continue; // its own scope: a sync helper may use hooks
    const callee = child.type === 'CallExpression' ? (child.callee as Node) : null;
    if (callee?.type === 'Identifier' && HOOK.test(callee.name as string))
      found.push(callee.name as string);
    hookCalls(child, found);
  }
  return found;
}

function hooksInAsyncFunctions(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  if (!/\basync\b/.test(text) || !/\buse(?:[A-Z]\w*)?\(/.test(text)) return [];
  const ast = parse(text, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  }) as unknown as { program: Node & { directives: Array<{ value: { value: string } }> } };
  if (ast.program.directives.some((directive) => directive.value.value === 'use client')) return [];
  const findings: string[] = [];
  const visit = (node: Node) => {
    if (FUNCTION.has(node.type) && node.async)
      for (const hook of hookCalls(node.body as Node))
        findings.push(`${path.relative(SRC, file)}: ${hook}()`);
    children(node).forEach(visit);
  };
  visit(ast.program);
  return findings;
}

describe('async Server Components', () => {
  // Parses every Server Component source; a loaded shared box needs more than the 5 s default.
  it('never call a hook', () => {
    expect(sources(SRC).flatMap(hooksInAsyncFunctions)).toEqual([]);
  }, 30_000);
});
