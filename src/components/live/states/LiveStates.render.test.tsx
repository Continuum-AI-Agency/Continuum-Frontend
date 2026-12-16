// Live's one set of states, drawn with the real message catalogs: each says what it is (a
// data-live-state a surface can find, a status role assistive tech announces), speaks the person's
// language by default and the caller's words when given, keeps a raw code in the tooltip, and
// draws no box — the open canvas has no border around an empty or failed read.

import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import en from '../../../../messages/dashboard/en.json';
import es from '../../../../messages/dashboard/es.json';
import ptBR from '../../../../messages/dashboard/pt-BR.json';
import { LiveEmpty, LiveError, LiveLoading, LiveNoPermission, LiveShimmer, LiveStale } from '.';

afterEach(cleanup);

const CATALOGS = { en, es, 'pt-BR': ptBR } as const;

function draw(node: ReactNode, locale: keyof typeof CATALOGS = 'en') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ dashboard: CATALOGS[locale] }}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

const stateOf = (root: Element) => root.querySelector('[data-live-state]');

describe('LiveLoading', () => {
  it('is busy, named "Reading…" in the person\'s language, and draws the shape it is given', () => {
    for (const [locale, words] of [
      ['en', 'Reading…'],
      ['es', 'Leyendo…'],
      ['pt-BR', 'Lendo…'],
    ] as const) {
      const { container, unmount } = draw(
        <LiveLoading>
          <LiveShimmer className="h-4" />
        </LiveLoading>,
        locale,
      );
      const state = screen.getByRole('status');
      expect(state.getAttribute('aria-busy')).toBe('true');
      expect(state.getAttribute('aria-label')).toBe(words);
      expect(stateOf(container)?.getAttribute('data-live-state')).toBe('loading');
      expect(container.querySelector('[data-slot="skeleton"]')?.getAttribute('aria-hidden')).toBe(
        'true',
      );
      unmount();
    }
  });

  it("shows the caller's line and label, and keeps its data markers", () => {
    const { container } = draw(
      <LiveLoading data-envelope-state="pending" label="Reading spend" line="Preparing the week" />,
    );
    expect(screen.getByRole('status').getAttribute('aria-label')).toBe('Reading spend');
    expect(container.textContent).toContain('Preparing the week');
    expect(container.querySelector('[data-envelope-state="pending"]')).not.toBeNull();
  });
});

describe('LiveShimmer', () => {
  it('paints with Live tokens and stops for reduced motion', () => {
    const { container } = draw(<LiveShimmer />);
    const bar = container.querySelector('[data-slot="skeleton"]');
    expect(bar?.className).toContain('var(--live-sunken)');
    expect(bar?.className).toContain('motion-reduce:animate-none');
  });
});

describe('LiveEmpty', () => {
  it("inline: one quiet line with the caller's words", () => {
    const { container } = draw(<LiveEmpty data-not-measured="" inline message="No rows." />);
    const line = stateOf(container);
    expect(line?.tagName).toBe('P');
    expect(line?.getAttribute('data-live-state')).toBe('empty');
    expect(line?.textContent).toBe('No rows.');
    expect(line?.hasAttribute('data-not-measured')).toBe(true);
  });

  it("block: a title and a line in the person's language, with an action", () => {
    const { container } = draw(<LiveEmpty action={<button type="button">Connect</button>} />, 'es');
    expect(container.textContent).toContain('Todavía no hay nada');
    expect(container.textContent).toContain('Aquí todavía no hay nada que mostrar.');
    expect(screen.getByRole('button', { name: 'Connect' })).toBeTruthy();
    expect(screen.getByRole('status')).toBeTruthy();
  });
});

describe('LiveError', () => {
  it('says it could not load and offers "Try again", which retries', () => {
    const retry = mock(() => undefined);
    const { container } = draw(<LiveError onRetry={retry} />);
    expect(stateOf(container)?.getAttribute('data-live-state')).toBe('error');
    expect(container.textContent).toContain('This could not load');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("keeps a raw code in the tooltip and a caller's action over the retry", () => {
    const { container } = draw(
      <LiveError
        action={<a href="/settings">Reconnect</a>}
        detail="edge_function_error:502"
        onRetry={() => undefined}
        reason="The platform did not answer."
        tone="warning"
      />,
      'pt-BR',
    );
    const reason = container.querySelector('[data-live-state-reason]');
    expect(reason?.textContent).toBe('The platform did not answer.');
    expect(reason?.getAttribute('title')).toBe('edge_function_error:502');
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Reconnect' })).toBeTruthy();
    expect(stateOf(container)?.getAttribute('data-live-state-tone')).toBe('warning');
  });
});

describe('LiveStale', () => {
  it('says when it was read, and that a newer read is coming', () => {
    const { container, rerender } = draw(<LiveStale asOf="10:42" />);
    expect(stateOf(container)?.getAttribute('data-live-state')).toBe('stale');
    expect(container.textContent).toBe('As of 10:42; it may have changed since.');
    rerender(
      <NextIntlClientProvider locale="es" messages={{ dashboard: es }} timeZone="UTC">
        <LiveStale asOf="10:42" refreshing />
      </NextIntlClientProvider>,
    );
    expect(container.textContent).toBe('Al 10:42; actualizando…');
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
  });
});

describe('LiveNoPermission', () => {
  it('says the role does not include it and who can change that', () => {
    const { container } = draw(<LiveNoPermission />);
    expect(stateOf(container)?.getAttribute('data-live-state')).toBe('no-permission');
    expect(container.textContent).toContain('You do not have access to this');
    expect(container.textContent).toContain('An owner or admin can give you access.');
  });
});

describe('the open canvas', () => {
  it('no state draws a border or a box', () => {
    const { container } = draw(
      <>
        <LiveLoading />
        <LiveEmpty />
        <LiveError />
        <LiveStale asOf="now" />
        <LiveNoPermission />
      </>,
    );
    for (const state of Array.from(container.querySelectorAll('[data-live-state]'))) {
      expect(state.className).not.toMatch(/\bborder\b|\bborder-|\brounded|\bbg-/);
    }
  });
});
