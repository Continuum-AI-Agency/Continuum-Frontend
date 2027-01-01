// Finds the number formats that would print a Spanish screen the Spain way ("10.615", "0,3x",
// "9,7 %") instead of the Mexican way the owner picked (2026-12-29: "1,200 · $30,000 · −10%").
// `Intl.NumberFormat('es')`, `n.toLocaleString(uiLocale)` and next-intl's `format.number()` all
// hand the bare "es" tag to Intl; a screen routes its tag through `intlNumberLocale` instead.
//
// A locale argument passes when it is `intlNumberLocale(…)`, a literal tag that is not a Spain
// one ("en-US", "es-MX"), or something built only from those: a ternary, a const bound to one, a
// const map of them, or a same-file function that returns one. Anything else (a bare `locale`,
// `undefined`, no argument at all) can be "es" at run time and is reported. Dates are not
// numbers: `toLocaleString` on a Date, or with date fields in its options, is left alone.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from '@babel/parser';

type Node = { type: string; loc?: { start: { line: number } }; [key: string]: unknown };

export type RawNumberFormat = { file: string; line: number; kind: string };

const DATE_OPTIONS = new Set([
  'weekday',
  'era',
  'year',
  'month',
  'day',
  'hour',
  'minute',
  'second',
  'dateStyle',
  'timeStyle',
  'timeZone',
  'timeZoneName',
  'hour12',
  'hourCycle',
  'dayPeriod',
  'fractionalSecondDigits',
]);
const SAFE_HELPERS = new Set(['intlNumberLocale']);
const FORMATTER_HOOKS = new Set(['useFormatter', 'getFormatter']);
const WRAPPERS = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'ParenthesizedExpression',
  'TSTypeAssertion',
  'AwaitExpression',
]);

function children(node: Node): Node[] {
  return Object.entries(node).flatMap(([key, value]) =>
    key === 'loc' || key === 'extra' || key === 'leadingComments' || key === 'trailingComments'
      ? []
      : (Array.isArray(value) ? value : [value]).filter(
          (child): child is Node => typeof (child as Node | null)?.type === 'string',
        ),
  );
}

function walk(node: Node, visit: (node: Node) => void): void {
  visit(node);
  for (const child of children(node)) walk(child, visit);
}

function unwrap(node: Node | undefined): Node | undefined {
  let current = node;
  while (current && WRAPPERS.has(current.type)) current = current.expression as Node;
  return current;
}

function nameOf(node: Node | undefined): string | null {
  const bare = unwrap(node);
  return bare?.type === 'Identifier' ? (bare.name as string) : null;
}

function isSpainTag(tag: string): boolean {
  return /^es(-|$)/i.test(tag) && tag.toLowerCase() !== 'es-mx';
}

function isDateType(annotation: Node | undefined): boolean {
  const type = (annotation?.typeAnnotation as Node | undefined) ?? annotation;
  if (!type) return false;
  if (type.type === 'TSTypeReference') return nameOf(type.typeName as Node) === 'Date';
  if (type.type === 'TSUnionType')
    return (type.types as Node[]).some((member) => isDateType(member));
  return false;
}

class FileScope {
  readonly bindings = new Map<string, Node>();
  readonly dates = new Set<string>();
  readonly functions = new Map<string, Node>();
  readonly formatters = new Set<string>();

