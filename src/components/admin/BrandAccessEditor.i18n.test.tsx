import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import en from '../../../messages/admin/en.json';
import es from '../../../messages/admin/es.json';
import pt from '../../../messages/admin/pt-BR.json';
import { BrandAccessEditor } from './BrandAccessEditor';

Object.assign(globalThis, {
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
});
afterEach(cleanup);
// Credits are whole numbers grouped the locale's way; the other locale's separator is a decimal
// point there, so it is refused rather than read as a thousand.
const locales = [
  { locale: 'en', admin: en, valid: '12,575', decimal: '125.75', over: '100,001' },
  { locale: 'pt-BR', admin: pt, valid: '12.575', decimal: '125,75', over: '100.001' },
  { locale: 'es', admin: es, valid: '12.575', decimal: '125,75', over: '100.001' },
] as const;
describe('BrandAccessEditor locale credits and USD identity', () => {
  for (const { locale, admin, valid, decimal, over } of locales)
    it(`parses ${locale} grouped credits strictly and sends USD after confirming`, () => {
      const save = mock(async (_amount: number, _reason: string) => true);
      const view = render(
        <NextIntlClientProvider locale={locale} timeZone="UTC" messages={{ admin }}>
          <BrandAccessEditor
            brandId="brand-1"
            brandName="Nome escrito pelo cliente"
            access={null}
            live
            pending={false}
            onToggleProduct={() => {}}
            onSetContract={() => {}}
            onFullAccess={() => {}}
            onAddCredits={save}
            onSetClient={() => {}}
          />
        </NextIntlClientProvider>,
      );
      const amount = view.getByRole('textbox', { name: admin.credits_to_add_9c1e2f4 });
      const reason = view.getByRole('textbox', { name: admin.reason_for_the_credits_327b09b });
      const submit = view.getByRole('button', {
        name: admin.add_credits_d22feb6,
      }) as HTMLButtonElement;
      fireEvent.change(reason, { target: { value: 'Customer request — unchanged' } });
      fireEvent.change(amount, { target: { value: decimal } });
      expect(submit.disabled).toBe(true);
      expect(amount.getAttribute('aria-invalid')).toBe('true');
      fireEvent.change(amount, { target: { value: over } });
      expect(submit.disabled).toBe(true);
      fireEvent.change(amount, { target: { value: valid } });
      expect(submit.disabled).toBe(false);
      fireEvent.click(submit);
      expect(save).not.toHaveBeenCalled();
      const actions = within(view.getByRole('alertdialog')).getAllByRole('button');
      fireEvent.click(actions.at(-1) as HTMLButtonElement);
      expect(save).toHaveBeenCalledWith(125.75, 'Customer request — unchanged');
    });
});
