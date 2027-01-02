import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import en from '../../../../messages/organic/en.json';
import es from '../../../../messages/organic/es.json';
import { DuplicateDayPicker } from '../primitives/DuplicateDayPicker';
import type { ConceptStatus } from './conceptStatus';
import { FailureNotice } from './DraftCardActions';

afterEach(cleanup);

const failed: ConceptStatus = {
  kind: 'failed',
  label: 'Failed',
  tone: 'failed',
  diagnostic: null,
  advancing: false,
};

function inLocale(locale: 'en' | 'es', node: React.ReactNode) {
  return render(
    <NextIntlClientProvider
      locale={locale}
      timeZone="UTC"
      messages={{ organic: locale === 'es' ? es : en }}
    >
      {node}
    </NextIntlClientProvider>,
  );
}

describe('chat failure notice in Spanish', () => {
  it('says a known failure code in Spanish, never the English sentence', () => {
    inLocale(
      'es',
      <FailureNotice
        status={failed}
        error={{ code: 'placement_timeout', message: 'placement_timeout: raw' }}
      />,
    );
    expect(screen.getByText('Escribir esta publicación tardó demasiado y se detuvo.')).toBeTruthy();
    expect(screen.queryByText('Writing this post took too long and was stopped.')).toBeNull();
  });

  it('an unknown code reads as the Spanish generic sentence; the English message stays in the hover', () => {
    const { container } = inLocale(
      'es',
      <FailureNotice status={failed} error={{ code: 'weird', message: 'Quota hit' }} />,
    );
    expect(screen.getByText('Algo salió mal al crear esta publicación.')).toBeTruthy();
    expect(screen.queryByText('Quota hit')).toBeNull();
    expect(container.querySelector('[data-slot="failure-notice"]')?.getAttribute('title')).toBe(
      'weird: Quota hit',
    );
  });

  it('an English reader still sees the message the Backend sent', () => {
    inLocale('en', <FailureNotice status={failed} error={{ code: 'weird', message: 'Quota hit' }} />);
    expect(screen.getByText('Quota hit')).toBeTruthy();
  });
});

describe('duplicate-to-day picker in Spanish', () => {
  it('names the weekdays in Spanish, not Mon…Sun', () => {
    inLocale('es', <DuplicateDayPicker onSelect={() => {}} onCancel={() => {}} />);
    expect(screen.getAllByText(/^(lun|mar|mié|jue|vie|sáb|dom)\.?$/)).toHaveLength(7);
    for (const english of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
      expect(screen.queryByText(english)).toBeNull();
    }
  });
});