  constructor(program: Node, source: string) {
    const text = (node: Node | undefined) =>
      node ? source.slice(node.start as number, node.end as number) : '';
    walk(program, (node) => {
      if (node.type === 'VariableDeclarator') {
        const id = node.id as Node;
        const init = unwrap(node.init as Node | undefined);
        if (id.type !== 'Identifier') return;
        const name = id.name as string;
        if (isDateType(id.typeAnnotation as Node | undefined)) this.dates.add(name);
        if (!init) return;
        if (init.type === 'NewExpression' && nameOf(init.callee as Node) === 'Date')
          this.dates.add(name);
        if (init.type === 'ArrowFunctionExpression' || init.type === 'FunctionExpression')
          this.functions.set(name, init);
        if (
          init.type === 'CallExpression' &&
          FORMATTER_HOOKS.has(nameOf(init.callee as Node) ?? '')
        )
          this.formatters.add(name);
        this.bindings.set(name, init);
      }
      if (node.type === 'FunctionDeclaration' && (node.id as Node | null)?.type === 'Identifier')
        this.functions.set((node.id as Node).name as string, node);
      if (
        node.type === 'FunctionDeclaration' ||
        node.type === 'ArrowFunctionExpression' ||
        node.type === 'FunctionExpression' ||
        node.type === 'ObjectMethod' ||
        node.type === 'ClassMethod'
      ) {
        for (const param of (node.params as Node[]) ?? []) {
          const target = param.type === 'AssignmentPattern' ? (param.left as Node) : param;
          if (target.type !== 'Identifier') continue;
          const annotation = target.typeAnnotation as Node | undefined;
          if (isDateType(annotation)) this.dates.add(target.name as string);
          if (/\b(useFormatter|getFormatter)\b/.test(text(annotation)))
            this.formatters.add(target.name as string);
        }
      }
    });
  }

  safeLocale(node: Node | undefined, seen = new Set<Node>()): boolean {
    const bare = unwrap(node);
    if (!bare || seen.has(bare)) return false;
    seen.add(bare);
    switch (bare.type) {
      case 'StringLiteral':
        return !isSpainTag(bare.value as string);
      case 'TemplateLiteral':
        return (
          (bare.expressions as Node[]).length === 0 &&
          !isSpainTag(((bare.quasis as Node[])[0]?.value as { cooked: string }).cooked)
        );
      case 'ConditionalExpression':
        return (
          this.safeLocale(bare.consequent as Node, seen) &&
          this.safeLocale(bare.alternate as Node, seen)
        );
      case 'LogicalExpression':
        return (
          this.safeLocale(bare.left as Node, seen) && this.safeLocale(bare.right as Node, seen)
        );
      case 'ObjectExpression':
        return (bare.properties as Node[]).every(
          (property) =>
            property.type === 'ObjectProperty' && this.safeLocale(property.value as Node, seen),
        );
      case 'MemberExpression':
        return this.safeLocale(bare.object as Node, seen);
      case 'Identifier': {
        const name = bare.name as string;
        if (name === 'undefined') return false;
        const bound = this.bindings.get(name);
        return bound ? this.safeLocale(bound, seen) : false;
      }
      case 'CallExpression': {
        const callee = nameOf(bare.callee as Node);
        if (!callee) return false;
        if (SAFE_HELPERS.has(callee)) return true;
        const fn = this.functions.get(callee);
        return fn ? this.returnsSafe(fn, seen) : false;
      }
      default:
        return false;
    }
  }

  private returnsSafe(fn: Node, seen: Set<Node>): boolean {
    const body = fn.body as Node;
    if (body.type !== 'BlockStatement') return this.safeLocale(body, seen);
    const returns: Node[] = [];
    walk(body, (node) => {
      if (node.type === 'ReturnStatement') returns.push(node.argument as Node);
    });
    return returns.length > 0 && returns.every((value) => this.safeLocale(value, seen));
  }

  isDate(receiver: Node): boolean {
    const bare = unwrap(receiver);
    if (!bare) return false;
    if (bare.type === 'NewExpression') return nameOf(bare.callee as Node) === 'Date';
    if (bare.type === 'Identifier') return this.dates.has(bare.name as string);
    return false;
  }
}

function hasDateOptions(options: Node | undefined): boolean {
  const bare = unwrap(options);
  return (
    bare?.type === 'ObjectExpression' &&
    (bare.properties as Node[]).some(
      (property) =>
        property.type === 'ObjectProperty' &&
        DATE_OPTIONS.has(
          ((property.key as Node).name as string) ?? ((property.key as Node).value as string),
        ),
    )
  );
}

function isScreenTag(locale: Node | undefined): boolean {
  const bare = unwrap(locale);
  return bare?.type === 'CallExpression' && nameOf(bare.callee as Node) === 'intlNumberLocale';
}

