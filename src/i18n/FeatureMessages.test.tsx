// Each layout sends only the messages the layouts above it did not, so a page's HTML carries every
// message once, and every client component still finds all of its own. The catalogs are the real
// ones with each text replaced by a marker naming its language and key, so a message sent twice or
// read in the wrong language is visible as such.

import { beforeAll, describe, expect, it, mock } from 'bun:test';
import path from 'node:path';
import type { LiveLocale } from '@continuum/contracts';
import { type AbstractIntlMessages, useLocale, useMessages } from 'next-intl';
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LiveCanvasLanguage } from '@/components/live/shell/LiveLocaleProvider';
import { loadMessages } from './catalogs';
import { type UiLocale, uiLocales } from './config';
import manifest from './message-scopes.generated.json';

/** Reading every catalog and compiling the module graph is slow on a loaded machine. */
const COLD_IMPORT_TIMEOUT_MS = 60_000;
const DASHBOARD = 'app/[locale]/(post-auth)/dashboard/layout.tsx';

type Scope = keyof typeof manifest.scopes;
type Elements = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const scopes = Object.keys(manifest.scopes) as Scope[];

const marked = {} as Record<UiLocale, AbstractIntlMessages>;
let pageLocale: UiLocale = 'en';
let live: { reader: LiveLocale; canvas: LiveLocale } = { reader: 'en', canvas: 'en' };

mock.module('next-intl/server', () => ({
  getLocale: async () => pageLocale,
  getMessages: async (options?: { locale?: UiLocale }) => marked[options?.locale ?? pageLocale],
}));
mock.module('@/lib/live/readerLocale.server', () => ({
  readLiveReaderLocale: async () => live.reader,
  readLiveCanvasLocale: async () => live.canvas,
}));

let FeatureMessages: typeof import('./FeatureMessages').FeatureMessages;
let LiveMessages: typeof import('../app/[locale]/(post-auth)/dashboard/LiveMessages').LiveMessages;

const marker = (locale: string, key: string) => `«${locale}:${key}»`;

function mark(messages: AbstractIntlMessages, locale: UiLocale, prefix = ''): AbstractIntlMessages {
  return Object.fromEntries(
    Object.entries(messages).map(([key, value]) => {
      const name = `${prefix}${key}`;
      return [
        key,
        typeof value === 'string' ? marker(locale, name) : mark(value, locale, `${name}.`),
      ];
    }),
  );
}

beforeAll(async () => {
  for (const locale of uiLocales) marked[locale] = mark(await loadMessages(locale), locale);
  ({ FeatureMessages } = await import('./FeatureMessages'));
  ({ LiveMessages } = await import('../app/[locale]/(post-auth)/dashboard/LiveMessages'));
}, COLD_IMPORT_TIMEOUT_MS);

/** The layouts mounted around a scope, outermost first: read from the folders, not the manifest. */
function layoutsAround(scope: Scope): Scope[] {
  return scopes
    .filter(
      (other) =>
        other !== scope &&
        path.basename(other) === 'layout.tsx' &&
        scope.startsWith(`${path.dirname(other)}/`),
    )
    .sort((a, b) => a.length - b.length);
}

function nested(chain: Scope[], leaf: ReactNode): ReactNode {
  let tree = leaf;
  for (const scope of chain.toReversed())
    tree = <FeatureMessages scope={scope}>{tree}</FeatureMessages>;
  return tree;
}

/** Runs the server components, leaving the tree of client components a browser receives. */
async function onServer(node: ReactNode): Promise<ReactNode> {
  if (!isValidElement(node)) return node;
  const element = node as Elements;
  if (element.type === FeatureMessages || element.type === LiveMessages)
    return onServer(await (element.type as (props: unknown) => Promise<ReactNode>)(element.props));
  return cloneElement(element, {}, await onServer(element.props.children));
}

/** Every message in the props sent to the browser. As in React's payload, an object is sent once. */
function sentMessages(node: ReactNode, seen = new Set<unknown>()): string[] {
  if (typeof node === 'string') return node.startsWith('«') ? [node] : [];
  if (!node || typeof node !== 'object' || seen.has(node)) return [];
  seen.add(node);
  const values = isValidElement(node) ? (node as Elements).props : node;
  return Object.values(values).flatMap((value) => sentMessages(value as ReactNode, seen));
}

function repeated(messages: string[]): string[] {
  const once = new Set<string>();
  return messages.filter((message) => once.size === once.add(message).size);
}

type Reading = { locale: string; messages: AbstractIntlMessages };

/** The scope's messages a client component cannot read in its own language. */
function lost(scope: Scope, reading: Reading | undefined, locale: UiLocale): string[] {
  expect(reading?.locale).toBe(locale);
  return Object.entries(manifest.scopes[scope]).flatMap(([namespace, keys]) =>
    keys.flatMap((key) => {
      const name = `${namespace}.${key}`;
      const text = name
        .split('.')
        .reduce<unknown>(
          (value, part) => (value as Record<string, unknown> | undefined)?.[part],
          reading?.messages,
        );
      return text === marker(locale, name) ? [] : [name];
    }),
  );
}

function Reader({ onRead }: { onRead: (reading: Reading) => void }) {
  onRead({ locale: useLocale(), messages: useMessages() });
  return null;
}

describe('messages sent by nested layouts', () => {
  for (const locale of uiLocales)
    it(
      `sends every ${locale} message once, and loses none on any route`,
      async () => {
        pageLocale = locale;
        for (const scope of scopes) {
          let reading: Reading | undefined;
          const tree = await onServer(
            nested(
              [...layoutsAround(scope), scope],
              <Reader
                onRead={(value) => {
                  reading = value;
                }}
              />,
            ),
          );
          renderToStaticMarkup(tree);
          expect({ scope, repeated: repeated(sentMessages(tree)) }).toEqual({
            scope,
            repeated: [],
          });
          expect({ scope, lost: lost(scope, reading, locale) }).toEqual({ scope, lost: [] });
        }
      },
      COLD_IMPORT_TIMEOUT_MS,
    );
});

describe('/dashboard', () => {
  const languages = uiLocales.flatMap((page) =>
    (['en', 'es'] as const).flatMap((reader) =>
      (['en', 'es'] as const).map((canvas) => ({ page, reader, canvas })),
    ),
  );
  for (const { page, reader, canvas } of languages)
    it(
      `sends every message once: page ${page}, Live ${reader}, canvas ${canvas}`,
      async () => {
        pageLocale = page;
        live = { reader, canvas };
        const read: { chrome?: Reading; canvas?: Reading } = {};
        const tree = await onServer(
          nested(
            [...layoutsAround(DASHBOARD), DASHBOARD],
            <LiveMessages>
              <div>
                <Reader
                  onRead={(value) => {
                    read.chrome = value;
                  }}
                />
              </div>
            </LiveMessages>,
          ),
        );
        expect(repeated(sentMessages(tree))).toEqual([]);

        const withCanvas = await onServer(
          nested(
            [...layoutsAround(DASHBOARD), DASHBOARD],
            <LiveMessages>
              <LiveCanvasLanguage>
                <Reader
                  onRead={(value) => {
                    read.canvas = value;
                  }}
                />
              </LiveCanvasLanguage>
            </LiveMessages>,
          ),
        );
        renderToStaticMarkup(tree);
        renderToStaticMarkup(withCanvas);
        expect(lost(DASHBOARD, read.chrome, reader)).toEqual([]);
        expect(lost(DASHBOARD, read.canvas, canvas)).toEqual([]);
      },
      COLD_IMPORT_TIMEOUT_MS,
    );
});
