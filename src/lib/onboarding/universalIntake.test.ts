import { describe, expect, it } from 'bun:test';
import { addToIntake, buildUniversalIntake, intakeForCandidate } from './universalIntake';

const build = (text: string, more: { brandName?: string; hasDocuments?: boolean } = {}) =>
  buildUniversalIntake({ text, fallbackName: 'My brand', ...more });

const intakeOf = (result: ReturnType<typeof build>) => {
  if (!result.ok) throw new Error(result.reason);
  return result.intake;
};

describe('buildUniversalIntake', () => {
  it('reads a bare website and names the draft after it', () => {
    expect(build('acme-solar.com')).toEqual({
      ok: true,
      intake: {
        kind: 'website',
        brand_name: 'Acme solar',
        url: 'https://acme-solar.com/',
        description: null,
      },
      nameIsGuess: true,
      unusedLinks: [],
    });
  });

  it('takes a name on its own', () => {
    const intake = intakeOf(build('Café Luna'));
    expect(intake).toMatchObject({ kind: 'description', brand_name: 'Café Luna', url: null });
    expect(intake.description).toBe('Café Luna');
  });

  it('keeps a description that names no business and uses the fallback name', () => {
    const intake = intakeOf(build('We roast coffee in Oaxaca, and we ship it to restaurants.'));
    expect(intake.kind).toBe('description');
    expect(intake.brand_name).toBe('My brand');
  });

  it('leads with the website, keeps the profile as reference and the words as description', () => {
    const text = 'Somos una panadería. @pan.demo y también www.pandemo.com.mx, gracias';
    const intake = intakeOf(build(text));
    expect(intake).toMatchObject({
      kind: 'website',
      url: 'https://www.pandemo.com.mx/',
      reference_url: 'https://www.instagram.com/pan.demo/',
      description: 'Somos una panadería. y también gracias',
    });
  });

  it('keeps a site, both social profiles and extra public links through edits', () => {
    const first = intakeOf(build('acme.com @acme facebook.com/acme'));
    expect(first.source_urls).toEqual(['https://www.facebook.com/acme']);
    const result = addToIntake(first, {
      text: 'https://www.tiktok.com/@acme acme.com/menu acme.com/news acme.com/more @acme',
      fallbackName: 'Acme',
    });
    expect(intakeOf(result).source_urls).toHaveLength(4);
    expect(result.ok && result.unusedLinks).toEqual(['https://acme.com/more']);
  });

  it('does not take a technology or an email in a sentence for a website', () => {
    const intake = intakeOf(build('We teach Node.js to beginners. Write to hola@acme.com today'));
    expect(intake).toMatchObject({ kind: 'description', url: null });
  });

  it('files alone are enough, and a link beside them leads', () => {
    expect(intakeOf(build('', { hasDocuments: true })).kind).toBe('documents');
    expect(intakeOf(build('acme.com', { hasDocuments: true })).kind).toBe('website');
  });

  it('a name the customer gave is not a guess', () => {
    const result = build('acme.com', { brandName: 'Acme Solar MX' });
    expect(result.ok && [result.intake.brand_name, result.nameIsGuess]).toEqual([
      'Acme Solar MX',
      false,
    ]);
  });

  it('refuses nothing, a post link and an oversized text by name', () => {
    expect(build('  ')).toEqual({ ok: false, reason: 'empty' });
    expect(build('https://www.instagram.com/p/abc123/')).toEqual({
      ok: false,
      reason: 'unsupported_social',
    });
    expect(build('a'.repeat(8001))).toEqual({ ok: false, reason: 'too_long' });
  });
});

describe('addToIntake', () => {
  it('keeps the first link when a website is added to a profile', () => {
    const first = intakeOf(build('@acme'));
    const intake = intakeOf(addToIntake(first, { text: 'acme.com', fallbackName: 'My brand' }));
    expect(intake).toMatchObject({
      kind: 'website',
      url: 'https://acme.com/',
      reference_url: 'https://www.instagram.com/acme/',
      brand_name: first.brand_name,
    });
  });

  it('adding nothing is refused rather than run again', () => {
    const first = intakeOf(build('acme.com'));
    expect(addToIntake(first, { text: ' ', fallbackName: 'My brand' })).toEqual({
      ok: false,
      reason: 'empty',
    });
  });
});

describe('intakeForCandidate', () => {
  it('drops the link of the business that was not picked', () => {
    const intake = intakeOf(build('luna.com @lunabar facebook.com/luna'));
    const chosen = intakeForCandidate(intake, {
      id: 'c2',
      name: 'Luna Bar',
      url: 'https://www.instagram.com/lunabar/',
      image_url: null,
      source_id: 's2',
    });
    expect(chosen).toMatchObject({
      kind: 'instagram',
      brand_name: 'Luna Bar',
      url: 'https://www.instagram.com/lunabar/',
    });
    expect(chosen.reference_url).toBeUndefined();
    expect(chosen.source_urls).toBeUndefined();
  });
});
