import { describe, expect, it } from 'bun:test';
import { brandSegmentOfTitle, isLikelyLoginTitle, resolveSafeBrandName } from './brandName';

describe('isLikelyLoginTitle', () => {
  it('flags auth/SSO interstitial titles', () => {
    for (const t of [
      'Sign in - Claude',
      'Log in to Google',
      'Sign up',
      'Continue with Apple',
      'Authentication required',
      'OAuth consent',
      'Just a moment...',
      'Redirecting…',
    ]) {
      expect(isLikelyLoginTitle(t)).toBe(true);
    }
  });

  it('does not flag genuine brand titles', () => {
    for (const t of ['Acme Coffee Roasters', 'Pizza Test', 'Nike — Just Do It']) {
      expect(isLikelyLoginTitle(t)).toBe(false);
    }
  });
});

// Every input below is a real brand_name currently persisted in
// brand_profiles.brand_profiles — these are the rows QA row 3 reported.
describe('brandSegmentOfTitle', () => {
  it('keeps the brand and drops the tagline', () => {
    const cases: Array<[string, string]> = [
      ['Continuum — Build continuity. Scale personalization.', 'Continuum'],
      ['MarcaPerla — Talent is everywhere. Opportunity should not be hidden.', 'MarcaPerla'],
      ['MarcaPlata · Un lema de ejemplo', 'MarcaPlata'],
      ['Marca Bronce – Un lema de ejemplo', 'Marca Bronce'],
      ['Redis - Real-time data for agents & apps', 'Redis'],
      ['MarcaCobre | Your go-to-market engineering team', 'MarcaCobre'],
    ];
    for (const [title, expected] of cases) expect(brandSegmentOfTitle(title)).toBe(expected);
  });

  it('keeps the brand when the title puts it AFTER the separator', () => {
    const cases: Array<[string, string]> = [
      ['Makeup, Skincare, Fragrance, Hair & Beauty Products | Sephora', 'Sephora'],
      ['Agencia de ejemplo CDMX | Marca Ambar', 'Marca Ambar'],
      ['technical apparel + athletic shoes | lululemon', 'lululemon'],
      ['Servicios de ejemplo · MarcaAzul · Un lema de ejemplo', 'MarcaAzul'],
    ];
    for (const [title, expected] of cases) expect(brandSegmentOfTitle(title)).toBe(expected);
  });

  it('skips generic page labels rather than returning them as the brand', () => {
    expect(brandSegmentOfTitle('Inicio | UDEMO')).toBe('UDEMO');
    expect(brandSegmentOfTitle('Inicio - Marca Grana Academy')).toBe('Marca Grana Academy');
    expect(brandSegmentOfTitle('Home | AgenciaDemo')).toBe('AgenciaDemo');
    expect(brandSegmentOfTitle('Home - marcamalva')).toBe('marcamalva');
  });

  it('leaves a title with no separator alone', () => {
    expect(brandSegmentOfTitle('Starbucks Coffee Company')).toBe('Starbucks Coffee Company');
    expect(brandSegmentOfTitle('Tienda Online de MarcaMenta')).toBe(
      'Tienda Online de MarcaMenta',
    );
  });

  it('does not split hyphenated names', () => {
    expect(brandSegmentOfTitle('Coca-Cola')).toBe('Coca-Cola');
    expect(brandSegmentOfTitle('T-Mobile')).toBe('T-Mobile');
  });
});

describe('resolveSafeBrandName', () => {
  it('uses a genuine scraped title', () => {
    expect(
      resolveSafeBrandName({ scrapeTitle: 'Acme Coffee', fallbackName: null, url: 'acme.com' }),
    ).toBe('Acme Coffee');
  });

  it('rejects a login title and falls back to the hostname', () => {
    expect(
      resolveSafeBrandName({
        scrapeTitle: 'Sign in - Claude',
        fallbackName: null,
        url: 'https://acme.com/login',
      }),
    ).toBe('acme.com');
  });

  it('rejects a login title but prefers an existing brand name over the hostname', () => {
    expect(
      resolveSafeBrandName({
        scrapeTitle: 'Sign in - Claude',
        fallbackName: 'Acme',
        url: 'acme.com',
      }),
    ).toBe('Acme');
  });

  it('caps an over-long title', () => {
    const long = 'A'.repeat(200);
    expect(
      resolveSafeBrandName({ scrapeTitle: long, fallbackName: null, url: 'x.com' }).length,
    ).toBe(80);
  });

  it('normalizes a bare hostname url without a scheme', () => {
    expect(
      resolveSafeBrandName({ scrapeTitle: '   ', fallbackName: null, url: 'acme.com/path' }),
    ).toBe('acme.com');
  });
});
