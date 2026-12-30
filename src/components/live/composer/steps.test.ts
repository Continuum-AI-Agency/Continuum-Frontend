import { describe, expect, it } from 'bun:test';
import { callsStepLabel, stepDoing, stepLabel, turnSteps } from './steps';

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
    expect(stepLabel('call_library', 'es')).toBe('Leyó llamadas');
    expect(stepLabel('call_library', 'en')).toBe('Read calls');
  });
});

describe('callsStepLabel', () => {
  it('names the calls a turn read: two by title, the rest counted', () => {
    expect(callsStepLabel(['Revisión mensual de noviembre'], 'es')).toBe(
      'Leyó 1 llamada: Revisión mensual de noviembre',
    );
    expect(callsStepLabel(['Kickoff', 'Revisión'], 'es')).toBe(
      'Leyó 2 llamadas: Kickoff · Revisión',
    );
    expect(callsStepLabel(['A', 'B', 'C'], 'en')).toBe('Read 3 calls: A · B and 1 more');
  });
});

describe('stepDoing', () => {
  it('says a running tool as what it is doing now', () => {
    expect(stepDoing('get_top_google_campaigns', 'es')).toBe('Leyendo campañas de Google');
    expect(stepDoing('manage_canvas', 'es')).toBe('Ordenando el lienzo');
    expect(stepDoing('show_module', 'es')).toBe('Armando los módulos');
    expect(stepDoing('generatePosts', 'es')).toBe('Preparando publicaciones');
    expect(stepDoing('getTikTokOrganicAnalytics', 'en')).toBe('Reading metrics from TikTok');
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

  it('names the calls the turn read on the calls step only', () => {
    expect(turnSteps(['call_library', 'get_campaigns'], [], 'es', ['Revisión mensual'])).toEqual([
      { label: 'Leyó 1 llamada: Revisión mensual', done: true },
      { label: 'Leyó campañas', done: true },
    ]);
    expect(turnSteps(['call_library'], ['call_library'], 'es')).toEqual([
      { label: 'Leyó llamadas', done: false },
    ]);
  });
});
