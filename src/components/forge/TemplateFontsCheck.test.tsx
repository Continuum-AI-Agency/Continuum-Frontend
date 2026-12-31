/**
 * The Fonts row of a template's Checks, opened (cq B61, mockup «fuente faltante» A): every face
 * with its layers and whether the render engine holds it, and — when one is missing — the sentence
 * the render refusal says with «Subir fuentes» and «Aceptar reemplazo». Accepting opens the chooser
 * of a face we hold, or says the render asks when we hold nothing close. The row says when it was
 * checked.
 */

import { afterEach, describe, expect, mock, test } from 'bun:test';
import type { TemplateFontReadiness } from '@continuum/contracts';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { TemplateFontsCheck } from './TemplateFontsCheck';

afterEach(cleanup);

const NOW = Date.parse('2026-12-30T12:00:00Z');
const MISSING: TemplateFontReadiness = {
  fonts: [
    { family: 'Acme Display Bold', layers: 3, held: false },
    { family: 'Northwind Serif Italic', layers: 1, held: false },
    { family: 'Inter Regular', layers: 4, held: true, via: 'direct' },
  ],
  missing: 2,
  parseState: 'parsed',
};

function setup(
  over: Partial<Parameters<typeof TemplateFontsCheck>[0]> & {
    readiness?: TemplateFontReadiness;
  } = {},
) {
  const onUpload = mock(() => undefined);
  render(
    <TemplateFontsCheck
      readiness={MISSING}
      checkedAt={NOW - 2 * 60_000}
      busy={false}
      onUpload={onUpload}
      substitutions={null}
      now={NOW}
      {...over}
    />,
  );
  return { onUpload };
}

function faceRow(family: string): HTMLElement {
  const row = within(screen.getByRole('list', { name: 'Typefaces' }))
    .getAllByRole('listitem')
    .find((item) => item.textContent?.startsWith(family));
  if (!row) throw new Error(`no row for ${family}`);
  return row;
}

describe('TemplateFontsCheck', () => {
  test('lists every face with its layers and whether the render engine holds it', () => {
    setup();
    expect(faceRow('Acme Display Bold').textContent).toBe('Acme Display Bold3 layersMissing');
    expect(faceRow('Northwind Serif Italic').textContent).toBe(
      'Northwind Serif Italic1 layerMissing',
    );
    expect(faceRow('Inter Regular').textContent).toBe('Inter Regular4 layersReady');
  });

  test('a missing face gets the refusal’s sentence and both ways past it', () => {
    const { onUpload } = setup();
    const box = screen.getByRole('status');
    expect(box.textContent).toContain(
      '2 fonts this template uses aren’t available to the render engine: Acme Display Bold, Northwind Serif Italic. Upload them in Library → Typography, or accept rendering with replacement fonts.',
    );
    fireEvent.click(within(box).getByRole('button', { name: 'Upload fonts' }));
    expect(onUpload).toHaveBeenCalledTimes(1);
    expect(within(box).getByRole('button', { name: 'Accept replacement' })).toBeTruthy();
  });

  test('Accept replacement opens the chooser of a face we hold, and closes it again', () => {
    setup({ substitutions: <div>replacement chooser</div> });
    expect(screen.queryByText('replacement chooser')).toBeNull();
    const accept = screen.getByRole('button', { name: 'Accept replacement' });
    fireEvent.click(accept);
    expect(screen.getByText('replacement chooser')).toBeTruthy();
    expect(accept.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(accept);
    expect(screen.queryByText('replacement chooser')).toBeNull();
  });

  test('with nothing close to choose, accepting says the render asks for it', () => {
    setup({ substitutions: null });
    fireEvent.click(screen.getByRole('button', { name: 'Accept replacement' }));
    expect(screen.getByRole('note').textContent).toContain(
      'When you render, tick “I accept rendering with replacement fonts”',
    );
  });

  test('says when the faces were checked, and that an upload checks them again', () => {
    setup();
    expect(
      screen.getByText(
        'Checked when the template opened · 2m ago. Uploading a font checks them again.',
      ),
    ).toBeTruthy();
  });

  test('every face held: no warning, no ways past, and a substitution says what stands in', () => {
    setup({
      readiness: {
        fonts: [
          { family: 'Inter Regular', layers: 4, held: true },
          {
            family: 'Acme Display Bold',
            layers: 2,
            held: true,
            via: 'substitute',
            substitutedBy: {
              fontId: '11111111-1111-4111-8111-111111111111',
              family: 'Inter Bold',
            },
          },
        ],
        missing: 0,
        parseState: 'parsed',
      },
      // A standing replacement stays changeable without asking.
      substitutions: <div>replacement chooser</div>,
    });
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upload fonts' })).toBeNull();
    expect(faceRow('Acme Display Bold').textContent).toBe(
      'Acme Display Bold2 layersReplaced by Inter Bold',
    );
    expect(screen.getByText('replacement chooser')).toBeTruthy();
  });

  test('busy disables both ways while a font is being added', () => {
    setup({ busy: true });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Upload fonts' }).disabled).toBe(
      true,
    );
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Accept replacement' }).disabled,
    ).toBe(true);
  });
});
