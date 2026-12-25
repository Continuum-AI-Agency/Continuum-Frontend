import { afterEach, describe, expect, it } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useBrandLogos } from './useBrandLogos.client';

const realFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

const brand = (
  id: string,
  logoUrl: string | null = null,
  logoPath: string | null = `${id}.png`,
) => ({
  id,
  name: id,
  completed: true,
  logoPath,
  logoUrl,
});

function mount(brands: ReturnType<typeof brand>[], answer: (ids: string[]) => Response) {
  const asked: string[][] = [];
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const { brandIds } = JSON.parse(String(init?.body)) as { brandIds: string[] };
    asked.push(brandIds);
    return answer(brandIds);
  }) as unknown as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook((props) => useBrandLogos(props.brands, props.open), {
    wrapper,
    initialProps: { brands, open: false },
  });
  return { asked, view };
}
const logosFor = (ids: string[]) =>
  Response.json({ logos: Object.fromEntries(ids.map((id) => [id, `https://signed.test/${id}`])) });

describe('useBrandLogos', () => {
  it('fills in the logos once opened, keeps them when closed, and asks once', async () => {
    const brands = [brand('a', 'https://shell.test/a'), brand('b'), brand('c', null, null)];
    const { asked, view } = mount(brands, logosFor);
    expect(view.result.current.map((b) => b.logoUrl)).toEqual(['https://shell.test/a', null, null]);
    expect(asked).toEqual([]);

    view.rerender({ brands, open: true });
    await waitFor(() => expect(view.result.current[1]?.logoUrl).toBe('https://signed.test/b'));
    // The shell's own URL stays: swapping it would download the same picture again.
    expect(view.result.current[0]?.logoUrl).toBe('https://shell.test/a');
    expect(view.result.current[2]?.logoUrl).toBeNull();

    // After a switch the shell signs another brand; the list keeps the logos it has.
    const switched = [brand('a'), brand('b', 'https://shell.test/b'), brand('c', null, null)];
    view.rerender({ brands: switched, open: false });
    expect(view.result.current.map((b) => b.logoUrl)).toEqual([
      'https://signed.test/a',
      'https://shell.test/b',
      null,
    ]);
    expect(asked).toEqual([['a', 'b']]);
  });

  it('asks for nothing when the shell already has every logo', async () => {
    const brands = [brand('a', 'https://shell.test/a'), brand('c', null, null)];
    const { asked, view } = mount(brands, logosFor);
    view.rerender({ brands, open: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked).toEqual([]);
  });

  it('splits a list longer than one request takes', async () => {
    const brands = Array.from({ length: 230 }, (_, n) => brand(`b${n}`));
    const { asked, view } = mount(brands, logosFor);
    view.rerender({ brands, open: true });
    await waitFor(() => expect(view.result.current[229]?.logoUrl).toBe('https://signed.test/b229'));
    expect(asked.map((ids) => ids.length)).toEqual([200, 30]);
  });

  it('leaves the initials up when the logos cannot be read', async () => {
    const brands = [brand('a')];
    const { asked, view } = mount(brands, () => new Response('no', { status: 500 }));
    view.rerender({ brands, open: true });
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(view.result.current[0]?.logoUrl).toBeNull();
  });
});
