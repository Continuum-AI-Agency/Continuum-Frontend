// The remake gesture, drawn from shape fixtures (invented data: the Frontend repo is public): the
// drop zone takes a dragged or pasted link, the dialog reads it (polling while it runs), shows the
// structure and the cost BEFORE anything runs, and its confirm sends the credits the person saw. The
// draft is never published; a blocked cost cannot be confirmed; both languages.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import {
  FAILED,
  READY_BLOCKED,
  READY_CLIENT,
  READY_EN,
  READY_ES,
  REFUSED,
  RUNNING,
  STARTED,
  SYNTHETIC_BRAND_ID,
  SYNTHETIC_INSPECTION_ID,
  SYNTHETIC_URL,
} from './__fixtures__/remake';
import type * as RemakeModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method?: string; body?: Record<string, unknown> };
const sent: Sent[] = [];
let inspectionAnswers: unknown[] = [READY_ES];
let confirmAnswer: unknown = STARTED;

mock.module('@/lib/api/http', () => ({
  request: async ({ path, method, body }: Sent) => {
    sent.push({ path, method, body });
    if (path.startsWith('/api/live/remake/inspect') && method === 'POST') return RUNNING;
    if (path.startsWith('/api/live/remake/inspection')) {
      return inspectionAnswers.length > 1 ? inspectionAnswers.shift() : inspectionAnswers[0];
    }
    if (path.startsWith('/api/live/remake/confirm')) return confirmAnswer;
    throw new Error(`unexpected request ${path}`);
  },
}));

let Remake: typeof RemakeModule;
beforeAll(async () => {
  Remake = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  inspectionAnswers = [READY_ES];
  confirmAnswer = STARTED;
});

