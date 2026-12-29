import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// The settings page keeps one card mounted while the brand changes under it. What one brand
// uploaded must never be offered, or applied, to the next.

const answers = new Map<string, (documentId: string) => void>();
const applied: Array<[string, string]> = [];

mock.module('@/lib/supabase/realtime', () => ({ subscribeToRowBroadcasts: () => () => {} }));
mock.module('@/lib/brands/designSystem.client', () => ({
  fetchDesignSystem: (brandId: string) =>
    new Promise((resolve) => {
      answers.set(brandId, (documentId) =>
        resolve({
          present: false,
          status: null,
          version: null,
          updated_at: null,
          design_system: null,
          design_system_id: null,
          unapplied_documents: [
            {
              id: documentId,
              name: documentId,
              reason: 'not_imported',
              detail: null,
              can_apply: true,
            },
          ],
        }),
      );
    }),
  uploadDesignSystem: async () => ({ designSystemId: 'ds' }),
  applyDesignDocument: async (brandId: string, documentId: string) => {
    applied.push([brandId, documentId]);
    return { designSystemId: 'ds' };
  },
}));

const { DesignSystemCard } = await import('./DesignSystemCard');
const answer = (brandId: string, documentId: string) =>
  act(async () => answers.get(brandId)?.(documentId));

describe('a design-system card whose brand changes', () => {
  beforeEach(() => {
    answers.clear();
    applied.length = 0;
  });
  afterEach(cleanup);

  it('hides the last brand’s documents until the new brand answers, then applies its own', async () => {
    const { rerender } = render(<DesignSystemCard brandId="brand-a" />);
    await answer('brand-a', 'doc-a');
    expect(screen.getByText('doc-a')).toBeTruthy();

    rerender(<DesignSystemCard brandId="brand-b" />);
    expect(screen.queryByText('doc-a')).toBeNull();
    expect(screen.queryByText('Apply rules')).toBeNull();

    await answer('brand-b', 'doc-b');
    await act(async () => void fireEvent.click(screen.getByText('Apply rules')));
    expect(applied).toEqual([['brand-b', 'doc-b']]);
  });

  it('ignores an answer for the last brand that lands late', async () => {
    const { rerender } = render(<DesignSystemCard brandId="brand-a" />);
    rerender(<DesignSystemCard brandId="brand-b" />);
    await answer('brand-b', 'doc-b');
    await answer('brand-a', 'doc-a');
    expect(screen.getByText('doc-b')).toBeTruthy();
    expect(screen.queryByText('doc-a')).toBeNull();
  });
});
