import { describe, expect, test } from 'bun:test';
import { cadParseSchema } from '@continuum/contracts';
import example from '../../../packages/contracts/src/media/__fixtures__/cad-parse.example.json';
import { cadLayers, cadPaperSize, cadReleaseName, cadSummary, cadTexts } from './cadDrawing';

const parse = cadParseSchema.parse(example);

describe('cadSummary', () => {
  test('says what the file is and how much of it was read', () => {
    expect(cadSummary(parse.drawing)).toMatchObject({
      release: 'AutoCAD 2018 (AC1032)',
      units: 'mm',
      layerCount: 2,
      objects: 1200,
      objectsRead: 1188,
      unread: [{ type: 'ACDBASSOCNETWORK', count: 12 }],
    });
  });

  test('counts sheets, not the model tab', () => {
    expect(cadSummary(parse.drawing).sheets?.map((sheet) => sheet.name)).toEqual([
      'A-101 Ground floor',
      'A-102 First floor',
    ]);
    const modelOnly = { ...parse.drawing, layouts: parse.drawing.layouts.slice(0, 1) };
    expect(cadSummary(modelOnly).sheets).toEqual([]);
  });

  test('sheets that were not read are unknown, never none', () => {
    const drawing = { ...parse.drawing, layouts: [], objectsUnread: { LINE: 2, LAYOUT: 3 } };
    expect(cadSummary(drawing).sheets).toBeNull();
    expect(cadSummary(drawing).unread.map((entry) => entry.type)).toEqual(['LAYOUT', 'LINE']);
  });

  test('a drawing that names no tabs has no sheets, unless damage hid them', () => {
    const drawing = { ...parse.drawing, layouts: [], objectsUnread: {} };
    expect(cadSummary({ ...drawing, release: 'AC1009' }).sheets).toEqual([]);
    expect(cadSummary({ ...drawing, objectsDamaged: 1 }).sheets).toBeNull();
  });

  test('counts what damage hid, and none when the parser does not say', () => {
    expect(cadSummary({ ...parse.drawing, objectsDamaged: 4 }).objectsDamaged).toBe(4);
    expect(cadSummary({ ...parse.drawing, objectsDamaged: undefined }).objectsDamaged).toBe(0);
  });

  test('an R12 DXF is named as AutoCAD names it', () => {
    expect(cadReleaseName('AC1009')).toBe('AutoCAD R12 (AC1009)');
  });

  test('a release we do not know keeps its code', () => {
    expect(cadReleaseName('AC1099')).toBe('AC1099');
  });
});

describe('cadTexts', () => {
  test('splits tagged attributes from loose texts and leaves layers out', () => {
    const { attributes, texts } = cadTexts(parse.fields);
    expect(attributes.map(({ block, tag, value }) => [block, tag, value])).toEqual([
      ['TITLE_BLOCK', 'PROJECT', 'Example house'],
      ['TITLE_BLOCK', 'SCALE', '1:50'],
    ]);
    expect(texts.map((text) => text.value)).toEqual([
      'General notes\nAll dimensions in millimetres.',
      'Kitchen',
    ]);
  });

  test('a block name may hold a # of its own', () => {
    const [field] = parse.fields;
    const target = { ...field!.target, node: 'DOOR#2#1F' };
    expect(cadTexts([{ ...field!, target }]).attributes[0]?.block).toBe('DOOR#2');
  });
});

test('cadLayers marks a hidden layer, and one whose field was cut as unknown', () => {
  expect(cadLayers(parse)).toEqual([
    { name: 'Walls', visible: true },
    { name: 'Furniture', visible: false },
  ]);
  expect(cadLayers({ drawing: parse.drawing, fields: [] })[0]).toEqual({
    name: 'Walls',
    visible: null,
  });
});

test('cadPaperSize is empty for a sheet without one', () => {
  const [model, sheet] = parse.drawing.layouts;
  expect(cadPaperSize(sheet!)).toBe('841 × 594');
  expect(cadPaperSize(model!)).toBeNull();
  expect(cadPaperSize({ ...sheet!, paperMillimetres: [null, null] })).toBeNull();
  expect(cadPaperSize({ ...sheet!, paperMillimetres: null })).toBeNull();
});
