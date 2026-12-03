// The call review drawn from an invented call (../agency/__fixtures__/shapes.ts — no real
// conversation; the real-data run is live:v2:agency:bench): every item shows the transcript's own
// words and when they were said, and sharing waits for the person to tick "reviewed".

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { strToU8, zipSync } from 'fflate';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEs from '../../../../messages/common/es.json';
import { CALL } from '../agency/__fixtures__/shapes';
import { CallReview, clockOf } from './CallReview';
import { docxText, formatOfName, formatOfText } from './transcriptFile';

afterEach(cleanup);

function Providers({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="es" messages={{ common: commonEs }} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

describe('CallReview', () => {
  it('shows each item with its quote, speaker and minute, and shares only once reviewed', () => {
    const shared: string[] = [];
    const opened: string[] = [];
    render(
      <Providers>
        <CallReview
          call={CALL}
          onShare={(id) => shared.push(id)}
          onOpenSession={(id) => opened.push(id)}
        />
      </Providers>,
    );
    const items = screen.getAllByTestId('call-item');
    expect(items).toHaveLength(2);
    expect(screen.getByText('«¿Cuánto gastamos esta semana?»')).toBeTruthy();
    expect(screen.getByText('min 1:15')).toBeTruthy();
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(screen.getByText('Módulo en la sesión')).toBeTruthy();
    expect(screen.getByText('Evento en la línea de tiempo')).toBeTruthy();
    const share = screen.getByRole('button', { name: 'Compartir' }) as HTMLButtonElement;
    expect(share.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(share);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir la sesión' }));
    expect(shared).toEqual([CALL.sessionId as string]);
    expect(opened).toEqual([CALL.sessionId as string]);
  });

  it('says why a call could not be read', () => {
    render(
      <Providers>
        <CallReview
          call={{ ...CALL, status: 'failed', extraction: undefined, error: 'Sin texto.' }}
        />
      </Providers>,
    );
    expect(screen.getByText(/Sin texto\./)).toBeTruthy();
  });
});

describe('transcript files', () => {
  it('knows the formats by name and by content', () => {
    expect(formatOfName('llamada.VTT')).toBe('vtt');
    expect(formatOfName('notas.pdf')).toBeNull();
    expect(formatOfText('WEBVTT\n\n00:00.000 --> 00:01.000\nHola')).toBe('vtt');
    expect(formatOfText('1\n00:00:01,000 --> 00:00:02,000\nHola')).toBe('srt');
    expect(formatOfText('Ana: hola')).toBe('txt');
    expect(clockOf(3725)).toBe('1:02:05');
  });

  it('reads a .docx as one line per paragraph', () => {
    const xml =
      '<w:document><w:body><w:p><w:r><w:t>Ana: ¿Cuánto &amp; cuándo?</w:t></w:r></w:p><w:p><w:r><w:t>Luis: Acordamos el lunes.</w:t></w:r></w:p></w:body></w:document>';
    const bytes = zipSync({
      'word/document.xml': strToU8(xml),
      '[Content_Types].xml': strToU8('<Types/>'),
    });
    expect(docxText(bytes)).toBe('Ana: ¿Cuánto & cuándo?\nLuis: Acordamos el lunes.');
  });
});
