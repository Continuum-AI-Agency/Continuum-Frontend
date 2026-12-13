import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { englishMessages } from '@/i18n/__tests__/render';
import { CONNECTION_MESSAGES } from './connectionMessages.testing';

// The real English catalogs with the connection-health entries laid over them, and the same
// throw-on-missing-key behaviour as the shared test render.
export const connectionTestMessages = {
  ...englishMessages,
  settings: { ...englishMessages.settings, ...CONNECTION_MESSAGES.en.settings },
  common: { ...englishMessages.common, ...CONNECTION_MESSAGES.en.common },
};

function failTranslation(error: unknown): never {
  throw error;
}

export function renderWithConnectionMessages(ui: ReactElement) {
  return render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={connectionTestMessages}
      onError={failTranslation}
    >
      {ui}
    </NextIntlClientProvider>,
  );
}
