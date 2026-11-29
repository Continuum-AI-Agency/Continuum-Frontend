/**
 * FormatPreview: the frame is drawn at the picked format's own aspect, the chip names each format
 * with its size, the badge says where the picture came from, and a file belongs to a format only
 * by its name — never by its position in the job's output list.
 */

import { afterEach, describe, expect, test } from 'bun:test';
import type { ApiRenderOutput } from '@continuum/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import commonEs from '../../../messages/common/es.json';
import commonPt from '../../../messages/common/pt-BR.json';
import forgeEs from '../../../messages/forge/es.json';
import forgePt from '../../../messages/forge/pt-BR.json';
import {
  FormatPreview,
  fileForFormat,
  type PreviewFormat,
  type PreviewFrame,
  previewFormats,
} from './FormatPreview';

afterEach(cleanup);

const COMP = 'Producto individual con descuento';
const FORMATS: PreviewFormat[] = [
  { id: 'wide', label: `${COMP} 16:9`, ratio: '16:9', width: 1920, height: 1080 },
  { id: 'square', label: `${COMP} 1:1`, ratio: '1:1', width: 1080, height: 1080 },
  { id: 'story', label: `${COMP} 9:16`, ratio: '9:16', width: null, height: null },
];

function Harness({
  frame,
  warning,
}: {
  frame: (format: PreviewFormat) => PreviewFrame;
  warning?: (format: PreviewFormat) => string | null;
}) {
  const [value, setValue] = useState('wide');
  return (
    <FormatPreview
      label="Preview"
      formats={FORMATS}
      value={value}
      onValueChange={setValue}
      frame={frame}
      warning={warning}
      wellClassName="h-96"
    />
  );
}

const frameEl = () =>
  document.querySelector('[data-slot="format-preview-frame"]') as HTMLElement | null;
const badge = () => document.querySelector('[data-slot="format-preview-badge"]')?.textContent;

