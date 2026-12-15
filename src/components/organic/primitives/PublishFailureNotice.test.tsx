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
    expect(link.getAttribute('href')).toBe('/settings?section=integrations');
  });

  it('shows the raw platform message and support for an unknown failure', () => {
    render(<PublishFailureNotice reason="Media ID is not available" platform="instagram" />);
    expect(screen.getByText('The platform refused this post')).toBeTruthy();
    expect(screen.getByText('Media ID is not available')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Contact support' }).getAttribute('href')).toBe(
      '/support',
    );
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
});
