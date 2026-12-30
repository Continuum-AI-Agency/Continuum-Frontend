import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import type { OnboardingEvidenceFact, OnboardingSourceStatus } from '@continuum/contracts';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import * as horizonSession from '@/components/horizon/horizonSession';
import { render } from '@/i18n/__tests__/render';
import * as storage from '@/lib/creative-assets/storageClient';
import type { OnboardingShellProps } from '../OnboardingShell';
import type { LiveBrand } from './LiveBrandPreview';

// next/font only exists inside the Next compiler.
mock.module('next/font/local', () => ({
  default: () => ({ className: 'font', style: { fontFamily: 'font' } }),
}));
const { OnboardingShell } = await import('../OnboardingShell');

const setActive = mock((_active: boolean) => undefined);
const dispose = mock(() => undefined);
let openSession: ReturnType<typeof spyOn>;

beforeEach(() => {
  setActive.mockClear();
  dispose.mockClear();
  openSession = spyOn(horizonSession, 'openHorizonSession').mockReturnValue({ setActive, dispose });
});
afterEach(() => {
  cleanup();
  mock.restore();
});

const fact = (
  field: OnboardingEvidenceFact['field'],
  value: string,
  basis: OnboardingEvidenceFact['basis'] = 'observed',
): OnboardingEvidenceFact => ({
  id: `${field}:${value}`,
  field,
  value,
  basis,
  source_ids: ['site'],
  quote: null,
});
const site = (status: 'reading' | 'ready'): OnboardingSourceStatus => ({
  id: 'site',
  kind: 'website',
  url: 'https://www.cafeluna.mx/',
  status,
});
const EMPTY: LiveBrand = {
  name: '',
  logoPath: null,
  colors: [],
  typography: { primary: null, secondary: null },
  facts: [],
  sources: [],
};
const KNOWN: LiveBrand = {
  name: 'Café Luna',
  logoPath: 'https://cafeluna.mx/logo.png',
  colors: ['#7a2e1d', 'not a color', '#f2c14e'],
  typography: { primary: 'Recoleta', secondary: null },
  facts: [
    fact('summary', 'Coffee roasted in Oaxaca.'),
    fact('audience', 'Home baristas', 'inferred'),
    fact('location', 'Oaxaca'),
  ],
  sources: [site('ready')],
};
const shell = (props: Partial<OnboardingShellProps> = {}) => (
  <OnboardingShell stage="intake" active={false} brand={EMPTY} saving={false} {...props}>
    {props.children ?? <input aria-label="Tell us" />}
  </OnboardingShell>
);

test('what is on screen stays the same element from the first input to the plan', () => {
  const creations = <p>Post 1</p>;
  const { container, rerender } = render(shell({ creations }));
  const input = screen.getByLabelText<HTMLInputElement>('Tell us');
  fireEvent.change(input, { target: { value: 'Café Luna' } });
  input.focus();
  const kept = [
    input,
    screen.getByRole('region'),
    screen.getByText('Post 1'),
    screen.getByRole('main'),
  ];

  for (const stage of ['workspace', 'plan'] as const) {
    rerender(shell({ stage, brand: KNOWN, creations }));
    for (const node of kept) expect(container.contains(node)).toBe(true);
  }
  expect(input.value).toBe('Café Luna');
  expect(document.activeElement).toBe(input);
  expect(openSession).toHaveBeenCalledTimes(1);
  expect(dispose).not.toHaveBeenCalled();
});

test('the horizon pulls in only while work is running', () => {
  const { rerender } = render(shell());
  expect(setActive).toHaveBeenLastCalledWith(false);
  rerender(shell({ active: true }));
  expect(setActive).toHaveBeenLastCalledWith(true);
  rerender(shell({ active: false }));
  expect(setActive).toHaveBeenLastCalledWith(false);
});

test('nothing is claimed about a brand before something is known', () => {
  render(shell());
  expect(screen.getByRole('region').textContent).toBe('What we found');
  expect(screen.queryByRole('button', { name: 'What we found' })?.className).toContain('invisible');
  expect(screen.queryByRole('progressbar')).toBeNull();
});

test('a source is named while it is read and when it cannot be, and reports the source it finished reading', () => {
  const { rerender } = render(shell({ brand: { ...EMPTY, sources: [site('reading')] } }));
  const status = screen.getByRole('status');
  expect(status.textContent).toBe('Reading cafeluna.mx');
  rerender(shell({ brand: { ...EMPTY, sources: [site('ready')] } }));
  expect(status.textContent).toBe('Read cafeluna.mx');
  const unavailable: OnboardingSourceStatus = {
    id: 'ig',
    kind: 'instagram',
    url: null,
    status: 'unavailable',
    reason: 'not_found',
  };
  rerender(shell({ brand: { ...EMPTY, sources: [unavailable] } }));
  expect(status.textContent).toMatch(/^Couldn.t read Instagram$/);
});

test('only our own reading of the brand is marked as suggested', () => {
  render(shell({ brand: KNOWN }));
  expect(screen.getByText('Home baristas').textContent).toBe('Home baristas Suggested');
  expect(screen.getByText('Oaxaca').textContent?.trim()).toBe('Oaxaca');
});

