import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

let scope: { brandId: string; adAccountId: string | null } | null = { brandId: 'brand-1', adAccountId: 'act-1' };
let signCalls = 0;
mock.module('@/lib/jaina/brandScope', () => ({
  useJainaBrandScope: () => scope,
}));
mock.module('@/lib/organic/hyperframeSign', () => ({
  signHyperframeAsset: async ({ brandId, bucket, path }: { brandId: string; bucket: string; path: string }) =>
    { signCalls += 1; return `https://signed.example/${brandId}/${bucket}/${path}`; },
}));

const { JainaOptimizerHyperframes } = await import('./JainaOptimizerHyperframes');

afterEach(() => { cleanup(); scope = { brandId: 'brand-1', adAccountId: 'act-1' }; signCalls = 0; });

const frameSet = {
  read_id: 'read-2026-10-11',
  read_day: '2026-10-11',
  frames: [
    {
      candidate_id: 'dead_tail:account',
      detector: 'dead_tail',
      composition: 'figure-top',
      bucket: 'hyperframes-compositions',
      path: 'brand-1/optimizer/hf-card.html',
      width: 1080,
      height: 1080,
      duration_seconds: 6,
    },
  ],
};

describe('optimizer HyperFrame artifact links', () => {
  it('preserves metadata without signing outside a brand context', async () => {
    scope = null;
    render(<JainaOptimizerHyperframes sets={[frameSet]} />);
    expect(screen.queryByRole('link', { name: 'Open HyperFrame' })).toBeNull();
    await waitFor(() => expect(screen.getByText('Artifact unavailable')).toBeTruthy());
    expect(signCalls).toBe(0);
  });
  it('signs the durable pointer and displays the original frame identity and format', async () => {
    render(<JainaOptimizerHyperframes sets={[frameSet]} />);

    const link = await screen.findByRole('link', { name: 'Open HyperFrame' });
    expect(link.getAttribute('href')).toBe(
      'https://signed.example/brand-1/hyperframes-compositions/brand-1/optimizer/hf-card.html',
    );
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    await waitFor(() => {
      expect(screen.getByText(/dead_tail:account · 1080 × 1080 · 6s · read 2026-10-11/)).toBeTruthy();
    });
  });
});
