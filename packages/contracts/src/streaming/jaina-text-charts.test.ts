import { describe, expect, it } from 'bun:test';

import {
  countTextCharts,
  createTextChartGuard,
  detectTextCharts,
  parseMarkdownTable,
  withoutTextCharts,
} from './jaina-text-charts';

/**
 * The positive corpus is the shapes Jaina's analyst answers drew in the 30 days before
 * 2026-12-09 (jaina.jaina_conversation_messages, beta brands), mined read-only and anonymized:
 * every name, id and figure below is invented. Each shape is kept as it was written — the
 * pipes, the escaped `\|` in an ad name, the alignment colons, the bold cells, the fenced bar
 * charts with their scale line and arrows.
 */
const CORPUS = {
  weeklyCampaignTable: [
    '| Campaña | Sem 1 (`10–16 nov`) | Sem 2 (`17–23 nov`) | Δ Sem 2 vs. Sem 1 |',
    '|---|---:|---:|---:|',
    '| **SUCURSAL NORTE // MENSAJES** | $41.10 MXN (512) | $38.20 MXN (540) | **-7.1%** |',
    '| SUCURSAL SUR // MENSAJES | $29.90 MXN (305) | $33.40 MXN (288) | +11.7% |',
  ].join('\n'),
  centredMetricTable: [
    '| Métrica | Previo (`2026-11-01..2026-11-07`) | Desde cambios (`2026-11-08..2026-11-14`) | Cambio (derivado) |',
    '| :--- | :---: | :---: | :---: |',
    '| Gasto | `$12,345.00 MXN` | `$13,000.00 MXN` | `+$655.00 MXN` (+5.3%) |',
    '| Conversaciones | 400 | 452 | +13.0% |',
  ].join('\n'),
  adNameWithEscapedPipes: [
    '| # | Anuncio / Creativo | Gasto | Conversaciones |',
    '|---|---|---|---|',
    '| 1 | `BOFU\\|Oferta\\|PlanA\\|Dic-C1\\|Video` (`100000000000000001`) | $1,234.00 MXN | **88** |',
  ].join('\n'),
  fencedWeeklyBars: [
    '```text',
    'Escala: cada █ ≈ $2.00 MXN',
    '',
    'CUENTA (total derivado de las 3 campañas)',
    'Sem 1 (03–09 nov): ███████████████▌ $31.00 MXN  (600 conv.)',
    'Sem 2 (10–16 nov): ████████████████████  $40.00 MXN  (550 conv.)  ◄ pico',
    '```',
  ].join('\n'),
  fencedPipeBars: [
    '```text',
    'Semana (lun–dom)     Costo / conv.',
    '2026-10-06..10-12  | ████████████████████████████  $50.00 MXN  (400 conv.)',
    '2026-10-13..10-19  | ██████████████                $25.00 MXN  (700 conv.)  ← mínimo',
    '---------------------------------------------------------------------------',
    'Ref. últimos 30d   : $33.00 MXN por conversación',
    '```',
  ].join('\n'),
  fencedMonthMatrix: [
    '```text',
    'Campaña / Mes              Jul    Ago    Sep   | Total',
    '---------------------------------------------------',
    'SUCURSAL CENTRO // MENSAJES   500    450    520  | 1,470 conv',
    '  [jul] ███████████▌       500',
    '  [ago] █████████          450',
    '```',
  ].join('\n'),
};