test('only real colors are painted, and the first one tints the night', () => {
  const { container } = render(shell({ brand: KNOWN }));
  const dots = screen.getByRole('list', { name: 'Brand colors' }).querySelectorAll('li');
  expect([...dots].map((dot) => dot.textContent)).toEqual(['#7a2e1d', '#f2c14e']);
  const root = container.querySelector<HTMLElement>('[data-theme="dark"]');
  expect(root?.style.getPropertyValue('--background')).toContain('#7a2e1d');
});

test('on phones the findings stay folded until asked for, below the creations', () => {
  render(shell({ stage: 'workspace', brand: KNOWN, creations: <p>Post 1</p> }));
  const toggle = screen.getByRole('button', { name: 'What we found' });
  const details = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
  const classes = () => details?.className.split(' ') ?? [];
  expect(classes()).toContain('hidden');
  expect(classes()).toContain('lg:flex');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(classes()).not.toContain('hidden');
  const after = screen.getByText('Post 1').compareDocumentPosition(toggle);
  expect(after & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('the panel narrows the horizon by stage and stacks below it on phones', () => {
  const { container, rerender } = render(shell());
  const root = container.querySelector<HTMLElement>('[data-stage]');
  const width = () => root?.style.getPropertyValue('--horizon-panel');
  expect(width()).toBe('min(35rem,45vw)');
  rerender(shell({ stage: 'plan' }));
  expect(width()).toBe('min(44rem,56vw)');
  const columns = screen.getByRole('main').parentElement?.className ?? '';
  expect(columns).toContain('flex-col');
  expect(columns).toContain('lg:grid-cols-[minmax(0,1fr)_var(--horizon-panel)]');
});

test('every movement of ours is at most 300 ms and off under reduced motion', () => {
  const { container } = render(shell({ brand: KNOWN, actions: <span>Next</span>, active: true }));
  const moving = [...container.querySelectorAll('[class]')]
    .filter((node) => !node.closest('canvas, [data-slot="button"]'))
    .flatMap((node) => (node.getAttribute('class') ?? '').split(/\s+/))
    .filter((name) => /(^|:)(animate-|transition|duration-)/.test(name));
  expect(moving.length).toBeGreaterThan(0);
  for (const name of moving) {
    expect(name).toStartWith('motion-safe:');
    const [, ms] = name.match(/duration-(\d+)/) ?? [];
    if (ms) expect(Number(ms)).toBeLessThanOrEqual(300);
  }
});

test('a slow signed logo never replaces the logo that came after it', async () => {
  const waiting = new Map<string, (url: string) => void>();
  spyOn(storage, 'createSignedAssetUrl').mockImplementation(
    (path: string) => new Promise<string>((resolve) => waiting.set(path, resolve)),
  );
  const { container, rerender } = render(shell({ brand: { ...KNOWN, logoPath: 'b/old.png' } }));
  rerender(shell({ brand: { ...KNOWN, logoPath: 'b/new.png' } }));
  const logo = () => container.querySelector('section img')?.getAttribute('src');
  await act(async () => waiting.get('b/new.png')?.('https://signed/new'));
  await act(async () => waiting.get('b/old.png')?.('https://signed/old'));
  expect(logo()).toBe('https://signed/new');
});

test('saving, start over and the actions are shown when given', () => {
  const { rerender } = render(shell({ saving: true }));
  expect(screen.getByText('Saving')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /start over/i })).toBeNull();
  rerender(
    shell({
      onStartOver: () => undefined,
      startOverDisabled: true,
      actions: <button type="button">Go</button>,
    }),
  );
  expect(screen.getByText('Saved')).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: /start over/i }).disabled).toBe(
    true,
  );
  expect(screen.getByRole('button', { name: 'Go' })).toBeTruthy();
});

test('Saved is claimed only when everything is stored and nothing is on its way', () => {
  const { rerender } = render(shell({ saved: true, saving: false }));
  const label = () => screen.queryByText(/^(Saving|Saved)$/)?.textContent ?? null;
  expect(label()).toBe('Saved');
  rerender(shell({ saved: false, saving: false }));
  expect(label()).toBeNull();
  rerender(shell({ saved: false, saving: true }));
  expect(label()).toBe('Saving');
  rerender(shell({ saved: true, saving: true }));
  expect(label()).toBe('Saving');
});

test('on phones the header controls get a row of their own below the wordmark', () => {
  const { rerender } = render(shell({ headerRight: <button type="button">EN</button> }));
  const header = screen.getByRole('banner');
  const row = screen.getByRole('button', { name: 'EN' }).parentElement;
  expect(header.className.split(' ')).toContain('h-28');
  expect(row?.className).toContain('h-12 max-w-full min-w-0');
  expect(row?.parentElement?.className).toContain('flex-col');
  expect(row?.previousElementSibling?.className).toContain('h-16');
  rerender(shell());
  expect(header.className.split(' ')).toContain('h-16');
});
