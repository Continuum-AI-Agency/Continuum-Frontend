/**
 * The two ways past a render refused for faces (cq B61, mockup «fuente faltante» B): the faces by
 * name, «Subir fuentes» handing the chosen files on, and the replacement tick — never pre-ticked.
 */

import { afterEach, describe, expect, mock, test } from 'bun:test';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { MissingFontsChoices } from './MissingFontsChoices';

afterEach(cleanup);

const FACES = ['Acme Display Bold', 'Northwind Serif Italic'];

function setup(over: Partial<Parameters<typeof MissingFontsChoices>[0]> = {}) {
  const onUpload = mock((_files: File[]) => undefined);
  const onAcceptedChange = mock((_on: boolean) => undefined);
  render(
    <MissingFontsChoices
      missing={FACES}
      accepted={false}
      onAcceptedChange={onAcceptedChange}
      onUpload={onUpload}
      {...over}
    />,
  );
  return { onUpload, onAcceptedChange, block: screen.getByRole('region') };
}

describe('MissingFontsChoices', () => {
  test('names how many faces are missing and which, verbatim', () => {
    const { block } = setup();
    expect(within(block).getByRole('heading', { name: '2 fonts are missing' })).toBeTruthy();
    expect(within(block).getByText('Acme Display Bold, Northwind Serif Italic')).toBeTruthy();
    expect(within(block).getByText('Upload the fonts')).toBeTruthy();
    expect(within(block).getByText('Render with a replacement')).toBeTruthy();
  });

  test('one face reads in the singular', () => {
    const { block } = setup({ missing: ['Acme Display Bold'] });
    expect(within(block).getByRole('heading', { name: '1 font is missing' })).toBeTruthy();
  });

  test('a refusal that named no face still offers both ways', () => {
    const { block } = setup({ missing: [] });
    expect(within(block).getByRole('heading', { name: 'Fonts are missing' })).toBeTruthy();
    expect(within(block).getByRole('button', { name: 'Upload fonts' })).toBeTruthy();
    expect(within(block).getByRole('checkbox')).toBeTruthy();
  });

  test('Upload fonts hands the chosen .ttf/.otf files on, and only when some were chosen', () => {
    const { onUpload, block } = setup();
    const input = within(block).getByLabelText<HTMLInputElement>('Font files');
    expect(input.type).toBe('file');
    expect(input.accept).toBe('.ttf,.otf');
    expect(input.multiple).toBe(true);
    const face = new File([new Uint8Array([0, 1, 0, 0])], 'acme.ttf', { type: 'font/ttf' });
    fireEvent.change(input, { target: { files: [face] } });
    expect(onUpload).toHaveBeenCalledTimes(1);
    expect(onUpload).toHaveBeenCalledWith([face]);
    fireEvent.change(input, { target: { files: [] } });
    expect(onUpload).toHaveBeenCalledTimes(1);
  });

  test('the replacement is never pre-ticked, and ticking it says so', () => {
    const { onAcceptedChange, block } = setup();
    const tick = within(block).getByRole('checkbox');
    expect(tick.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(within(block).getByText('I accept rendering with replacement fonts'));
    expect(onAcceptedChange).toHaveBeenCalledWith(true);
  });

  test('an accepted replacement shows ticked; uploading or a running render disables the choices', () => {
    cleanup();
    const { block } = setup({ accepted: true, uploading: true });
    expect(within(block).getByRole('checkbox').getAttribute('aria-checked')).toBe('true');
    expect(
      within(block).getByRole<HTMLButtonElement>('button', { name: 'Upload fonts' }).disabled,
    ).toBe(true);
    cleanup();
    const disabled = setup({ disabled: true }).block;
    expect(within(disabled).getByRole('checkbox').getAttribute('aria-disabled')).toBe('true');
  });
});
