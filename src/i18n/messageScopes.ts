import manifest from './message-scopes.generated.json';

export type MessageScope = keyof typeof manifest.scopes;
type ScopeKeys = Readonly<Record<string, readonly string[]>>;

const scopes: Readonly<Record<string, ScopeKeys>> = manifest.scopes;
const parents: Readonly<Record<string, string | null>> = manifest.parents;
const additions = new Map<MessageScope, ScopeKeys>();

/** Whether a layout above the scope already put messages on the page. */
export function hasParentScope(scope: MessageScope): boolean {
  return parents[scope] !== null;
}

/**
 * The scope's messages that no layout above it sends. Only layouts count: the ones around a page
 * are mounted whenever it is, on a first load and after a navigation, and what each sends depends
 * on nothing but itself. Another route's messages may never have arrived.
 */
export function addedKeys(scope: MessageScope): ScopeKeys {
  const known = additions.get(scope);
  if (known) return known;
  const sent = new Set<string>();
  for (let above = parents[scope]; above; above = parents[above])
    for (const [namespace, keys] of Object.entries(scopes[above] ?? {}))
      for (const key of keys) sent.add(`${namespace}.${key}`);
  const added = Object.fromEntries(
    Object.entries(scopes[scope] ?? {})
      .map(
        ([namespace, keys]) =>
          [namespace, keys.filter((key) => !sent.has(`${namespace}.${key}`))] as const,
      )
      .filter(([, keys]) => keys.length > 0),
  );
  additions.set(scope, added);
  return added;
}