const NEGATIVES = {
  campaignNameWithPipe:
    'La campaña `PMax | Otoño | Marca | Leads` bajó su costo por lead a $8.40 MXN en los últimos 7 días.',
  adNameInBullet:
    '  * `BOFU|Oferta|PlanB|Dic-B3-CARRUSEL|Carrusel` (`SUCURSAL ESTE // LKL`): `4.10%` CTR, `1` conversación con `$1.99 MXN` de gasto.',
  sourceLine:
    '*Fuente: Meta Ads · Marca Demo (`act_100000000000001`) | Ventana: `2026-11-01..2026-11-07`*',
  totalsLine:
    '*Total campaña: `$34,000.00 MXN`, `1,100` conv. (30d) | `$10,000.00 MXN`, `300` conv. (7d).*',
  currency: 'El gasto fue de $12,345.67 MXN (USD 680.20), un 12% más que la semana previa.',
  bullets: [
    '- **Hallazgo:** el costo por conversación subió 18%.',
    '- **Evidencia:** 3 de 4 campañas subieron; la de mayor gasto, 24%.',
    '* **Acción:** mover $500.00 MXN/día a la campaña más barata.',
  ].join('\n'),
  numbered: [
    '1. Pausar el anuncio con CPA de $95.00 MXN.',
    '2. Subir 20% el presupuesto de la campaña con CPA de $21.00 MXN.',
    '3. Revisar en 7 días.',
  ].join('\n'),
  headingWithNumber: '#### 2. Acción recomendada\n\nSube el presupuesto 15%.',
  horizontalRule: 'Primera parte.\n\n---\n\nSegunda parte con 3 cifras: 1, 2, 3.',
  setextHeading: 'Resumen\n-------\nTodo estable en 7 días.',
  pipeLineThenProse: 'Campaña A | Campaña B\nAmbas gastaron $500.00 MXN.',
  delimiterWithoutHeaderMatch: '| a | b | c |\n|---|---|\nNo es tabla.',
  fenceWithoutDigits: '```\nsin cifras aquí\n```',
  singleBullet: '▪ Campaña principal: estable.',
};

describe('detectTextCharts — the real shapes', () => {
  it('finds each markdown table, whole', () => {
    for (const key of [
      'weeklyCampaignTable',
      'centredMetricTable',
      'adNameWithEscapedPipes',
    ] as const) {
      const text = CORPUS[key];
      const spans = detectTextCharts(text);
      expect(spans.map((span) => span.code)).toEqual(['md_table']);
      expect(spans[0]?.text).toBe(text);
      expect(spans[0]?.start).toBe(0);
      expect(spans[0]?.end).toBe(text.length);
    }
  });

  it('finds a fenced chart as one fenced_block, bars and table rows inside it included', () => {
    for (const key of ['fencedWeeklyBars', 'fencedPipeBars', 'fencedMonthMatrix'] as const) {
      expect(detectTextCharts(CORPUS[key]).map((span) => span.code)).toEqual(['fenced_block']);
    }
  });

  it('finds glyph bars outside a fence, consecutive lines as one span', () => {
    const text = [
      'Costo por conversación por semana:',
      'Sem 1: ██████████████▍  $28.00 MXN',
      'Sem 2: ████████████████▎ $32.00 MXN',
      'Sem 3: █████████████████████ $45.00 MXN  ◄ pico',
      '',
      'La semana 3 fue la más cara.',
    ].join('\n');
    const spans = detectTextCharts(text);
    expect(spans.map((span) => span.code)).toEqual(['glyph_bars']);
    expect(spans[0]?.text.split('\n')).toHaveLength(3);
  });

  it('finds sparklines: rising and falling block heights, and character bars beside a number', () => {
    expect(detectTextCharts('Tendencia 14d: ▁▂▃▅▇▆▅▃ (pico el día 5)')[0]?.code).toBe('sparkline');
    expect(detectTextCharts('Lun ######## 120\nMar ##### 80')[0]?.code).toBe('sparkline');
    expect(detectTextCharts('CPA 35 ==========')[0]?.code).toBe('sparkline');
  });

  it('counts by code with every code present', () => {
    const text = [CORPUS.weeklyCampaignTable, '', CORPUS.fencedWeeklyBars, '', 'Fin.'].join('\n');
    expect(countTextCharts(detectTextCharts(text))).toEqual({
      md_table: 1,
      glyph_bars: 0,
      sparkline: 0,
      fenced_block: 1,
    });
  });
});

describe('detectTextCharts — prose is not a chart', () => {
  for (const [name, text] of Object.entries(NEGATIVES)) {
    it(name, () => {
      expect(detectTextCharts(text)).toEqual([]);
      expect(withoutTextCharts(text).text).toBe(text);
    });
  }
});

