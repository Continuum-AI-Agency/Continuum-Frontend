import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render as renderRaw, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import esOrganic from '../../../../messages/organic/es.json';
import { PublishFailureNotice } from './PublishFailureNotice';

afterEach(cleanup);

describe('PublishFailureNotice', () => {
  it('shows the reason, the next step and a Facebook reconnect shortcut for Meta #10', () => {
    render(
      <PublishFailureNotice
        reason="(#10) Application does not have permission for this action"
        platform="instagram"
      />,
    );
    expect(screen.getByText('Instagram permission missing')).toBeTruthy();
    expect(screen.getByText('Reconnect with Facebook and accept all permissions.')).toBeTruthy();
    expect(screen.getByText(/Reconnecting only restores access/)).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Reconnect with Facebook' });
    expect(link.getAttribute('href')).toBe('/settings/integrations');
  });

  // Customer copy never repeats the platform's message: error numbers and scopes are not a
  // next step. Support is the shortcut when nothing better is known.
  it('keeps the platform message out of an unknown failure and offers support', () => {
    const { container } = render(
      <PublishFailureNotice
        reason="Media ID is not available (#9007) subcode 2207027"
        platform="instagram"
      />,
    );
    expect(screen.getByText('The platform refused this post')).toBeTruthy();
    expect(
      screen.getByText('Try again in a few minutes. If it keeps failing, contact support.'),
    ).toBeTruthy();
    expect(container.textContent).not.toContain('Media ID');
    expect(container.textContent).not.toContain('9007');
    expect(screen.getByRole('link', { name: 'Contact support' }).getAttribute('href')).toBe(
      '/support',
    );
  });

  it('reads a live failure by its code, with the integrations shortcut for a missing account', () => {
    render(<PublishFailureNotice reason="No account" platform="linkedin" code="account_missing" />);
    expect(screen.getByText('No account connected for this network')).toBeTruthy();
    expect(
      screen.getByText('Connect or assign the account in Integrations, then publish again.'),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Integrations' })).toBeTruthy();
  });

  it('tells the reviewer nothing went out when the post changed after confirmation', () => {
    render(
      <PublishFailureNotice
        reason="hash mismatch"
        platform="instagram"
        code="confirmation_stale"
      />,
    );
    expect(screen.getByText('The post changed after you confirmed it')).toBeTruthy();
    expect(screen.getByText('Nothing was posted. Review it again, then publish.')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders text only inside the calendar card', () => {
    render(<PublishFailureNotice reason="file_format_check_failed" platform="tiktok" compact />);
    expect(screen.getByText('TikTok rejected the file format')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('reads in Spanish', () => {
    renderRaw(
      <NextIntlClientProvider locale="es" messages={{ organic: esOrganic }}>
        <PublishFailureNotice reason="(#190) Session has expired" platform="instagram" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('La conexión expiró')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reconectar' })).toBeTruthy();
  });

  it.each([
    [
      '(#4) Application request limit reached',
      'instagram',
      undefined,
      'La plataforma está limitando las publicaciones de esta cuenta',
      'Vuelve a programarla para más tarde.',
    ],
    [
      'x',
      'linkedin',
      'media_upload_failed',
      'No se pudo enviar el contenido multimedia',
      'Revisa o vuelve a adjuntar el archivo en la publicación y publica de nuevo.',
    ],
    [
      'x',
      'x',
      'credits_exhausted',
      'No quedan créditos de X',
      'Compra créditos de X en Facturación o activa la facturación automática de X y publica de nuevo.',
    ],
    [
      'x',
      'instagram',
      'account_mismatch',
      'La cuenta cambió después de tu revisión',
      'No se publicó nada. Revisa la cuenta de destino y publica de nuevo.',
    ],
    [
      'Something odd',
      'facebook',
      undefined,
      'La plataforma rechazó esta publicación',
      'Inténtalo de nuevo en unos minutos. Si sigue fallando, contacta a soporte.',
    ],
  ])('gives a Spanish reason and next step for %p (%s, %s)', (reason, platform, code, why, next) => {
    renderRaw(
      <NextIntlClientProvider locale="es" messages={{ organic: esOrganic }}>
        <PublishFailureNotice reason={reason} platform={platform} code={code} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(why)).toBeTruthy();
    expect(screen.getByText(next)).toBeTruthy();
  });
});
