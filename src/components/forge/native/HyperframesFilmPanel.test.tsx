import { afterEach, expect, mock, test } from 'bun:test';
import { type HyperframesFilmJob, type HyperframesFilmJobRequest } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const actorId = crypto.randomUUID(), brandId = crypto.randomUUID(), assetId = crypto.randomUUID();
const source = { family: 'hyperframes' as const, assetId, versionId: crypto.randomUUID(), uploadSha256: 'a'.repeat(64), entrySha256: 'b'.repeat(64), entrypoint: 'nested/index.html' };
const target = (nodeId: string) => ({ nodeId, width: 64, height: 64, fps: 30 as const, durationSeconds: 1, frameCount: 30 });
const capabilities = { source, targets: [target('n0'), target('n4')], textFields: [{ fieldId: 'n2:text', value: 'Original copy' }], refusals: [] };
const requests: HyperframesFilmJobRequest[] = [];
let fail = true;
let jobs: HyperframesFilmJob[] = [];
mock.module('@/hooks/useSession', () => ({ useSession: () => ({ user: { id: actorId } }) }));
mock.module('@/lib/library/hyperframesFilm', () => ({
  fetchHyperframesFilmCapabilities: async () => capabilities,
  fetchHyperframesFilmJobHistory: async () => ({ jobs }),
  submitHyperframesFilmJob: async (_brand: string, _asset: string, body: HyperframesFilmJobRequest) => {
    requests.push(body);
    if (fail) throw new Error('response interrupted');
    jobs = [{ jobId: body.submissionId, submissionId: body.submissionId, source, targets: body.targets, wholeProject: true, state: 'ready', createdAt: new Date().toISOString(), error: null, outputs: [] }];
    return { job: jobs[0]! };
  },
  cancelHyperframesFilmJob: async () => { jobs = jobs.map((job) => ({ ...job, state: 'cancelled' })); return { job: jobs[0]! }; },
}));
const { HyperframesFilmPanel } = await import('./HyperframesFilmPanel');
afterEach(() => { cleanup(); requests.length = 0; jobs = []; fail = true; });
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><HyperframesFilmPanel brandId={brandId} assetId={assetId} name="Uploaded film" /></QueryClientProvider>);
  return { ...view, client };
}

test('panel keeps the same frozen submission after a lost response, then restores and cancels history after remount', async () => {
  const first = mount();
  await screen.findByText('Copy 1');
  fireEvent.change(screen.getByLabelText('Copy 1'), { target: { value: 'Edited copy' } });
  fireEvent.click(screen.getByRole('button', { name: 'Render selected compositions' }));
  await screen.findByText(/response interrupted/);
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Render selected compositions' }));
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(requests[1]).toEqual(requests[0]);
  expect(requests[1]!.source.entrypoint).toBe('nested/index.html');
  expect(requests[1]!.targets).toHaveLength(2);
  expect(requests[1]!.edits).toEqual([{ fieldId: 'n2:text', value: 'Edited copy' }]);
  first.unmount(); first.client.clear();
  const second = mount();
  await screen.findByRole('button', { name: 'Cancel film request' });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel film request' }));
  await screen.findByText(/Cancelled/);
  expect(second.client.getQueryCache().getAll().every((query) => query.queryKey.includes(actorId))).toBe(true);
  second.client.clear();
});
