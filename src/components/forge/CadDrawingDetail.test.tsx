/**
 * An AutoCAD drawing's sheet: the summary, its sheets, attributes, texts and layers, the plain
 * notice that it cannot be rendered, and every refusal in words. It offers no way to render.
 */

import { afterAll, afterEach, describe, expect, mock, test } from 'bun:test';
import {
  CAD_REFUSALS,
  type CadTemplateView,
  cadParseSchema,
  cadTemplateViewSchema,
  type TemplateSourceSummary,
  templateSourceSummarySchema,
} from '@continuum/contracts';
import example from '../../../packages/contracts/src/media/__fixtures__/cad-parse.example.json';

const BRAND = '22222222-2222-4222-8222-222222222222';
const ASSET = '55555555-5555-4555-8555-555555555555';
const VERSION = '66666666-6666-4666-8666-666666666666';

const parse = cadParseSchema.parse(example);
const VIEW = cadTemplateViewSchema.parse({
  ...parse,
  family: 'autocad',
  assetId: ASSET,
  versionId: VERSION,
  parseState: 'parsed',
  renderable: false,
});
const source = (parseState: string, parseError: string | null = null): TemplateSourceSummary =>
  templateSourceSummarySchema.parse({
    assetId: ASSET,
    brandId: BRAND,
    versionId: VERSION,
    family: 'autocad',
    parseState,
    parseError,
    displayName: 'Example house',
    createdAt: '2026-12-26T00:00:00Z',
  });

let view: CadTemplateView = VIEW;
const fetchCadTemplate = mock(async () => view);
// Process-wide stub: take the real exports first and hand them back after.
const realScene = { ...(await import('@/lib/library/sceneTemplates')) };
mock.module('@/lib/library/sceneTemplates', () => ({ ...realScene, fetchCadTemplate }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { CadDrawingDetail } from './CadDrawingDetail';
import { TEMPLATE_STATUS, templateStatus } from './TemplateCard';

afterEach(() => {
  cleanup();
  fetchCadTemplate.mockClear();
  view = VIEW;
});
afterAll(() => {
  mock.module('@/lib/library/sceneTemplates', () => realScene);
});

const mount = (summary: TemplateSourceSummary) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CadDrawingDetail
        brandId={BRAND}
        source={summary}
        onBack={() => {}}
        onRename={() => {}}
        onRemove={() => {}}
      />
    </QueryClientProvider>,
  );

describe('CadDrawingDetail', () => {
  test('shows the summary and says it cannot be rendered, with no way to try', async () => {
    mount(source('parsed'));
    expect(await screen.findByText('This drawing cannot be rendered yet')).toBeTruthy();
    for (const fact of ['AutoCAD 2018 (AC1032)', 'Millimetres', '1,188 of 1,200', '2026-11-19'])
      expect(screen.getByText(fact)).toBeTruthy();
    expect(screen.getByText('Not read: ACDBASSOCNETWORK (12).')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /render/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /editor/i })).toBeNull();
  });

  test('lists sheets, attributes, texts, layers and missing files', async () => {
    mount(source('parsed'));
    const section = async (name: string) => within(await screen.findByRole('region', { name }));
    expect((await section('Sheets')).getByText('A-101 Ground floor')).toBeTruthy();
    expect((await section('Sheets')).queryByText('Model')).toBeNull();
    expect((await section('Attributes')).getByText('PROJECT')).toBeTruthy();
    expect((await section('Attributes')).getByText('Example house')).toBeTruthy();
    expect((await section('Texts')).getByText('Kitchen')).toBeTruthy();
    const layers = await section('Layers');
    expect(layers.getByText('Furniture')).toBeTruthy();
    expect(layers.getAllByText('Hidden')).toHaveLength(1);
    expect(
      (await section('Files it uses but does not contain')).getByText('romans.shx'),
    ).toBeTruthy();
  });

  test('a drawing whose sheets and header were not read says so', async () => {
    view = {
      ...VIEW,
      outputs: VIEW.outputs.slice(0, 1),
      drawing: {
        ...VIEW.drawing,
        layouts: [],
        objectsUnread: { LAYOUT: 3 },
        units: null,
        headerRefused: 'DWG_BITS',
      },
    };
    mount(source('parsed'));
    expect(await screen.findByText('The sheets of this drawing could not be read.')).toBeTruthy();
    expect(screen.getByText('Not read')).toBeTruthy();
    expect(screen.getByText('Not set in the drawing')).toBeTruthy();
    expect(
      screen.getByText('The units and dates of this drawing could not be read.'),
    ).toBeTruthy();
  });

  test('a damaged drawing says how many objects it lost, a whole one says nothing', async () => {
    const damaged = (objectsDamaged: number) => ({
      ...VIEW,
      drawing: { ...VIEW.drawing, objectsDamaged },
    });
    view = damaged(1);
    mount(source('parsed'));
    expect(await screen.findByText(/^1 object could not be read because/)).toBeTruthy();
    cleanup();
    view = damaged(1500);
    mount(source('parsed'));
    expect(await screen.findByText(/^1,500 objects could not be read because/)).toBeTruthy();
    cleanup();
    view = damaged(0);
    mount(source('parsed'));
    expect(await screen.findByText('1,188 of 1,200')).toBeTruthy();
    expect(screen.queryByText(/file is damaged/)).toBeNull();
  });

  test('a long list waits for the person to ask for the rest', async () => {
    const [text] = VIEW.fields.filter((field) => field.key.startsWith('MTEXT'));
    view = {
      ...VIEW,
      fields: Array.from({ length: 60 }, (_, n) => ({
        ...text!,
        key: `TEXT#${n}.text`,
        default: `Room ${n}`,
      })),
    };
    mount(source('parsed'));
    expect(await screen.findByText('Room 49')).toBeTruthy();
    expect(screen.queryByText('Room 50')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 60' }));
    expect(screen.getByText('Room 59')).toBeTruthy();
  });

  test('every refusal reads as its sentence, and nothing is fetched', () => {
    for (const sentence of Object.values(CAD_REFUSALS)) {
      mount(source('failed', sentence));
      expect(screen.getByRole('alert').textContent).toBe(sentence);
      cleanup();
    }
    mount(source('failed', 'The scene source could not be read.'));
    expect(screen.getByRole('alert').textContent).toBe('The scene source could not be read.');
    expect(fetchCadTemplate).not.toHaveBeenCalled();
  });

  test('waits on the parse', () => {
    mount(source('pending'));
    expect(screen.getByText('Reading the drawing…')).toBeTruthy();
    expect(fetchCadTemplate).not.toHaveBeenCalled();
  });
});

test('a read drawing is "Read only" on its card, never ready to set up', () => {
  const at = (family: string, parseState: string) =>
    templateStatus({ family, parseState, forgeState: null, templateKey: null });
  expect(at('autocad', 'parsed')).toBe('read_only');
  expect(at('autocad', 'pending')).toBe('reading');
  expect(at('autocad', 'failed')).toBe('failed');
  expect(at('after_effects', 'parsed')).toBe('parsed');
  expect(TEMPLATE_STATUS.read_only.group).not.toBe('ready');
});