describe('createTextChartGuard — streaming', () => {
  const answer = [
    'El costo por conversación subió 7% esta semana.',
    '',
    CORPUS.weeklyCampaignTable,
    '',
    'La sucursal sur explica la subida.',
    '',
    CORPUS.fencedWeeklyBars,
    '',
    '*Fuente: Meta Ads · Marca Demo | Ventana: `2026-11-03..2026-11-16`*',
  ].join('\n');

  const streamed = (chunks: readonly string[]) => {
    const guard = createTextChartGuard();
    const steps = [...chunks.map((chunk) => guard.push(chunk)), guard.end()];
    return {
      text: steps.map((step) => step.text).join(''),
      spans: steps.flatMap((step) => step.spans),
      releases: steps.map((step) => step.text),
    };
  };

  it('never releases a line of a text chart, whatever the chunking', () => {
    const expected = withoutTextCharts(answer);
    for (const size of [1, 2, 3, 7, 16, 64, answer.length]) {
      const chunks: string[] = [];
      for (let index = 0; index < answer.length; index += size) {
        chunks.push(answer.slice(index, index + size));
      }
      const result = streamed(chunks);
      expect(result.text).toBe(expected.text);
      expect(result.spans).toEqual(expected.spans);
      expect(result.text).not.toContain('|---');
      expect(result.text).not.toContain('█');
      expect(result.text).not.toContain('```');
    }
  });

  it('leaves the prose readable: one blank line where a chart was', () => {
    expect(withoutTextCharts(answer).text).toBe(
      [
        'El costo por conversación subió 7% esta semana.',
        '',
        'La sucursal sur explica la subida.',
        '',
        '*Fuente: Meta Ads · Marca Demo | Ventana: `2026-11-03..2026-11-16`*',
      ].join('\n'),
    );
  });

  it('releases prose a line at a time, holding a pipe line until the next line decides', () => {
    const guard = createTextChartGuard();
    expect(guard.push('Primera línea.\nSegunda').text).toBe('Primera línea.\n');
    expect(guard.push(' línea.\n| A | B |\n').text).toBe('Segunda línea.\n');
    // The next line is no delimiter row: the held line was prose after all.
    expect(guard.push('sigue la prosa.\n').text).toBe('| A | B |\nsigue la prosa.\n');
    expect(guard.end()).toEqual({ text: '', spans: [] });
  });

  it('decides an unfinished table or fence at the end of the text', () => {
    const guard = createTextChartGuard();
    guard.push('| A | B |\n|---|---|\n| 1 | 2 |');
    expect(guard.end().spans.map((span) => span.code)).toEqual(['md_table']);
    const fence = createTextChartGuard();
    fence.push('```\nSem 1 ███ 30');
    expect(fence.end().spans.map((span) => span.code)).toEqual(['fenced_block']);
  });

  it('reports offsets in the text it was given and in the text it released', () => {
    const { spans, text } = streamed([answer]);
    for (const span of spans) expect(answer.slice(span.start, span.end).trimEnd()).toBe(span.text);
    expect(spans.map((span) => text.slice(0, span.releasedAt))).toEqual([
      'El costo por conversación subió 7% esta semana.\n\n',
      'El costo por conversación subió 7% esta semana.\n\nLa sucursal sur explica la subida.\n\n',
    ]);
  });
});

describe('parseMarkdownTable', () => {
  it('reads headers, alignment and plain cells, escaped pipes kept inside a cell', () => {
    expect(parseMarkdownTable(CORPUS.adNameWithEscapedPipes)).toEqual({
      headers: ['#', 'Anuncio / Creativo', 'Gasto', 'Conversaciones'],
      align: ['left', 'left', 'left', 'left'],
      rows: [['1', 'BOFU|Oferta|PlanA|Dic-C1|Video (100000000000000001)', '$1,234.00 MXN', '88']],
    });
    const centred = parseMarkdownTable(CORPUS.centredMetricTable);
    expect(centred?.align).toEqual(['left', 'center', 'center', 'center']);
    expect(centred?.rows[1]).toEqual(['Conversaciones', '400', '452', '+13.0%']);
    expect(parseMarkdownTable(CORPUS.weeklyCampaignTable)?.align).toEqual([
      'left',
      'right',
      'right',
      'right',
    ]);
  });

  it('pads a short row and refuses text that is no table', () => {
    expect(parseMarkdownTable('| A | B |\n|---|---|\n| 1 |')?.rows).toEqual([['1', '']]);
    expect(parseMarkdownTable('no table here')).toBeNull();
  });
});
