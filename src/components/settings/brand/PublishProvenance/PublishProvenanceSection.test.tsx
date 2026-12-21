import { afterEach, describe, expect, it } from 'bun:test';
import { PUBLISH_PROVENANCE_RELEASED, PUBLISH_SETTINGS_ROUTE } from '@continuum/contracts';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { PublishProvenanceSection } from './PublishProvenanceSection';

// The Backend is stubbed at fetch, the real `http.request` client and contract schemas run.
// What matters here: the copy is honest about what stripping does not do, the switch only
// ever shows the server's value, and a non-owner cannot flip it.

const BRAND = '6a49e1a8-0ee8-4101-bed7-1bdc8fd5e088';
const realFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

type Call = { url: string; method: string; body: unknown };

function stubBackend(
  initial: { stripAiMetadata: boolean; canChange: boolean },
  onPut: (body: { stripAiMetadata: boolean }) => Response = (body) =>
    Response.json({ stripAiMetadata: body.stripAiMetadata, canChange: true }),
) {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: unknown, init?: { method?: string; body?: string }) => {
    const body = JSON.parse(init?.body ?? 'null');
    calls.push({ url: String(url), method: init?.method ?? 'GET', body });
    if (init?.method === 'PUT') return onPut(body);
    return Response.json(initial);
  }) as unknown as typeof fetch;
  return calls;
}

const switchControl = () => screen.getByRole('switch');

describe('PublishProvenanceSection', () => {
  it('stays hidden until a reviewed code change records legal sign-off', () => {
    expect(PUBLISH_PROVENANCE_RELEASED).toBe(false);
  });

  it('reads the brand setting and says plainly what stripping does not remove', async () => {
    const calls = stubBackend({ stripAiMetadata: false, canChange: true });
    render(<PublishProvenanceSection brandId={BRAND} />);

    await waitFor(() => expect(screen.queryByRole('switch')).not.toBeNull());
    expect(calls[0]?.method).toBe('GET');
    expect(calls[0]?.url.endsWith(`${PUBLISH_SETTINGS_ROUTE}?brandId=${BRAND}`)).toBe(true);

    const text = document.body.textContent ?? '';
    expect(text).toContain('Remove AI metadata when publishing images');
    expect(text).toContain('without EXIF, XMP, IPTC or C2PA metadata');
    expect(text).toContain('The original in your Library is unchanged');
    expect(text).toContain('videos are not changed');
    expect(text).toContain('Google SynthID remain in the pixels');
    expect(text).toContain("TikTok's AI-generated label");
    expect(text).toContain('You are responsible for the disclosure rules');
    expect(text).toContain('recorded in the audit log');
    expect(switchControl().getAttribute('aria-checked')).toBe('false');
  });

  it('disables the switch for anyone but the brand owner and says why', async () => {
    stubBackend({ stripAiMetadata: true, canChange: false });
    render(<PublishProvenanceSection brandId={BRAND} />);

    await waitFor(() => expect(screen.queryByRole('switch')).not.toBeNull());
    expect(switchControl().getAttribute('aria-checked')).toBe('true');
    expect(switchControl().hasAttribute('data-disabled')).toBe(true);
    expect(screen.getByText('Only the brand owner can change this.')).toBeDefined();
  });

  it('turns stripping on through the Backend and shows the value it answers', async () => {
    const calls = stubBackend({ stripAiMetadata: false, canChange: true });
    render(<PublishProvenanceSection brandId={BRAND} />);
    await waitFor(() => expect(screen.queryByRole('switch')).not.toBeNull());

    await act(async () => {
      fireEvent.click(switchControl());
    });

    await waitFor(() => expect(switchControl().getAttribute('aria-checked')).toBe('true'));
    const put = calls.find((call) => call.method === 'PUT');
    expect(put?.url.endsWith(PUBLISH_SETTINGS_ROUTE)).toBe(true);
    expect(put?.body).toEqual({ brandId: BRAND, stripAiMetadata: true });
    expect(screen.queryByText('Only the brand owner can change this.')).toBeNull();
  });

  it('keeps the server value and names the owner rule when the Backend refuses with 403', async () => {
    stubBackend({ stripAiMetadata: false, canChange: true }, () =>
      Response.json(
        { error: 'owner_only', message: 'Only the brand owner can change this' },
        { status: 403 },
      ),
    );
    render(<PublishProvenanceSection brandId={BRAND} />);
    await waitFor(() => expect(screen.queryByRole('switch')).not.toBeNull());

    await act(async () => {
      fireEvent.click(switchControl());
    });

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeNull());
    expect(screen.getByRole('alert').textContent).toBe('Only the brand owner can change this.');
    expect(switchControl().getAttribute('aria-checked')).toBe('false');
    expect(switchControl().hasAttribute('data-disabled')).toBe(false);
  });

  it('offers a retry when the setting cannot be read', async () => {
    globalThis.fetch = (async () =>
      Response.json({ error: 'boom' }, { status: 500 })) as unknown as typeof fetch;
    render(<PublishProvenanceSection brandId={BRAND} />);

    await waitFor(() =>
      expect(screen.queryByText('Could not load publish settings.')).not.toBeNull(),
    );
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDefined();
  });
});
