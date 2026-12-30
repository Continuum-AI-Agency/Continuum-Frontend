// The chat's action rows by kind: a change asks Jaina to prepare it ("Preparar en Meta") and files
// nothing; a task is filed only with its person and date ("Crear tarea"); an older line without
// its kind asks Jaina ("Preparar"). Stand-ins: the HTTP client (the team list and the create).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { type ChatAction, liveExecutionsHttpPath } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { EXECUTE_BRAND_ID, execution } from '../execute/__fixtures__/executions';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const ME = '00000000-0000-4000-8000-0000000000a1';
const BRUNO = '00000000-0000-4000-8000-0000000000a2';

type Sent = { path: string; method: string; body: unknown };
const sent: Sent[] = [];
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
    if (path.startsWith(liveExecutionsHttpPath('team')))
      return {
        members: [
          { userId: ME, name: 'Ana', side: 'team', you: true },
          { userId: BRUNO, name: 'Bruno', side: 'team', you: false },
        ],
      };
    return {
      execution: execution({ title: 'Grabar tres videos' }),
      events: [],
      access: { canApprove: true, canPropose: true },
    };
  };
  return { request, http: { request } };
});

let ChatActions: typeof import('./ChatActions').ChatActions;
beforeAll(async () => {
  ({ ChatActions } = await import('./ChatActions'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
});

const change: ChatAction = {
  priority: 'high',
  kind: 'change',
  platform: 'meta',
  text: 'Bajar `Prospección – Video 15s` de $500 a $400 por día',
  impact: '−$100 por día',
  why: null,
};
const googleChange: ChatAction = { ...change, platform: 'google', text: 'Pausar `Marca – Exacta`' };
const task: ChatAction = {
  priority: 'low',
  kind: 'task',
  text: 'Grabar tres videos nuevos para enero',
  impact: null,
  why: null,
};
const older: ChatAction = { priority: 'medium', text: 'Probar un creativo nuevo', impact: null, why: null };

function Rows({
  actions,
  onAsk,
  locale = 'es',
}: {
  actions: ChatAction[];
  onAsk?: (text: string) => void;
  locale?: string;
}) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} timeZone="UTC" messages={{}}>
        <ChatActions actions={actions} brandId={EXECUTE_BRAND_ID} onAsk={onAsk} turnKey="turn-1" />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};

describe('a change row', () => {
  it('"Preparar en Meta" asks Jaina for the exact change and files nothing', async () => {
    const asked: string[] = [];
    render(<Rows actions={[change]} onAsk={(text) => asked.push(text)} />);
    const button = screen.getByTestId('live-chat-action-prepare');
    expect(button.textContent).toBe('Preparar en Meta');
    await click(button);
    expect(asked).toEqual([
      'Prepara este cambio en Meta para aplicarlo: Bajar Prospección – Video 15s de $500 a $400 por día',
    ]);
    expect(sent).toEqual([]);
    expect(screen.getByTestId('live-chat-action-prepare').textContent).toBe('Pedido a Jaina');
    expect((screen.getByTestId('live-chat-action-prepare') as HTMLButtonElement).disabled).toBe(true);
  });

  it('a Google change says "Preparar en Google"; in English, "Prepare in Google"', () => {
    render(<Rows actions={[googleChange]} onAsk={() => undefined} />);
    expect(screen.getByTestId('live-chat-action-prepare').textContent).toBe('Preparar en Google');
    cleanup();
    render(<Rows actions={[googleChange]} onAsk={() => undefined} locale="en" />);
    expect(screen.getByTestId('live-chat-action-prepare').textContent).toBe('Prepare in Google');
  });

  it('never offers "A Ejecutar"', () => {
    render(<Rows actions={[change, task, older]} onAsk={() => undefined} />);
    expect(screen.getByTestId('live-chat-actions').textContent).not.toContain('A Ejecutar');
  });

  it('an older line without its kind asks Jaina with "Preparar"', async () => {
    const asked: string[] = [];
    render(<Rows actions={[older]} onAsk={(text) => asked.push(text)} />);
    expect(screen.getByTestId('live-chat-action-prepare').textContent).toBe('Preparar');
    await click(screen.getByTestId('live-chat-action-prepare'));
    expect(asked).toEqual(['Prepara este cambio para aplicarlo: Probar un creativo nuevo']);
  });

  it('without a way to ask, the button stays off', () => {
    render(<Rows actions={[change]} />);
    expect((screen.getByTestId('live-chat-action-prepare') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('a task row', () => {
  it('"Crear tarea" asks who and when, the asker first, and files it with both', async () => {
    render(<Rows actions={[task]} onAsk={() => undefined} />);
    expect(screen.getByTestId('live-chat-action-task').textContent).toBe('Crear tarea');
    expect(sent).toEqual([]);
    await click(screen.getByTestId('live-chat-action-task'));
    await waitFor(() => expect(screen.getByTestId('live-chat-task-owner')).toBeTruthy());
    const options = [...screen.getByTestId('live-chat-task-owner').querySelectorAll('option')];
    expect(options.map((o) => o.textContent)).toEqual(['Ana (yo)', 'Bruno']);
    fireEvent.change(screen.getByTestId('live-chat-task-owner'), { target: { value: BRUNO } });
    fireEvent.change(screen.getByTestId('live-chat-task-due'), { target: { value: '2027-01-08' } });
    await click(screen.getByTestId('live-chat-task-create'));
    await waitFor(() => expect(sent.filter((s) => s.method === 'POST')).toHaveLength(1));
    const posted = sent.find((s) => s.method === 'POST');
    expect(posted?.path).toBe(liveExecutionsHttpPath('list'));
    expect(posted?.body).toMatchObject({
      brandId: EXECUTE_BRAND_ID,
      submit: true,
      proposal: {
        title: 'Grabar tres videos nuevos para enero',
        idempotencyKey: 'live-chat:turn-1:0',
        steps: [
          {
            params: {
              kind: 'human_task',
              owner: { userId: BRUNO, name: 'Bruno', side: 'team' },
              dueAt: new Date('2027-01-08T12:00:00').toISOString(),
            },
          },
        ],
      },
    });
    await waitFor(() =>
      expect(screen.getByTestId('live-chat-action-send').textContent).toContain('Ver en Ejecutar'),
    );
  });
});
