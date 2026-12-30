import { afterEach, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import {
  buildUniversalIntake,
  type UniversalIntakeInput,
  type UniversalIntakeResult,
} from '@/lib/onboarding/universalIntake';

// next/font only exists inside the Next compiler.
mock.module('next/font/local', () => ({
  default: () => ({ className: 'font', style: { fontFamily: 'font' } }),
}));
const { UrlScreen } = await import('./UrlScreen');

afterEach(cleanup);

const submit = () =>
  mock<(input: UniversalIntakeInput, files: File[]) => Promise<UniversalIntakeResult>>(
    async (input) => buildUniversalIntake(input),
  );
const box = () => screen.getByLabelText(/^Your brand/) as HTMLTextAreaElement;
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const open = (props: Partial<Parameters<typeof UrlScreen>[0]> = {}) => {
  const onSubmit = submit();
  const view = render(
    <UrlScreen fallbackName="Untitled brand" documentCount={0} onSubmit={onSubmit} {...props} />,
  );
  return { onSubmit, view };
};
const attach = (container: HTMLElement, file: File) =>
  fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
    target: { files: [file] },
  });

test('a name, a link and a sentence go in together, without asking what they are', async () => {
  const { onSubmit } = open();
  type('Café Luna, coffee roasted in Oaxaca. cafeluna.mx');
  fireEvent.keyDown(box(), { key: 'Enter' });
  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith(
      {
        text: 'Café Luna, coffee roasted in Oaxaca. cafeluna.mx',
        fallbackName: 'Untitled brand',
        hasDocuments: false,
      },
      [],
    ),
  );
});

test.each([
  ['cafeluna.mx', 'website', 'https://cafeluna.mx/'],
  ['@cafeluna', 'instagram', 'https://www.instagram.com/cafeluna/'],
])('%s alone is enough', async (typed, kind, url) => {
  const { onSubmit } = open();
  type(typed);
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  expect(await onSubmit.mock.results[0]?.value).toMatchObject({
    ok: true,
    intake: { kind, url, description: null },
  });
});

test('Shift+Enter adds a line instead of starting', () => {
  const { onSubmit } = open();
  type('Café Luna');
  fireEvent.keyDown(box(), { key: 'Enter', shiftKey: true });
  expect(onSubmit).not.toHaveBeenCalled();
});

test('files are enough on their own', async () => {
  const { onSubmit, view } = open();
  const file = new File(['guide'], 'brand-guide.pdf', { type: 'application/pdf' });
  attach(view.container, file);
  expect(screen.getByText('brand-guide.pdf')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
  await waitFor(() => expect(onSubmit.mock.calls[0]?.[1]).toEqual([file]));
  expect(onSubmit.mock.calls[0]?.[0].hasDocuments).toBe(true);
});

test('waiting for Drive keeps Start disabled and does not submit on Enter', () => {
  const { onSubmit } = open({ importing: true });
  type('cafeluna.mx');
  fireEvent.keyDown(box(), { key: 'Enter' });
  expect(
    (screen.getByRole('button', { name: 'Discover my brand' }) as HTMLButtonElement).disabled,
  ).toBe(true);
  expect(onSubmit).not.toHaveBeenCalled();
});

test('a repeated file appears once and removing the queue keeps the link', async () => {
  const { view, onSubmit } = open();
  type('cafeluna.mx');
  const file = new File(['guide'], 'guide.pdf');
  attach(view.container, file);
  attach(view.container, file);
  expect(screen.getAllByText('guide.pdf')).toHaveLength(1);
  attach(view.container, new File(['copy'], 'notes.docx'));
  fireEvent.click(screen.getByRole('button', { name: 'Remove all' }));
  expect(screen.queryByText('guide.pdf')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
  await waitFor(() => expect(onSubmit.mock.calls[0]?.[1]).toEqual([]));
  expect(onSubmit.mock.calls[0]?.[0].text).toBe('cafeluna.mx');
});

test('a finished Drive import is enough on its own', async () => {
  const { onSubmit } = open({ documentCount: 2 });
  expect(screen.getByText('2 files added')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
});

test('nothing given, or a group link, is explained and not sent', () => {
  const { onSubmit } = open();
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
  expect(screen.getByRole('alert').textContent).toContain('Paste a link');
  type('facebook.com/groups/acme');
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
  expect(screen.getByRole('alert').textContent).toContain('Facebook business Page');
  expect(onSubmit).not.toHaveBeenCalled();
});

test('a failed save keeps what was typed', async () => {
  const onSubmit = mock(async () => {
    throw new Error('offline');
  });
  open({ onSubmit });
  type('Café Luna');
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Discover my brand' })).toBeTruthy(),
  );
  expect(box().value).toBe('Café Luna');
});

test('an answer that could not be taken explains itself and stays in the box', async () => {
  open({ onSubmit: async () => ({ ok: false, reason: 'too_long' }) });
  type('Café Luna');
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
  await screen.findByRole('alert');
  expect(box().value).toBe('Café Luna');
});
