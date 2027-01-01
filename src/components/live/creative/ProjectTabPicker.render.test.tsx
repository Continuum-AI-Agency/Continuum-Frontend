// "¿En qué pestaña lo armo?": the brand's project tabs plus "Proyecto nuevo", a new one made by
// name through POST /api/live/projects and announced to the chat; the brand's 10-room cap reads
// as its own sentence. Stand-in: the HTTP client.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api/errors';
import { CREATIVE_BRAND_ID, creativeProject } from './__fixtures__/proposals';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const sent: { path: string; method: string; body: unknown }[] = [];
let createFails: { status: number; body: unknown } | null = null;

mock.module('@/lib/api/http', () => {
  const request = async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: unknown;
  }) => {
    sent.push({ path, method, body });
    if (method === 'GET') return { projects: [creativeProject] };
    if (createFails)
      throw new ApiError('refused', createFails.status, undefined, createFails.body as never);
    const made = {
      ...creativeProject,
      canvasId: '00000000-0000-4000-8000-00000000c0c9',
      name: 'Rebajas',
    };
    // The answer is read with contracts' schema, as the Backend's is: a whole saved canvas.
    const canvas = {
      id: made.canvasId,
      brandId: CREATIVE_BRAND_ID,
      name: made.name,
      kind: 'saved',
      locked: false,
      moduleIds: [],
      turn: 0,
      createdBy: null,
      createdAt: '2026-12-31T12:00:00.000Z',
      updatedAt: '2026-12-31T12:00:00.000Z',
    };
    return { project: made, canvas };
  };
  return { request, http: { request } };
});

let ProjectTabPicker: typeof import('./ProjectTabPicker').ProjectTabPicker;
let LIVE_PROJECT_SELECTED_EVENT: string;
beforeAll(async () => {
  ({ ProjectTabPicker } = await import('./ProjectTabPicker'));
  ({ LIVE_PROJECT_SELECTED_EVENT } = await import('./events'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  createFails = null;
});

function Picker({ suggestedName }: { suggestedName: string | null }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ProjectTabPicker brandId={CREATIVE_BRAND_ID} suggestedName={suggestedName} />
    </QueryClientProvider>
  );
}

describe('ProjectTabPicker', () => {
  it('offers the suggested new project and the brand’s project tabs', async () => {
    render(<Picker suggestedName="Rebajas" />);
    expect(screen.getByText('Va. ¿En qué pestaña lo armo?')).toBeTruthy();
    expect(screen.getByTestId('project-tab-picker-new').textContent).toContain(
      'Proyecto nuevo: “Rebajas”',
    );
    await waitFor(() => screen.getByTestId('project-tab-picker-project'));
    expect(screen.getByTestId('project-tab-picker-project').textContent).toBe('Promo enero');
  });

  it('makes the new project by name and announces it to the chat', async () => {
    const heard: { created: boolean; project: { name: string } }[] = [];
    const listener = (event: Event) => heard.push((event as CustomEvent).detail);
    window.addEventListener(LIVE_PROJECT_SELECTED_EVENT, listener);
    render(<Picker suggestedName="Rebajas" />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('project-tab-picker-new'));
    });
    await waitFor(() => expect(heard).toHaveLength(1));
    window.removeEventListener(LIVE_PROJECT_SELECTED_EVENT, listener);
    expect(heard[0]).toMatchObject({ created: true, project: { name: 'Rebajas' } });
    expect(sent.find((s) => s.method === 'POST')?.body).toEqual({
      brandId: CREATIVE_BRAND_ID,
      name: 'Rebajas',
    });
  });

  it('picking an existing tab announces it without making anything', async () => {
    const heard: { created: boolean }[] = [];
    const listener = (event: Event) => heard.push((event as CustomEvent).detail);
    window.addEventListener(LIVE_PROJECT_SELECTED_EVENT, listener);
    render(<Picker suggestedName={null} />);
    await waitFor(() => screen.getByTestId('project-tab-picker-project'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('project-tab-picker-project'));
    });
    window.removeEventListener(LIVE_PROJECT_SELECTED_EVENT, listener);
    expect(heard).toEqual([{ project: creativeProject, created: false }]);
    expect(sent.some((s) => s.method === 'POST')).toBe(false);
  });

  it('the 10-room cap reads as its own sentence', async () => {
    createFails = { status: 409, body: { error: 'canvas_room_limit', message: 'cap' } };
    render(<Picker suggestedName="Rebajas" />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('project-tab-picker-new'));
    });
    await waitFor(() => screen.getByRole('alert'));
    expect(screen.getByRole('alert').textContent).toContain('ya tiene 10 espacios de Canvas');
  });
});
