import { afterEach, describe, expect, test } from 'bun:test';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import en from '../../../../messages/common/en.json';
import es from '../../../../messages/common/es.json';
import pt from '../../../../messages/common/pt-BR.json';
import { DRIVE_FAILURE_KEYS, DRIVE_STATUS_KEYS } from './driveImportCopy';
import { DriveImportDialog } from './DriveImportDialog';
import type { DriveQueueItem } from './driveImportQueue';

afterEach(cleanup);

function withMessages(children: ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={{ common: en }}>
      {children}
    </NextIntlClientProvider>
  );
}

const items: DriveQueueItem[] = [
  { file: { id: 'a', name: 'Brand book.pdf', mimeType: 'application/pdf' }, status: 'added' },
  {
    file: { id: 'b', name: 'Huge deck', mimeType: 'application/vnd.google-apps.presentation' },
    status: 'failed',
    failure: 'export_too_large',
  },
  { file: { id: 'c', name: 'Notes', mimeType: 'text/plain' }, status: 'importing' },
];

describe('DriveImportDialog', () => {
  test('lists each file with its state and names the failure', () => {
    render(
      withMessages(
        <DriveImportDialog
          open
          phase="importing"
          items={items}
          failure={null}
          onRetry={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    expect(screen.getByText('Brand book.pdf')).toBeTruthy();
    expect(screen.getByText('Added')).toBeTruthy();
    expect(screen.getByText('Importing')).toBeTruthy();
    expect(screen.getByText(en.driveImportErrorExportTooLarge)).toBeTruthy();
    expect(screen.getAllByText('2 of 3 files done').length).toBeGreaterThan(0);
  });

  test('a session failure shows the reason and a retry', () => {
    render(
      withMessages(
        <DriveImportDialog
          open
          phase="failed"
          items={[]}
          failure="popup_blocked"
          onRetry={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    expect(screen.getByRole('alert').textContent).toContain(en.driveImportErrorPopupBlocked);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('DriveImportDialog ingest progress', () => {
  test('shows each imported file being parsed, then a preview of what was read', () => {
    const base = {
      id: 'doc-a',
      name: 'Brand book.pdf',
      source: 'google-drive' as const,
      createdAt: '2026-12-15T00:00:00.000Z',
    };
    const imported: DriveQueueItem[] = [
      { file: { id: 'a', name: 'Brand book.pdf', mimeType: 'application/pdf' }, status: 'added', documentId: 'doc-a' },
    ];
    const { rerender } = render(
      withMessages(
        <DriveImportDialog
          open
          phase="done"
          items={imported}
          failure={null}
          documents={new Map([['doc-a', { ...base, status: 'processing', progressStep: 'extracting', progressPercent: 50 }]])}
          onRetry={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    const bar = screen.getAllByRole('progressbar').find((el) => el.getAttribute('aria-valuenow') === '35');
    expect(bar).toBeTruthy();
    expect(screen.getAllByText('0 of 1 files done').length).toBeGreaterThan(0);

    rerender(
      withMessages(
        <DriveImportDialog
          open
          phase="done"
          items={imported}
          failure={null}
          documents={
            new Map([
              [
                'doc-a',
                { ...base, status: 'ready', progressStep: 'ready', pageCount: 12, textExcerpt: 'Our voice is warm.' },
              ],
            ])
          }
          onRetry={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    expect(screen.getByText('Our voice is warm.')).toBeTruthy();
    expect(screen.getAllByText('1 of 1 files done').length).toBeGreaterThan(0);
  });
});

test('every status and failure has copy in each locale', () => {
  const keys = [...Object.values(DRIVE_STATUS_KEYS), ...Object.values(DRIVE_FAILURE_KEYS)];
  for (const catalog of [en, es, pt] as Array<Record<string, string>>) {
    for (const key of keys) expect(catalog[key]?.length ?? 0).toBeGreaterThan(0);
  }
});