function hasOption(options: Node | undefined, key: string, value: string): boolean {
  let found = false;
  if (options)
    walk(options, (node) => {
      if (
        node.type === 'ObjectProperty' &&
        nameOf(node.key as Node) === key &&
        (node.value as Node).type === 'StringLiteral' &&
        (node.value as Node).value === value
      )
        found = true;
    });
  return found;
}

/** What Intl's Mexican data spells differently from the product, which intlNumberFormat fixes:
 *  compact thousands ("12.5 k" for "12.5 mil") and foreign money ("USD 2.50" for "$2.50 USD"). */
function misspelled(options: Node | undefined): string | null {
  if (hasOption(options, 'notation', 'compact')) return 'compact';
  if (hasOption(options, 'style', 'currency')) return 'currency';
  return null;
}

function isIntlNumberFormat(callee: Node): boolean {
  const bare = unwrap(callee);
  return (
    bare?.type === 'MemberExpression' &&
    nameOf(bare.object as Node) === 'Intl' &&
    nameOf(bare.property as Node) === 'NumberFormat'
  );
}

export function rawNumberFormatsIn(source: string, file: string): RawNumberFormat[] {
  if (!/Intl\.NumberFormat|toLocaleString|useFormatter|getFormatter|locales=/.test(source))
    return [];
  const program = parse(source, {
    sourceType: 'module',
    plugins: file.endsWith('.tsx') ? ['typescript', 'jsx'] : ['typescript'],
    errorRecovery: true,
  }).program as unknown as Node;
  const scope = new FileScope(program, source);
  const found: RawNumberFormat[] = [];
  const report = (node: Node, kind: string) =>
    found.push({ file, line: node.loc?.start.line ?? 0, kind });

  walk(program, (node) => {
    // <NumberFlow locales={…}> hands its tag to Intl.NumberFormat the same way.
    if (node.type === 'JSXAttribute' && (node.name as Node).name === 'locales') {
      const value = node.value as Node | null;
      const expression =
        value?.type === 'JSXExpressionContainer'
          ? (value.expression as Node)
          : (value ?? undefined);
      if (!scope.safeLocale(expression)) report(node, 'locales prop');
      return;
    }
    if (node.type !== 'NewExpression' && node.type !== 'CallExpression') return;
    const callee = unwrap(node.callee as Node) as Node;
    const args = node.arguments as Node[];
    if (isIntlNumberFormat(callee)) {
      if (!scope.safeLocale(args[0])) report(node, 'Intl.NumberFormat');
      else if (isScreenTag(args[0]) && misspelled(args[1])) report(node, misspelled(args[1]) ?? '');
      return;
    }
    if (node.type !== 'CallExpression' || callee.type !== 'MemberExpression') return;
    const method = nameOf(callee.property as Node);
    if (method === 'toLocaleString') {
      const receiver = callee.object as Node;
      if (scope.isDate(receiver) || hasDateOptions(args[1])) return;
      if (!scope.safeLocale(args[0])) report(node, 'toLocaleString');
      else if (isScreenTag(args[0]) && misspelled(args[1]) === 'currency') report(node, 'currency');
      return;
    }
    if (method === 'number' && scope.formatters.has(nameOf(callee.object as Node) ?? ''))
      report(node, 'format.number');
  });
  return found;
}

const SKIPPED_DIRECTORIES = new Set(['__tests__', 'node_modules', '(dev)', 'dev-preview']);

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return SKIPPED_DIRECTORIES.has(entry.name) ? [] : sources(file);
    return /\.tsx?$/.test(entry.name) &&
      !/\.(test|spec|stories|bench|d)\.tsx?$/.test(entry.name) &&
      !/\.dev\.tsx?$/.test(entry.name)
      ? [file]
      : [];
  });
}

/** Every raw number format under `root` (the `src` folder), paths relative to `root`'s parent. */
export function rawNumberFormats(root: string): RawNumberFormat[] {
  const base = path.dirname(root);
  return sources(root).flatMap((file) =>
    rawNumberFormatsIn(readFileSync(file, 'utf8'), path.relative(base, file)),
  );
}
