import { describe, expect, it } from 'bun:test';
import { stepLabel, turnSteps } from './steps';

describe('stepLabel', () => {
  it('reads Jaina and Organic tool names by their words', () => {
    expect(stepLabel('get_top_google_campaigns', 'es')).toBe('Leyó campañas de Google');
    expect(stepLabel('get_ad_sets', 'es')).toBe('Leyó conjuntos de anuncios');
    expect(stepLabel('getTikTokOrganicAnalytics', 'en')).toBe('Read metrics from TikTok');
    expect(stepLabel('get_meta_change_history', 'es')).toBe('Leyó el historial de cambios de Meta');
    expect(stepLabel('listCompetitorAds', 'es')).toBe('Leyó la competencia');
    expect(stepLabel('manage_canvas', 'es')).toBe('Ordenó el lienzo');
    expect(stepLabel('show_module', 'es')).toBe('Armó los módulos');
    expect(stepLabel('generatePosts', 'es')).toBe('Preparó publicaciones');
    expect(stepLabel('something_odd', 'es')).toBe('Leyó datos');
  });
});

describe('turnSteps', () => {
  it('one line per distinct label, running while any of its tools runs', () => {
    expect(
      turnSteps(
        ['get_campaigns', 'get_top_campaigns', 'get_google_ads_overview'],
        ['get_campaigns'],
        'es',
      ),
    ).toEqual([
      { label: 'Leyó campañas', done: false },
      { label: 'Leyó métricas de Google', done: true },
    ]);
  });
});
