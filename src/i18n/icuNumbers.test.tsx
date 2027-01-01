// A Spanish screen writes the numbers inside its messages the Mexican way ("12,000 publicaciones"),
// not Spain's ("12.000 publicaciones", "1200 publicaciones"). The app formats every message with
// the precompiled formatter in ./formatMessage (next.config.ts aliases use-intl's
// `use-intl/format-message` import to it); tests compile messages at run time through the same
// wrapper (bun-test-setup.ts). Both paths are covered here, plus the alias itself.

import { afterEach, describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { cleanup, render } from '@testing-library/react';
import compile from 'icu-minify/compile';
import { NextIntlClientProvider, useTranslations } from 'next-intl';
import { _createCache, _createIntlFormatters, createTranslator } from 'use-intl';
import formatPrecompiledUnmarked from 'use-intl/format-message/format-only';
import commonEs from '../../messages/common/es.json';
import nextConfig from '../../next.config';
import formatPrecompiled from './formatMessage';

afterEach(cleanup);

const POSTS = '{count, plural, one {# publicación} other {# publicaciones}}';
const CLICKS = '{count, number} clics';

const translate = (locale: string, message: string, count: number) =>
  createTranslator({ locale, messages: { message } })('message', { count });

const precompiled = (
  format: typeof formatPrecompiledUnmarked,
  locale: string,
  message: string,
  count: number,
) =>
  format(
    'message',
    compile(message),
    { count },
    {
      cache: _createCache(),
      formatters: _createIntlFormatters(_createCache()),
      locale,
      timeZone: 'UTC',
    },
  );

describe('numbers inside Spanish messages', () => {
  it('writes a plural count with Mexican marks: «12,000 publicaciones», «1,200 publicaciones»', () => {
    expect(translate('es', POSTS, 12_000)).toBe('12,000 publicaciones');
    expect(translate('es', POSTS, 1_200)).toBe('1,200 publicaciones');
    expect(translate('es', POSTS, 1_234_567)).toBe('1,234,567 publicaciones');
  });

  it('keeps Spanish plural rules: one is singular, zero and many are plural', () => {
    expect(translate('es', POSTS, 1)).toBe('1 publicación');
    expect(translate('es', POSTS, 0)).toBe('0 publicaciones');
    expect(translate('es', POSTS, 2)).toBe('2 publicaciones');
  });

  it('writes a number argument with Mexican marks, decimals and percents included', () => {
    expect(translate('es', CLICKS, 12_000)).toBe('12,000 clics');
    expect(translate('es', '{count, number} %', 12.5)).toBe('12.5 %');
    expect(translate('es', '{count, number, percent}', 0.097)).toBe('10%');
  });

  it('leaves English and Portuguese to their own marks', () => {
    expect(translate('en', POSTS, 12_000)).toBe('12,000 publicaciones');
    expect(translate('pt-BR', POSTS, 12_000)).toBe('12.000 publicaciones');
    expect(translate('pt-BR', CLICKS, 1_200.5)).toBe('1.200,5 clics');
  });

  it('keeps times in Spanish: only numbers change marks', () => {
    const at = new Date('2026-12-31T15:05:00Z');
    const spain = new Intl.DateTimeFormat('es', {
      hour: 'numeric',
      minute: 'numeric',
      timeZone: 'UTC',
    }).format(at);
    const t = createTranslator({
      locale: 'es',
      timeZone: 'UTC',
      messages: { message: '{at, time, short}' },
    });
    expect(t('message', { at })).toBe(spain);
    expect(spain).toBe('15:05');
  });

  it('writes the precompiled messages the app ships with Mexican marks', () => {
    expect(precompiled(formatPrecompiled, 'es', POSTS, 12_000)).toBe('12,000 publicaciones');
    expect(precompiled(formatPrecompiled, 'es', CLICKS, 1_200)).toBe('1,200 clics');
    expect(precompiled(formatPrecompiled, 'es', POSTS, 1)).toBe('1 publicación');
    expect(precompiled(formatPrecompiled, 'pt-BR', POSTS, 12_000)).toBe('12.000 publicaciones');
    // What next-intl's formatter writes on its own, which the wrapper corrects.
    expect(precompiled(formatPrecompiledUnmarked, 'es', POSTS, 12_000)).toBe(
      '12.000 publicaciones',
    );
  });

  it('keeps the precompiled formatter’s refusal of t.raw', () => {
    expect(formatPrecompiled.raw).toBe(false);
  });

  it('is the formatter the app bundles for every message', () => {
    const alias = nextConfig.turbopack?.resolveAlias?.['use-intl/format-message'];
    expect(alias).toBe('./src/i18n/formatMessage.ts');
    expect(existsSync(new URL('./formatMessage.ts', import.meta.url))).toBe(true);
  });

  it('renders a real catalog message in a Spanish tree', () => {
    function Unread() {
      const t = useTranslations('common');
      return <p>{t('notificationsUnread', { count: 12_000 })}</p>;
    }
    const { container } = render(
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ common: commonEs }}>
        <Unread />
      </NextIntlClientProvider>,
    );
    expect(container.textContent).toBe('12,000 notificaciones sin leer');
  });
});
