// Streamdown's plugins, each downloaded by the first answer that needs it. KaTeX and Shiki are most
// of the renderer's weight and almost no agent answer holds a formula or a code block.

import type { DiagramPlugin } from '@streamdown/mermaid';
import { type ComponentProps, useEffect, useSyncExternalStore } from 'react';
import type { Streamdown } from 'streamdown';

type Plugins = NonNullable<ComponentProps<typeof Streamdown>['plugins']>;
type OnDemand = 'cjk' | 'code' | 'math';

// Streamdown asks for a synchronous handle, but only a diagram needs the renderer.
const mermaid: DiagramPlugin = {
  name: 'mermaid',
  type: 'diagram',
  language: 'mermaid',
  getMermaid(initialConfig) {
    let config = initialConfig;
    return {
      initialize(next) {
        config = next;
      },
      async render(id, source) {
        const { mermaid } = await import('@streamdown/mermaid');
        return mermaid.getMermaid(config).render(id, source);
      },
    };
  },
};

const NEEDED: Record<OnDemand, RegExp> = {
  cjk: /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/u,
  code: /^\s*(?:[-*+>]\s+|\d+[.)]\s+)*(?:```|~~~)/mu,
  // Single dollars are money here, not maths: the plugin's own default.
  math: /\$\$/u,
};

const LOAD: Record<OnDemand, () => Promise<Plugins>> = {
  cjk: async () => ({ cjk: (await import('@streamdown/cjk')).cjk }),
  code: async () => ({ code: (await import('@streamdown/code')).code }),
  math: async () => ({ math: (await import('./markdownMath')).math }),
};

const KINDS = Object.keys(NEEDED) as OnDemand[];
const loaded: Partial<Record<OnDemand, Plugins>> = {};
const loading = new Set<OnDemand>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function load(kind: OnDemand): void {
  if (loaded[kind] || loading.has(kind)) return;
  loading.add(kind);
  LOAD[kind]()
    .then((plugin) => {
      loaded[kind] = plugin;
      for (const listener of listeners) listener();
    })
    // The answer reads without it (plain code, the formula's source); the next one asks again.
    .catch((error: unknown) => console.warn(`[markdown] The ${kind} plugin did not load`, error))
    .finally(() => loading.delete(kind));
}

// Streamdown compares `plugins` BY IDENTITY and parses every block again when it changes, so each
// combination is one object for the life of the page.
const sets = new Map<string, Plugins>();
function pluginSet(key: string): Plugins {
  let set = sets.get(key);
  if (!set) {
    set = Object.assign({ mermaid }, ...KINDS.filter((kind) => key.includes(kind)).map((kind) => loaded[kind]));
    sets.set(key, set as Plugins);
  }
  return set as Plugins;
}

/** The plugins this markdown needs, those not here yet left out until they arrive. */
export function useMarkdownPlugins(markdown: string): Plugins {
  const needed = KINDS.filter((kind) => NEEDED[kind].test(markdown));
  const ready = () => needed.filter((kind) => loaded[kind]).join();
  const key = useSyncExternalStore(subscribe, ready, ready);
  const wanted = needed.join();
  useEffect(() => {
    for (const kind of KINDS) if (wanted.includes(kind)) load(kind);
  }, [wanted]);
  return pluginSet(key);
}
