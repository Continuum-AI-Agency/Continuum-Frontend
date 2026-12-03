import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { brandGuidelinesSchema, parseBrandMd } from '@continuum/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { ApiError } from '@/lib/api/errors';

// The editor's stale-write contract: every save carries the version the doc was read at, the
// next save carries the version the last one returned, and a conflict keeps the user's draft.

const saveBrandMd = mock(
  async (_brandId: string, brandMd: string, _version?: string | null): Promise<unknown> => ({
    brand_md: brandMd,
    brand_md_is_edited: true,
    brand_tokens: null,
    version: 'v2',
  }),
);
const refresh = mock();
const show = mock();

mock.module('@/lib/api/brandBook.client', () => ({ saveBrandMd, resetBrandMd: mock() }));
const navigation = await import('next/navigation');
mock.module('next/navigation', () => ({ ...navigation, useRouter: () => ({ refresh }) }));
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));

const { BrandMdEditor } = await import('./BrandMdEditor');
const { BrandMdDirtyProvider } = await import('./BrandMdDirtyContext');
const { resolveEditedStrategy, withEditedGuidelines } = await import('./brandBookIdentity');

// Prose only, so the editor opens on the raw document.
const DOC = 'Acme sells bikes.';

function editAndSave(text: string) {
  fireEvent.change(screen.getByLabelText('brand.md editor'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
}

describe('BrandMdEditor saves', () => {
  beforeEach(() => {
    for (const fn of [saveBrandMd, refresh, show]) fn.mockClear();
    render(
      <BrandMdDirtyProvider>
        <BrandMdEditor
          brandId="brand-1"
          initialBrandMd={DOC}
          isEdited={false}
          version="v1"
          canEdit
        />
      </BrandMdDirtyProvider>,
    );
  });
  afterEach(cleanup);

  it('sends the version it was read at, then the version the save returned', async () => {
    editAndSave('Acme rents bikes in Cali.');
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(saveBrandMd.mock.calls[0]).toEqual(['brand-1', 'Acme rents bikes in Cali.', 'v1']);

    editAndSave('Acme rents bikes in Cali and Bogotá.');
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(saveBrandMd.mock.calls[1]?.[2]).toBe('v2');
  });

  it('keeps the draft and explains a conflict instead of refreshing it away', async () => {
    saveBrandMd.mockImplementationOnce(async () => {
      throw new ApiError('stale', 409);
    });
    editAndSave('Acme rents bikes in Cali.');

    await waitFor(() => expect(show).toHaveBeenCalledTimes(1));
    expect(show.mock.calls[0]?.[0]).toMatchObject({
      variant: 'error',
      description: expect.stringContaining('changed somewhere else'),
    });
    expect(refresh).not.toHaveBeenCalled();
    expect((screen.getByLabelText('brand.md editor') as HTMLTextAreaElement).value).toBe(
      'Acme rents bikes in Cali.',
    );
  });
});

// The Brand Brain's Voice lists, saved through the editor and read back the way Settings and
// agents read them (brand 78a7a5fa reported "Voz → Hacer" and "Nunca digas" as unsaved).
const BRAIN_DOC = [
  '---',
  'schema_version: 1',
  'brand_name: Acme',
  'logo:',
  '  storage_path: brand-1/branding/logo.png',
  '  treatment_default: logo',
  'voice:',
  '  banned_words:',
  '    - synergy',
  '---',
  '## Voice',
  'Tone: plain',
  'Do: derived one; derived two',
  'Banned words: synergy',
  '',
].join('\n');

const RULES = Array.from({ length: 15 }, (_, i) => `Regla ${i + 1}: "tú"; nunca "usted"`);

describe('BrandMdEditor saves the Voice lists', () => {
  beforeEach(() => {
    for (const fn of [saveBrandMd, refresh, show]) fn.mockClear();
    render(
      <BrandMdDirtyProvider>
        <BrandMdEditor brandId="brand-1" initialBrandMd={BRAIN_DOC} isEdited version="v1" canEdit />
      </BrandMdDirtyProvider>,
    );
  });
  afterEach(cleanup);

  const saveAndRead = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveBrandMd).toHaveBeenCalledTimes(1));
    const sent = String(saveBrandMd.mock.calls[0]?.[1]);
    return { sent, edited: resolveEditedStrategy(sent, true) };
  };

  it('saves both lists in order and leaves the logo as it was', async () => {
    fireEvent.change(screen.getByLabelText('Do'), { target: { value: RULES.join('\n') } });
    fireEvent.change(screen.getByLabelText("Don't"), { target: { value: 'hype\nslang' } });
    const { sent, edited } = await saveAndRead();

    const expected = RULES.map((rule) => rule.replaceAll(';', ','));
    expect(edited.dos).toEqual(expected);
    expect(edited.donts).toEqual(['hype', 'slang']);
    expect(parseBrandMd(sent).tokens?.logo).toEqual({
      storage_path: 'brand-1/branding/logo.png',
      treatment_default: 'logo',
    });
    // After the reload the editor opens on what was saved.
    cleanup();
    render(
      <BrandMdDirtyProvider>
        <BrandMdEditor brandId="brand-1" initialBrandMd={sent} isEdited version="v2" canEdit />
      </BrandMdDirtyProvider>,
    );
    expect((screen.getByLabelText('Do') as HTMLTextAreaElement).value).toBe(expected.join('\n'));
  });

  it('saves a cleared Do list as empty, and the rules card shows it empty', async () => {
    fireEvent.change(screen.getByLabelText('Do'), { target: { value: '' } });
    const { edited } = await saveAndRead();
    expect(edited.dos).toEqual([]);
    const report = brandGuidelinesSchema.parse({
      voice_rules: { dos: ['derived one'] },
      messaging_guardrails: {},
    });
    expect(withEditedGuidelines(report, edited)?.voice_rules.dos).toEqual([]);
  });

  it('a banned word added under Never say reaches the rules card', async () => {
    fireEvent.change(screen.getByLabelText('Banned words'), { target: { value: 'imperdible' } });
    fireEvent.keyDown(screen.getByLabelText('Banned words'), { key: 'Enter' });
    const { edited } = await saveAndRead();
    expect(edited.bannedWords).toEqual(['synergy', 'imperdible']);
  });
});