function Providers({ children, locale = 'es' }: { children: ReactNode; locale?: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={{ common: locale === 'es' ? commonEs : commonEn }}
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const transfer = (data: Record<string, string>) => ({
  getData: (type: string) => data[type] ?? '',
});

describe('linkFromDrop', () => {
  it('takes the dragged link, or the first link in dropped text', () => {
    expect(
      Remake.linkFromDrop(transfer({ 'text/uri-list': `# comment\n${SYNTHETIC_URL}\n` })),
    ).toBe(SYNTHETIC_URL);
    expect(Remake.linkFromDrop(transfer({ 'text/plain': `mirá esto ${SYNTHETIC_URL} !` }))).toBe(
      SYNTHETIC_URL,
    );
    expect(Remake.linkFromDrop(transfer({ 'text/plain': 'no link here' }))).toBeNull();
  });
});

describe('RemakeDropZone', () => {
  it('opens the cost dialog on a dropped link and asks the Backend to read exactly that link', async () => {
    render(
      <Providers>
        <Remake.RemakeDropZone brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    fireEvent.drop(screen.getByTestId('remake-dropzone'), {
      dataTransfer: transfer({ 'text/uri-list': SYNTHETIC_URL }),
    });
    await screen.findByTestId('remake-ready');
    const inspect = sent.find((call) => call.path === '/api/live/remake/inspect');
    expect(inspect?.method).toBe('POST');
    expect(inspect?.body).toEqual({
      brandId: SYNTHETIC_BRAND_ID,
      locale: 'es',
      url: SYNTHETIC_URL,
    });
  });

  it('says so when what was dropped is not a link, and reads nothing', () => {
    render(
      <Providers>
        <Remake.RemakeDropZone brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    fireEvent.drop(screen.getByTestId('remake-dropzone'), {
      dataTransfer: transfer({ 'text/plain': 'just words' }),
    });
    expect(screen.getByTestId('remake-dropzone-error').textContent).toContain('no es un enlace');
    expect(sent).toHaveLength(0);
  });

  it('takes a pasted link through the form (the keyboard path)', async () => {
    render(
      <Providers>
        <Remake.RemakeDropZone brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    fireEvent.change(screen.getByLabelText('Enlace del post o reel'), {
      target: { value: SYNTHETIC_URL },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Rehacer' }));
    await screen.findByTestId('remake-ready');
    expect(sent[0]?.body?.url).toBe(SYNTHETIC_URL);
  });

  it('reads a Library item by its asset id', async () => {
    render(
      <Providers>
        <Remake.RemakeDropZone
          brandId={SYNTHETIC_BRAND_ID}
          libraryAssetId="00000000-0000-4000-8000-0000000000b1"
        />
      </Providers>,
    );
    await screen.findByTestId('remake-ready');
    expect(sent[0]?.body?.libraryAssetId).toBe('00000000-0000-4000-8000-0000000000b1');
    expect(sent[0]?.body?.url).toBeUndefined();
  });
});

describe('RemakeDialog', () => {
  it('polls while the read runs, then shows the structure and the cost before anything runs', async () => {
    inspectionAnswers = [RUNNING, READY_ES];
    render(
      <Providers>
        <Remake.RemakeDialog
          brandId={SYNTHETIC_BRAND_ID}
          onOpenChange={() => undefined}
          open
          source={{ url: SYNTHETIC_URL }}
        />
      </Providers>,
    );
    expect(await screen.findByTestId('remake-reading')).toBeTruthy();
    await screen.findByTestId('remake-ready', undefined, { timeout: 5_000 });
    expect(screen.getByTestId('remake-module-remake-beats').textContent).toContain(
      'Frena el scroll con una pregunta.',
    );
    expect(screen.getByTestId('remake-module-remake-facts').textContent).toContain(
      'Pregunta directa al problema',
    );
    expect(screen.getByTestId('remake-cost-credits').textContent).toBe('230 créditos');
    expect(screen.getByTestId('remake-balance').textContent).toBe('Tu saldo: 5000 créditos');
    expect(screen.getByTestId('remake-draft-note').textContent).toContain(
      'Nunca se publica sin pasar por la bandeja',
    );
    // Nothing has been confirmed: the only writes so far are the read.
    expect(sent.some((call) => call.path.startsWith('/api/live/remake/confirm'))).toBe(false);
  });

  it('confirms with the credits it showed, and says the piece is a draft in motion', async () => {
    render(
      <Providers>
        <Remake.RemakeDialog
          brandId={SYNTHETIC_BRAND_ID}
          onOpenChange={() => undefined}
          open
          source={{ url: SYNTHETIC_URL }}
        />
      </Providers>,
    );
    const button = await screen.findByTestId('remake-confirm');
    expect(button.textContent).toBe('Crear borrador por 230 créditos');
    fireEvent.click(button);
    await screen.findByTestId('remake-started');
    const confirm = sent.find((call) => call.path === '/api/live/remake/confirm');
    expect(confirm?.method).toBe('POST');
    expect(confirm?.body).toEqual({
      brandId: SYNTHETIC_BRAND_ID,
      inspectionId: SYNTHETIC_INSPECTION_ID,
      acknowledgedCredits: 230,
      locale: 'es',
    });
    expect(screen.getByTestId('remake-started').textContent).toContain('No se publica');
  });

  it('cannot confirm when the Backend says the cost is not affordable, and says why', async () => {
    inspectionAnswers = [READY_BLOCKED];
    render(
      <Providers>
        <Remake.RemakeDialog
          brandId={SYNTHETIC_BRAND_ID}
          onOpenChange={() => undefined}
          open
          source={{ url: SYNTHETIC_URL }}
        />
      </Providers>,
    );
    const button = (await screen.findByTestId('remake-confirm')) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByTestId('remake-blocked').textContent).toContain('supera tu saldo');
  });

  it('shows a refusal the Backend makes at the confirm', async () => {
    confirmAnswer = REFUSED;
    render(
      <Providers>
        <Remake.RemakeDialog
          brandId={SYNTHETIC_BRAND_ID}
          onOpenChange={() => undefined}
          open
          source={{ url: SYNTHETIC_URL }}
        />
      </Providers>,
    );
    fireEvent.click(await screen.findByTestId('remake-confirm'));
    expect((await screen.findByTestId('remake-refused')).textContent).toContain('supera tu saldo');
  });

  it('shows why a reference could not be read', async () => {
    inspectionAnswers = [FAILED];
    render(
      <Providers>
        <Remake.RemakeDialog
          brandId={SYNTHETIC_BRAND_ID}
          onOpenChange={() => undefined}
          open
          source={{ url: SYNTHETIC_URL }}
        />
      </Providers>,
    );
    const failed = await screen.findByTestId('remake-failed');
    expect(failed.textContent).toContain('must be public');
  });

  it('the client view shows the structure with no cost, balance or billing word', async () => {
    inspectionAnswers = [READY_CLIENT];
    render(
      <Providers>
        <Remake.RemakeDialog
          brandId={SYNTHETIC_BRAND_ID}
          forClient
          onOpenChange={() => undefined}
          open
          source={{ url: SYNTHETIC_URL }}
        />
      </Providers>,
    );
    const ready = await screen.findByTestId('remake-ready', undefined, { timeout: 5_000 });
    expect(screen.getByTestId('remake-module-remake-beats')).toBeTruthy();
    expect(screen.queryByTestId('remake-cost')).toBeNull();
    expect(screen.getByTestId('remake-blocked').textContent).toBe(
      'Tu agencia confirma esta versión antes de hacerla.',
    );
    expect(ready.textContent).not.toMatch(/costo|cr[eé]dito|saldo|cobra|USD|plan\b/i);
    expect((screen.getByTestId('remake-confirm') as HTMLButtonElement).disabled).toBe(true);
  });

  it('speaks English, with the cost in credits and the same confirm', async () => {
    inspectionAnswers = [READY_EN];
    render(
      <Providers locale="en">
        <Remake.RemakeDialog
          brandId={SYNTHETIC_BRAND_ID}
          onOpenChange={() => undefined}
          open
          source={{ url: SYNTHETIC_URL }}
        />
      </Providers>,
    );
    const button = await screen.findByTestId('remake-confirm');
    expect(button.textContent).toBe('Create draft for 230 credits');
    expect(screen.getByTestId('remake-balance').textContent).toBe('Your balance: 5000 credits');
    expect(screen.getByTestId('remake-draft-note').textContent).toContain(
      'never published without going through the inbox',
    );
    await waitFor(() => expect(sent[0]?.body?.locale).toBe('en'));
  });
});
