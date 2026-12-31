/**
 * «Subir fuentes» from a refused render (cq B61): the render's own upload, open to every brand
 * member, scoped to the template being rendered. The editors' upload stays the fallback for a
 * Backend that does not have the render's route yet, and only there can a role be refused.
 */

import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) },
  }),
}));

import { uploadTemplateFontFiles } from './templateSources';

const BRAND = '22222222-2222-4222-8222-222222222222';
const BINDING = '33333333-3333-4333-8333-333333333333';

/** A one-table TrueType file whose only table is `name` (Windows, UTF-16BE). */
function fontFile(fileName: string, postScriptName: string): File {
  const names = [
    { nameId: 1, text: 'Acme Display' },
    { nameId: 2, text: 'Bold' },
    { nameId: 6, text: postScriptName },
  ].map((name) => ({
    nameId: name.nameId,
    text: new Uint8Array(Buffer.from(name.text, 'utf16le').swap16()),
  }));
  const nameHeader = 6 + names.length * 12;
  const nameLength = nameHeader + names.reduce((sum, name) => sum + name.text.length, 0);
  const bytes = new Uint8Array(12 + 16 + nameLength);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 1);
  view.setUint32(12, 0x6e616d65);
  view.setUint32(12 + 8, 28);
  view.setUint32(12 + 12, nameLength);
  view.setUint16(28 + 2, names.length);
  view.setUint16(28 + 4, nameHeader);
  let offset = 0;
  names.forEach((name, i) => {
    const at = 28 + 6 + i * 12;
    view.setUint16(at, 3);
    view.setUint16(at + 2, 1);
    view.setUint16(at + 4, 0x409);
    view.setUint16(at + 6, name.nameId);
    view.setUint16(at + 8, name.text.length);
    view.setUint16(at + 10, offset);
    bytes.set(name.text, 28 + nameHeader + offset);
    offset += name.text.length;
  });
  return new File([bytes], fileName, { type: 'font/ttf' });
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type Sent = { path: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let answer: (path: string) => Response;

beforeEach(() => {
  sent = [];
  spyOn(globalThis, 'fetch').mockImplementation((async (url: string, init?: RequestInit) => {
    const path = new URL(String(url), 'http://api.test').pathname;
    sent.push({ path, body: JSON.parse(String(init?.body ?? '{}')) });
    return answer(path);
  }) as typeof fetch);
});
afterEach(() => {
  mock.restore();
});

const stored = { family: 'AcmeDisplay-Bold', format: 'truetype', bytes: 120 };

describe('uploadTemplateFontFiles from a render', () => {
  test('goes to the render’s own upload, scoped to the template, under the PostScript name', async () => {
    answer = () => json(200, stored);
    const result = await uploadTemplateFontFiles(
      BRAND,
      [fontFile('a1b2.ttf', 'AcmeDisplay-Bold')],
      {
        templateKey: '331',
        bindingId: BINDING,
      },
    );
    expect(result).toEqual({ stored: ['AcmeDisplay-Bold'], refused: [] });
    expect(sent.map((call) => call.path)).toEqual(['/api/ai-studio/renders/fonts']);
    expect(sent[0]?.body).toMatchObject({
      brandId: BRAND,
      templateKey: '331',
      bindingId: BINDING,
      family: 'AcmeDisplay-Bold',
    });
    expect(typeof sent[0]?.body.base64).toBe('string');
  });

  test('a face the template does not miss is refused per file, not as a role', async () => {
    answer = () =>
      json(403, { error: 'render_font_not_missing', detail: 'This template is not missing it.' });
    const result = await uploadTemplateFontFiles(BRAND, [fontFile('x.ttf', 'OtherFace-Bold')], {
      templateKey: '331',
    });
    expect(result).toEqual({ stored: [], refused: ['x.ttf (This template is not missing it.)'] });
    expect(sent[0]?.body).not.toHaveProperty('bindingId');
  });

  test('a Backend without the render route falls back to the editors’ upload, once', async () => {
    answer = (path) =>
      path === '/api/ai-studio/renders/fonts'
        ? json(404, { message: 'Route not found', error: 'Not Found', statusCode: 404 })
        : json(403, { error: 'Brand edit access required' });
    const result = await uploadTemplateFontFiles(
      BRAND,
      [fontFile('a.ttf', 'AcmeDisplay-Bold'), fontFile('b.ttf', 'AcmeDisplay-Italic')],
      { templateKey: '331' },
    );
    expect(sent.map((call) => call.path)).toEqual([
      '/api/ai-studio/renders/fonts',
      '/brand-knowledge/fonts',
      '/brand-knowledge/fonts',
    ]);
    expect(result.forbidden).toBe(true);
    expect(result.stored).toEqual([]);
  });

  test('a template that is not found is said, not sent to the editors’ upload', async () => {
    answer = () => json(404, { error: 'template_not_found', detail: 'No such template.' });
    const result = await uploadTemplateFontFiles(BRAND, [fontFile('a.ttf', 'AcmeDisplay-Bold')], {
      templateKey: '331',
    });
    expect(sent.map((call) => call.path)).toEqual(['/api/ai-studio/renders/fonts']);
    expect(result).toEqual({ stored: [], refused: ['a.ttf (No such template.)'] });
  });

  test('without a render, the brand settings’ upload is used', async () => {
    answer = () => json(200, stored);
    const result = await uploadTemplateFontFiles(BRAND, [fontFile('a.ttf', 'AcmeDisplay-Bold')]);
    expect(result.stored).toEqual(['AcmeDisplay-Bold']);
    expect(sent.map((call) => call.path)).toEqual(['/brand-knowledge/fonts']);
    expect(sent[0]?.body).toMatchObject({ brand_id: BRAND, family: 'AcmeDisplay-Bold' });
  });
});
