// The planner preview of a draft placed from Live says where it came from and offers the way back:
// «Volver a Live» to the tab, conversation and module it came from, «Abrir en Canvas» to the
// project's studio room when the origin names one.

import { afterEach, describe, expect, it } from 'bun:test';
import type { PlannerLiveOrigin } from '@continuum/contracts';
import { cleanup, render as renderReact, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import organicEs from '../../../../messages/organic/es.json';
import { PreviewLiveOrigin } from './PreviewLiveOrigin';

const CANVAS = '0b4f6f3e-2a39-4a43-9a52-2d7c6f0c1a10';
const ROOM = '7d0b8e7c-5d0b-4d55-8f39-7b1e9d4a2c33';
const origin: PlannerLiveOrigin = {
  surface: 'creative_card',
  canvasId: CANVAS,
  chatSessionId: 'chat-session-1',
  moduleId: null,
  projectName: 'Promo de ejemplo',
  roomId: ROOM,
};

afterEach(cleanup);

describe('PreviewLiveOrigin', () => {
  it('names the project and links back to Live and to the studio room', () => {
    renderReact(
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ organic: organicEs }}>
        <PreviewLiveOrigin origin={origin} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('preview-live-origin-title').textContent).toBe(
      'Creada en Live · Promo de ejemplo',
    );
    expect(screen.getByTestId('preview-live-origin-sub').textContent).toBe(
      'Viene de la tarjeta creativa de Live.',
    );
    const back = screen.getByTestId('preview-live-origin-back');
    expect(back.textContent).toBe('Volver a Live');
    expect(back.getAttribute('href')).toBe(`/dashboard?canvas=${CANVAS}&chat=chat-session-1`);
    expect(screen.getByTestId('preview-live-origin-canvas').getAttribute('href')).toBe(
      `/organic?roomId=${ROOM}&panes=chat%2Ccanvas&sessionId=chat-session-1`,
    );
  });

  it('without a project or a room it still says Live and offers only the way back', () => {
    render(
      <PreviewLiveOrigin
        origin={{
          ...origin,
          surface: 'chat',
          projectName: null,
          roomId: undefined,
          canvasId: null,
        }}
      />,
    );
    expect(screen.getByTestId('preview-live-origin-title').textContent).toBe('Created in Live');
    expect(screen.getByTestId('preview-live-origin-sub').textContent).toBe(
      'It came from a conversation with Jaina in Live.',
    );
    expect(screen.getByTestId('preview-live-origin-back').getAttribute('href')).toBe(
      '/dashboard?chat=chat-session-1',
    );
    expect(screen.queryByTestId('preview-live-origin-canvas')).toBeNull();
  });
});
