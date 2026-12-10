// The Optimizer's messages in the words a brand uses for its Meta purchase.
//
// Every sentence that counts results picks its noun from an ICU select keyed by the result kind
// (`{result, select, purchases {compras} leads {…} …}`), so naming a brand's purchase is rewriting
// that one branch, in whatever language the page is in. "Compra" the verb ("qué compra este
// portafolio") is in no such branch and stays. Google's own selects stay too: the name is for what
// Meta reports as a purchase.
//
// A message comes in two shapes: its ICU text (tests, the dev server) and, in a production build, the
// tree `precompile` (next.config.ts) makes of it. Both are renamed by the same rule.

import type { PurchaseWords } from '@continuum/contracts';
import type { AbstractIntlMessages } from 'next-intl';

/** Messages that are the noun by themselves. */
const NOUNS: Readonly<Record<string, 'many' | 'one' | 'Many' | 'One'>> = {
  optimizer_metricPurchases: 'Many',
  optimizer_nounPurchase: 'one',
  optimizer_nounPurchases: 'many',
  purchases_a0718ef: 'Many',
  purchase_5b5e9c6: 'One',
};

/** A purchase's cost is "CPA" on the platform; named, it says what it is the cost of. */
const COSTS: Readonly<Record<string, { es: string; other: string }>> = {
  optimizer_metricCPA: { es: 'Costo por', other: 'Cost per' },
  optimizer_metricTargetCPA: { es: 'Meta de costo por', other: 'Target cost per' },
};

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const wordOf = (words: PurchaseWords, form: 'many' | 'one' | 'Many' | 'One'): string =>
  form === 'one'
    ? words.one
    : form === 'One'
      ? capital(words.one)
      : form === 'Many'
        ? words.many
        : words.many.toLowerCase();

/** The index just past the brace that closes the one at `open`. */
function closing(message: string, open: number): number {
  let depth = 0;
  for (let at = open; at < message.length; at += 1) {
    if (message[at] === '{') depth += 1;
    else if (message[at] === '}') {
      depth -= 1;
      if (depth === 0) return at + 1;
    }
  }
  return message.length;
}

const PLURAL = /^(compras|purchases)$/i;
const NOUN = /\b(compras?|purchases?)\b/gi;

const renameNouns = (text: string, words: PurchaseWords): string =>
  text.replace(NOUN, (found) => {
    const upper = found[0] === found[0]?.toUpperCase();
    return wordOf(words, PLURAL.test(found) ? (upper ? 'Many' : 'many') : upper ? 'One' : 'one');
  });

/** A select this rewrites: one that also names conversations, so it counts Meta's results. */
const countsMeta = (message: string): boolean =>
  /\bconversations \{/.test(message) && !/\{bucket, select/.test(message);

export function renamePurchases(
  key: string,
  message: string,
  words: PurchaseWords,
  locale = 'es',
): string {
  const form = NOUNS[key];
  if (form) return wordOf(words, form);
  const cost = COSTS[key];
  if (cost) return `${locale.startsWith('es') ? cost.es : cost.other} ${words.one}`;
  if (key.startsWith('google') || !countsMeta(message)) return message;
  let out = '';
  let from = 0;
  for (const branch of message.matchAll(/\bpurchases? \{/g)) {
    const open = branch.index + branch[0].length - 1;
    if (open < from) continue;
    const end = closing(message, open);
    // The branch's own label stays (it is the kind's key); only what it prints changes. A nested
    // select's labels (`yes {compras}`) carry no noun, so its body is renamed whole.
    out += message.slice(from, open) + renameNouns(message.slice(open, end), words);
    from = end;
  }
  return out + message.slice(from);
}

// --- the precompiled shape (icu-minify) --------------------------------------------------------
// A message or a branch is literal text or a list of nodes. A node is literal text, 0 for `#`,
// [arg], [arg, 1 select | 2 plural | 3 ordinal, branches], [arg, 4..6, style] or [tag, ...children].

const BRANCHING: ReadonlySet<unknown> = new Set([1, 2, 3]);
const PURCHASE_BRANCH = /^purchases?$/;

type Branches = Record<string, unknown>;

const branchesOf = (node: unknown): Branches | null =>
  Array.isArray(node) && BRANCHING.has(node[1]) ? (node[2] as Branches) : null;

/** The nodes directly inside a node that is a tag. */
const childrenOf = (node: unknown): unknown[] =>
  Array.isArray(node) && typeof node[1] !== 'number' ? node.slice(1) : [];

function someNode(nodes: unknown, test: (node: unknown) => boolean): boolean {
  if (!Array.isArray(nodes)) return false;
  return nodes.some(
    (node) =>
      test(node) ||
      Object.values(branchesOf(node) ?? {}).some((branch) => someNode(branch, test)) ||
      someNode(childrenOf(node), test),
  );
}

const compiledCountsMeta = (message: unknown[]): boolean =>
  someNode(message, (node) => Object.hasOwn(branchesOf(node) ?? {}, 'conversations')) &&
  !someNode(message, (node) => Array.isArray(node) && node[0] === 'bucket' && node[1] === 1);

function renameNodes(nodes: unknown, words: PurchaseWords, inside: boolean): unknown {
  if (typeof nodes === 'string') return inside ? renameNouns(nodes, words) : nodes;
  if (!Array.isArray(nodes)) return nodes;
  return nodes.map((node) => {
    if (!Array.isArray(node)) return renameNodes(node, words, inside);
    const branches = branchesOf(node);
    if (branches) {
      const named = Object.entries(branches).map(([key, branch]) => [
        key,
        renameNodes(branch, words, inside || PURCHASE_BRANCH.test(key)),
      ]);
      return [node[0], node[1], Object.fromEntries(named)];
    }
    const children = childrenOf(node);
    return children.length > 0
      ? [node[0], ...(renameNodes(children, words, inside) as unknown[])]
      : node;
  });
}

/** `renamePurchases` for a message a production build already compiled. */
export function renameCompiledPurchases(
  key: string,
  message: unknown,
  words: PurchaseWords,
  locale = 'es',
): unknown {
  if (typeof message === 'string') return renamePurchases(key, message, words, locale);
  if (!Array.isArray(message) || key.startsWith('google') || !compiledCountsMeta(message))
    return message;
  return renameNodes(message, words, false);
}

/** `scale`'s messages with the brand's words; every other namespace as it was. */
export function messagesWithPurchaseWords(
  messages: AbstractIntlMessages,
  words: PurchaseWords,
  locale = 'es',
): AbstractIntlMessages {
  const scale = messages.scale;
  if (!scale || typeof scale === 'string') return messages;
  return {
    ...messages,
    scale: Object.fromEntries(
      Object.entries(scale).map(([key, value]) => [
        key,
        renameCompiledPurchases(key, value, words, locale),
      ]),
    ) as AbstractIntlMessages,
  };
}
