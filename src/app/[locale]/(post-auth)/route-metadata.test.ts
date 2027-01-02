import { describe, expect, it, mock } from 'bun:test';
import { createTranslator } from 'next-intl';
import { englishMessages } from '@/i18n/__tests__/render';
import organicEs from '../../../../messages/organic/es.json';

// Admin, Organic, Scale and Settings translate their titles on the server; outside an RSC request
// the real next-intl/server throws, so they are given the English catalogs (or Spanish, where a
// test sets `readerLocale`). `mock.module` is not hoisted, so the layouts are imported after it.
let readerLocale: 'en' | 'es' = 'en';
const intlServer = await import('next-intl/server');
mock.module('next-intl/server', () => ({
  ...intlServer,
  getTranslations: async (namespace?: string) =>
    readerLocale === 'es'
      ? createTranslator({ locale: 'es', messages: { organic: organicEs }, namespace })
      : createTranslator({ locale: 'en', messages: englishMessages, namespace }),
}));

const { generateMetadata: adminMetadata } = await import('./admin/layout');
const { metadata: aiStudioMetadata } = await import('./ai-studio/layout');
const { generateMetadata: organicMetadata } = await import('./organic/layout');
const { generateMetadata: scaleMetadata } = await import('./scale/layout');
const { generateMetadata: settingsMetadata } = await import('./settings/layout');

describe('post-auth route metadata', () => {
  it('gives AI Studio its own document title', () => {
    expect(aiStudioMetadata.title).toBe('AI Studio | Continuum AI');
  });

  it('gives Organic its own document title', async () => {
    expect((await organicMetadata()).title).toBe('Organic | Continuum AI');
  });

  it('says the Organic title in the reader language', async () => {
    readerLocale = 'es';
    try {
      expect((await organicMetadata()).title).toBe('Orgánico | Continuum AI');
    } finally {
      readerLocale = 'en';
    }
  });

  it('gives Paid (the /scale route) its own document title', async () => {
    expect((await scaleMetadata()).title).toBe('Paid | Continuum AI');
  });

  it('gives Settings its own document title', async () => {
    expect((await settingsMetadata()).title).toBe('Settings | Continuum AI');
  });

  it('gives Admin its own document title', async () => {
    expect((await adminMetadata()).title).toBe('Admin | Continuum AI');
  });

  it('keeps every post-auth shell title distinct', async () => {
    const titles = [
      aiStudioMetadata.title,
      (await organicMetadata()).title,
      (await scaleMetadata()).title,
      (await settingsMetadata()).title,
      (await adminMetadata()).title,
    ];

    expect(new Set(titles).size).toBe(titles.length);
  });
});
