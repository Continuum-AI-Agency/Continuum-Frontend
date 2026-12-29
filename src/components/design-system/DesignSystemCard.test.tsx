import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// A brand could file its rules document under "design system", see it accepted, and never be
// told that no generator reads it. The card is where that has to be said.

const waiting = { reason: 'not_imported' as const, detail: null, can_apply: true };
let documents: Array<Record<string, unknown>> | null = [];
const applied: string[] = [];

mock.module('@/lib/supabase/realtime', () => ({ subscribeToRowBroadcasts: () => () => {} }));
mock.module('@/lib/brands/designSystem.client', () => ({
  fetchDesignSystem: async () => ({
    present: false,
    status: null,
    version: null,
    updated_at: null,
    design_system: null,
    design_system_id: null,
    unapplied_documents: documents,
  }),
  uploadDesignSystem: async () => ({ designSystemId: 'ds' }),
  applyDesignDocument: async (_brandId: string, documentId: string) => {
    applied.push(documentId);
    documents = [];
    return { designSystemId: 'ds' };
  },
}));

const { DesignSystemCard } = await import('./DesignSystemCard');
const mount = () => act(async () => void render(<DesignSystemCard brandId="brand" />));

describe('DesignSystemCard documents that were never applied', () => {
  beforeEach(() => {
    applied.length = 0;
  });
  afterEach(cleanup);

  it('names the document and applies it on request', async () => {
    documents = [{ id: 'doc-1', name: 'rules.pdf', ...waiting }];
    await mount();
    expect(screen.getByText('rules.pdf')).toBeTruthy();
    expect(screen.getByText('Uploaded as brand rules, but not in use')).toBeTruthy();

    await act(async () => void fireEvent.click(screen.getByText('Apply rules')));
    expect(applied).toEqual(['doc-1']);
    expect(screen.queryByText('rules.pdf')).toBeNull();
  });

  it('shows why an import failed, and asks for the file when it cannot be applied', async () => {
    documents = [
      {
        id: 'doc-2',
        name: 'scan.pdf',
        reason: 'import_failed',
        detail: 'No readable text was found.',
        can_apply: false,
      },
    ];
    await mount();
    expect(screen.getByText('No readable text was found.')).toBeTruthy();
    expect(screen.getByText('Upload this file again here to use its rules.')).toBeTruthy();
    expect(screen.queryByText('Apply rules')).toBeNull();
  });

  it('says nothing when every document is applied or the Backend could not tell', async () => {
    documents = null;
    await mount();
    expect(screen.queryByText('Uploaded as brand rules, but not in use')).toBeNull();
  });
});