describe('FormatPreview', () => {
  test('draws the frame at each picked format’s aspect, from its size or else its ratio', () => {
    render(<Harness frame={() => ({ mode: 'estimate', node: <svg aria-label="drawing" /> })} />);

    expect(frameEl()?.style.aspectRatio).toBe('1920 / 1080');
    fireEvent.click(screen.getByRole('button', { name: `${COMP} 1:1` }));
    expect(frameEl()?.style.aspectRatio).toBe('1080 / 1080');
    fireEvent.click(screen.getByRole('button', { name: `${COMP} 9:16` }));
    expect(frameEl()?.style.aspectRatio).toBe('9 / 16');
  });

  test('one chip per format, naming its ratio and pixel size', () => {
    render(<Harness frame={() => ({ mode: 'none' })} />);

    const wide = screen.getByRole('button', { name: `${COMP} 16:9` });
    expect(wide.textContent).toBe('16:91920×1080');
    expect(wide.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: `${COMP} 1:1` }).textContent).toBe('1:11080×1080');
    // No measured size: the ratio alone, never an invented one.
    expect(screen.getByRole('button', { name: `${COMP} 9:16` }).textContent).toBe('9:16');
  });

  test('two comps of one ratio and size are told apart by name', () => {
    render(
      <FormatPreview
        label="Preview"
        formats={[
          { id: 'fijo', label: 'Fijo 9:16', ratio: '9:16', width: 1080, height: 1920 },
          { id: 'animado', label: 'Animado 9:16', ratio: '9:16', width: 1080, height: 1920 },
        ]}
        value="fijo"
        onValueChange={() => undefined}
        frame={() => ({ mode: 'none' })}
      />,
    );

    expect(screen.getByRole('button', { name: 'Fijo 9:16' }).textContent).toBe('9:16Fijo 9:16');
    expect(screen.getByRole('button', { name: 'Animado 9:16' }).textContent).toBe(
      '9:16Animado 9:16',
    );
  });

  test('the badge says estimate, rendered with its age, or rendered before the latest edits', () => {
    const at = new Date(Date.now() - 2 * 3_600_000).toISOString();
    const { rerender } = render(<Harness frame={() => ({ mode: 'estimate', node: null })} />);
    expect(badge()).toBe('Estimate · wireframe');
    expect(
      screen.getByText(
        'Positions come from your file; text size, line breaks and fonts are estimates.',
      ),
    ).toBeTruthy();

    rerender(<Harness frame={() => ({ mode: 'rendered', at, node: <img alt="file" /> })} />);
    expect(badge()).toBe('Rendered · 2h ago');

    rerender(
      <Harness frame={() => ({ mode: 'rendered', at, stale: true, node: <img alt="file" /> })} />,
    );
    expect(badge()).toBe('Rendered · before latest edits');

    rerender(<Harness frame={() => ({ mode: 'none' })} />);
    expect(screen.getByText('No measured layout for this format')).toBeTruthy();
  });

  test('a format with both shows the render first and switches to the estimate', () => {
    const at = new Date().toISOString();
    render(
      <Harness
        frame={() => ({
          mode: 'rendered',
          at,
          node: <img alt="file" />,
          estimate: <svg aria-label="drawing" />,
        })}
      />,
    );

    expect(screen.getByAltText('file')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Estimate' }));
    expect(screen.queryByAltText('file')).toBeNull();
    expect(screen.getByLabelText('drawing')).toBeTruthy();
    expect(badge()).toBe('Estimate · wireframe');
  });

  test('a render with edits since shows the repaint first, names what it is based on, and switches back', () => {
    const at = new Date(Date.now() - 2 * 86_400_000).toISOString();
    render(
      <Harness
        frame={() => ({
          mode: 'rendered',
          at,
          stale: true,
          node: <img alt="file" />,
          preview: {
            mode: 'preview',
            at,
            basedOn: 'Row 2',
            node: <svg aria-label="repaint" />,
            notes: ['stand-in font'],
          },
        })}
        warning={() => 'Not previewed: Key color'}
      />,
    );

    expect(screen.getByLabelText('repaint')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Picture' })).toBeTruthy();
    expect(badge()).toBe('Preview');
    expect(screen.getByText("Based on 'Row 2' render · 2d ago · stand-in font")).toBeTruthy();
    // The problem has its own line; the caption naming the backdrop is never pushed out.
    expect(screen.getByText('Not previewed: Key color')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Rendered' }));
    expect(screen.getByAltText('file')).toBeTruthy();
    expect(badge()).toBe('Rendered · before latest edits');
    expect(screen.queryByRole('button', { name: 'Estimate' })).toBeNull();
  });

  test('a repaint with no render of this row behind it has nothing to switch to', () => {
    render(
      <Harness
        frame={() => ({
          mode: 'preview',
          at: new Date().toISOString(),
          basedOn: 'Launch',
          node: <svg aria-label="repaint" />,
        })}
      />,
    );

    expect(badge()).toBe('Preview');
    expect(screen.getByText("Based on 'Launch' render · just now")).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Picture' })).toBeNull();
  });
});

// No `outputId` key by default: a job written before stamping, matched by name.
const output = (fileName: string, outputId?: string | null): ApiRenderOutput => ({
  id: fileName,
  ...(outputId === undefined ? {} : { outputId }),
  kind: 'image',
  fileName,
  mimeType: 'image/jpeg',
  url: `https://cdn.test/${fileName}`,
  width: null,
  height: null,
  assetId: null,
  versionId: null,
});

// The real template-133 names, in the order one prod job returned them.
const OUTPUTS = [
  output('Producto_individual_con_descuento_9_16_ooqxxwb.jpg'),
  output('Producto_individual_con_descuento_1_1_1mjxxwb.jpg'),
  output('Producto_individual_con_descuento_16_9_9w5xxwa.jpg'),
];

describe('fileForFormat', () => {
  test('a file the Backend stamped is its stamped output, whatever its name reads as', () => {
    // An opaque PSD name no format answers, and a name that reads as the wrong ratio.
    const stamped = [output('_ab12cd.jpg', 'square'), output('Promo_9_16_x.jpg', 'wide')];
    expect(fileForFormat(stamped, FORMATS, 'square')?.fileName).toBe('_ab12cd.jpg');
    expect(fileForFormat(stamped, FORMATS, 'wide')?.fileName).toBe('Promo_9_16_x.jpg');
    expect(fileForFormat(stamped, FORMATS, 'story')).toBeNull();
    // A stamp the template no longer names, or a null one, is no file — never re-guessed by name.
    expect(fileForFormat([output('Promo_9_16_x.jpg', 'gone')], FORMATS, 'story')).toBeNull();
    expect(fileForFormat([output('Promo_9_16_x.jpg', null)], FORMATS, 'story')).toBeNull();
  });

  test('finds each format’s file by name, whatever order the job listed them in', () => {
    const formats = previewFormats({ ratios: ['16:9', '1:1', '9:16'] });
    expect(fileForFormat(OUTPUTS, formats, '1:1')?.fileName).toBe(
      'Producto_individual_con_descuento_1_1_1mjxxwb.jpg',
    );
    expect(fileForFormat(OUTPUTS, formats, '16:9')?.fileName).toBe(
      'Producto_individual_con_descuento_16_9_9w5xxwa.jpg',
    );
  });

  test('a format no file answers has no file — never the first one', () => {
    const formats = previewFormats({ ratios: ['4:5'] });
    expect(fileForFormat(OUTPUTS, formats, '4:5')).toBeNull();
  });
});

describe('previewFormats', () => {
  test('contract outputs first, then the parse, then the bare ratios', () => {
    expect(
      previewFormats({
        outputs: [
          {
            id: 'square',
            label: 'Square',
            ratio: '1:1',
            comp: { name: 'Square', width: 1080, height: 1080 },
          },
        ],
        parse: { ratios: [{ ratio: '9:16', width: 1080, height: 1920, comps: ['Story'] }] },
        ratios: ['16:9'],
      }).map(({ id, width }) => [id, width]),
    ).toEqual([['square', 1080]]);

    expect(
      previewFormats({
        outputs: [],
        parse: { ratios: [{ ratio: '9:16', width: 1080, height: 1920, comps: ['Story'] }] },
        ratios: ['16:9'],
      }).map(({ id, label, height }) => [id, label, height]),
    ).toEqual([['Story', 'Story', 1920]]);

    expect(previewFormats({ outputs: [], parse: null, ratios: ['16:9'] })).toEqual([
      { id: '16:9', label: '16:9', ratio: '16:9', width: null, height: null },
    ]);
  });
});

describe('FormatPreview locale-independent frame states', () => {
  for (const entry of [
    {
      locale: 'pt-BR' as const,
      messages: { common: commonPt, forge: forgePt },
      none: 'Sem layout medido para este formato',
      estimate: 'Estimativa · estrutura',
    },
    {
      locale: 'es' as const,
      messages: { common: commonEs, forge: forgeEs },
      none: 'Sin diseño medido para este formato',
      estimate: 'Estimación · estructura',
    },
  ]) {
    test(`${entry.locale}: localizes chrome while keeping canonical modes and source names`, () => {
      const wrap = (frame: (format: PreviewFormat) => PreviewFrame) => (
        <NextIntlClientProvider locale={entry.locale} timeZone="UTC" messages={entry.messages}>
          <Harness frame={frame} />
        </NextIntlClientProvider>
      );
      const view = render(wrap(() => ({ mode: 'none' })));
      expect(screen.getByText(entry.none)).toBeTruthy();
      expect(screen.getByRole('button', { name: `${COMP} 16:9` })).toBeTruthy();
      view.rerender(wrap(() => ({ mode: 'estimate', node: <svg aria-label="source geometry" /> })));
      expect(screen.getByText(entry.estimate)).toBeTruthy();
      expect(screen.getByLabelText('source geometry')).toBeTruthy();
    });
  }
});
