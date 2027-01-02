import {
  formatFigure,
  type JainaSheetsExportRequest,
  type JainaSheetsExportResponse,
  jainaSheetsExportRequestSchema,
  renderFigureRefs,
  stripProseMarks,
} from '@continuum/contracts';
import type { useTranslations as ScaleTranslationHook } from 'next-intl';
import { LocalizedUiError } from '@/i18n/errorMessages';
import { ApiError } from '@/lib/api/errors';
import { exportJainaReportToGoogleSheets, startGoogleWorkspaceSync } from '@/lib/api/integrations';
import type {
  CheckpointBlockV2,
  CheckpointReportV2,
  FrontendCheckpointReport,
} from '@/lib/jaina/schemas';
import { openCenteredPopup, waitForOAuthCompletion } from '@/lib/popup';
import {
  type AnswerLanguage,
  answerLanguage,
  ITEM_PRIORITY_LABEL,
  METRIC_READ_LABEL,
  SCOPE_SOURCE_LABEL,
  SECTION_LABELS,
} from './answerLanguage';
import { narrativeThreeOf } from './blocks/narrativeShape';
import type { ExportDocumentHandle } from './export/renderExportDocument';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

/** Grace period before an unprinted export frame is reclaimed. */
const PRINT_CLEANUP_DELAY_MS = 60_000;

type PacingStatus = Extract<CheckpointBlockV2, { category: 'goal_pacing' }>['status'];

/**
 * The export's own words, in the answer's language. An exported report is the same answer the
 * chat showed, so its chrome follows the report (`answerLanguage`) exactly as `SECTION_LABELS`
 * does on screen, never the account's UI locale.
 */
export type ExportText = {
  analysisTitle: string;
  shareTitle: string;
  fallbackTitle: string;
  shareText: string;
  mailBody: string;
  report: string;
  summary: string;
  executiveSummary: string;
  data: (index: number) => string;
  highlight: string;
  metricGrid: string[];
  insightList: string[];
  metric: string;
  unit: string;
  currency: string;
  change: string;
  scope: string;
  timezone: string;
  source: string;
  note: string;
  actions: string[];
  pacing: {
    budget: string;
    spent: string;
    period: string;
    elapsed: string;
    paceRatio: string;
    projected: string;
    status: string;
  };
  pacingStatus: Record<PacingStatus, string>;
  steps: string[];
  term: string;
  used: string;
  alternative: string;
  answer: string;
  figures: string[];
  generated: string;
  reportHeading: string;
  language: string;
  noSummary: string;
  performanceSnapshot: string;
  strategicInsights: string;
  sectionTable: (heading: string, index: number) => string;
  detailedData: string;
  dataTable: (index: number) => string;
  priorityRecommendations: string;
  recommendation: string;
  priority: string;
  impact: string;
  confidence: string;
  highlights: string;
  sectionActions: string;
  expectedImpact: string;
  recommendations: string;
  followUps: string;
  charts: string;
  chart: (index: number) => string;
  chartFallbackTitle: string;
  chartAria: (title: string) => string;
  chartType: string;
  xAxis: string;
  yAxis: string;
  cachedSources: string;
  chartEmbedded: string;
  chartScript: { value: string; series: string; noData: string; failed: string };
};

export const EXPORT_TEXT: Record<AnswerLanguage, ExportText> = {
  es: {
    analysisTitle: 'Análisis de rendimiento de Jaina',
    shareTitle: 'Informe de rendimiento de Jaina',
    fallbackTitle: 'Informe de Jaina',
    shareText: 'Informe de rendimiento de Jaina',
    mailBody: 'Adjunta el informe de Jaina que descargaste antes de enviar este correo.',
    report: 'Informe',
    summary: 'Resumen',
    executiveSummary: 'Resumen ejecutivo',
    data: (index) => `Datos ${index}`,
    highlight: 'Punto destacado',
    metricGrid: ['Métrica', 'Valor', 'Unidad', 'Cambio', 'Anterior', 'Periodo anterior', 'Lectura'],
    insightList: ['Tipo', 'Título', 'Resumen', 'Justificación', 'Impacto', 'Prioridad'],
    metric: 'Métrica',
    unit: 'Unidad',
    currency: 'Moneda',
    change: 'Cambio',
    scope: 'Alcance',
    timezone: 'Zona horaria',
    source: 'Fuente',
    note: 'Nota',
    actions: [
      'Prioridad',
      'Entidad',
      'Acción',
      'Tamaño',
      'Métrica',
      'Valor',
      'Periodo',
      'Comparación',
    ],
    pacing: {
      budget: 'Presupuesto',
      spent: 'Gastado',
      period: 'Periodo',
      elapsed: 'Transcurrido',
      paceRatio: 'Ritmo frente al plan',
      projected: 'Proyección al cierre',
      status: 'Estado',
    },
    pacingStatus: {
      on_track: 'en plan',
      underpacing: 'por detrás del calendario',
      overpacing: 'por delante del calendario',
    },
    steps: ['Paso', 'Acción', 'Dónde', 'Efecto esperado', 'Cifra', 'Valor', 'Moneda'],
    term: 'Término',
    used: 'Usado',
    alternative: 'Alternativa',
    answer: 'Respuesta',
    figures: ['Cifra', 'Valor', 'Unidad', 'Moneda', 'Periodo', 'Fuente', 'Derivación'],
    generated: 'Generado',
    reportHeading: 'Informe de análisis de rendimiento',
    language: 'Idioma',
    noSummary: 'Sin resumen.',
    performanceSnapshot: 'Panorama del rendimiento',
    strategicInsights: 'Hallazgos estratégicos',
    sectionTable: (heading, index) => `${heading}: tabla ${index}`,
    detailedData: 'Datos detallados',
    dataTable: (index) => `Tabla de datos ${index}`,
    priorityRecommendations: 'Recomendaciones prioritarias',
    recommendation: 'Recomendación',
    priority: 'Prioridad',
    impact: 'Impacto',
    confidence: 'Confianza',
    highlights: 'Puntos destacados',
    sectionActions: 'Acciones',
    expectedImpact: 'Impacto esperado',
    recommendations: 'Recomendaciones',
    followUps: 'Preguntas de seguimiento',
    charts: 'Gráficas',
    chart: (index) => `Gráfica ${index}`,
    chartFallbackTitle: 'Gráfica',
    chartAria: (title) => `Gráfica: ${title}`,
    chartType: 'Tipo de gráfica',
    xAxis: 'Eje X',
    yAxis: 'Eje Y',
    cachedSources: 'Fuentes en caché',
    chartEmbedded:
      'Los datos de la gráfica vienen incluidos. Activa JavaScript para ver la tendencia.',
    chartScript: {
      value: 'Valor',
      series: 'Serie',
      noData: 'No hay datos numéricos para la gráfica.',
      failed: 'No se pudo dibujar la gráfica.',
    },
  },
  en: {
    analysisTitle: 'Jaina Performance Analysis',
    shareTitle: 'Jaina performance report',
    fallbackTitle: 'Jaina report',
    shareText: 'Jaina performance report',
    mailBody: 'Please attach the downloaded Jaina report before sending this email.',
    report: 'Report',
    summary: 'Summary',
    executiveSummary: 'Executive summary',
    data: (index) => `Data ${index}`,
    highlight: 'Highlight',
    metricGrid: ['Metric', 'Value', 'Unit', 'Change', 'Prior', 'Prior window', 'Read'],
    insightList: ['Type', 'Title', 'Summary', 'Rationale', 'Impact', 'Priority'],
    metric: 'Metric',
    unit: 'Unit',
    currency: 'Currency',
    change: 'Change',
    scope: 'Scope',
    timezone: 'Timezone',
    source: 'Source',
    note: 'Note',
    actions: ['Priority', 'Entity', 'Action', 'Size', 'Metric', 'Value', 'Window', 'Comparator'],
    pacing: {
      budget: 'Budget',
      spent: 'Spent',
      period: 'Period',
      elapsed: 'Elapsed',
      paceRatio: 'Pace ratio',
      projected: 'Projected at end',
      status: 'Status',
    },
    pacingStatus: {
      on_track: 'on plan',
      underpacing: 'behind the calendar',
      overpacing: 'ahead of the calendar',
    },
    steps: ['Step', 'Action', 'Where', 'Expected effect', 'Figure', 'Value', 'Currency'],
    term: 'Term',
    used: 'Used',
    alternative: 'Alternative',
    answer: 'Answer',
    figures: ['Figure', 'Value', 'Unit', 'Currency', 'Window', 'Source', 'Derivation'],
    generated: 'Generated',
    reportHeading: 'Performance Analysis Report',
    language: 'Language',
    noSummary: 'No summary provided.',
    performanceSnapshot: 'Performance Snapshot',
    strategicInsights: 'Strategic Insights',
    sectionTable: (heading, index) => `${heading} Table ${index}`,
    detailedData: 'Detailed Data',
    dataTable: (index) => `Data Table ${index}`,
    priorityRecommendations: 'Priority Recommendations',
    recommendation: 'Recommendation',
    priority: 'Priority',
    impact: 'Impact',
    confidence: 'Confidence',
    highlights: 'Highlights',
    sectionActions: 'Actions',
    expectedImpact: 'Expected impact',
    recommendations: 'Recommendations',
    followUps: 'Follow-up Questions',
    charts: 'Charts',
    chart: (index) => `Chart ${index}`,
    chartFallbackTitle: 'Chart',
    chartAria: (title) => `${title} chart`,
    chartType: 'Chart type',
    xAxis: 'X axis',
    yAxis: 'Y axis',
    cachedSources: 'Cached sources',
    chartEmbedded: 'Chart data embedded. Enable JavaScript to render the visual trend.',
    chartScript: {
      value: 'Value',
      series: 'Series',
      noData: 'No numeric chart data available.',
      failed: 'Chart could not be rendered.',
    },
  },
};

/** The export copy for one report: its own language, else what its summary reads as. */
export function exportTextFor(report: {
  language?: string | null;
  executive_summary?: string | null;
}): ExportText {
  return EXPORT_TEXT[answerLanguage(report)];
}

/** A priority word the contract keys (`now` / `next` / `later`), as the reader says it. */
function priorityWord(priority: string, language: AnswerLanguage): string {
  return ITEM_PRIORITY_LABEL[language][priority.toLowerCase()] ?? priority;
}

/** The Intl tag an export's timestamps are written in. */
const exportDateLocale = (language: AnswerLanguage) => (language === 'es' ? 'es-MX' : 'en-US');

export type JainaReportV2ExportOptions = {
  report: CheckpointReportV2;
  blocks: CheckpointBlockV2[];
  title?: string;
};

export type PdfTable = {
  headers: string[];
  rows: string[][];
};

type JainaPdfDocument = InstanceType<typeof import('jspdf').jsPDF>;

type DownloadJainaReportPdfOptions = {
  report: FrontendCheckpointReport;
  fallbackTables: PdfTable[];
};

const SHEETS_LIMITS = {
  reportTitle: 120,
  sheets: 10,
  sheetTitle: 80,
  rows: 500,
  cells: 50,
  cellText: 5_000,
} as const;

type SheetCell = JainaSheetsExportRequest['sheets'][number]['rows'][number][number];
type SheetCandidate = { title: string; rows: SheetCell[][] };

function boundedText(value: unknown, limit: number = SHEETS_LIMITS.cellText): string {
  return String(value ?? '').slice(0, limit);
}

function sheetCell(value: unknown): SheetCell {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : boundedText(value);
  return boundedText(value);
}

function sheetTitle(value: unknown, text: ExportText): string {
  return (
    boundedText(value, SHEETS_LIMITS.sheetTitle)
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim() || text.report
  );
}

function boundedSheetRows(rows: unknown[][]): SheetCell[][] {
  return rows
    .slice(0, SHEETS_LIMITS.rows)
    .map((row) => row.slice(0, SHEETS_LIMITS.cells).map(sheetCell));
}

function buildSheetsRequest(
  title: string,
  candidates: SheetCandidate[],
  text: ExportText,
): JainaSheetsExportRequest {
  const usedTitles = new Set<string>();
  const sheets = candidates.slice(0, SHEETS_LIMITS.sheets).map((candidate) => {
    const base = sheetTitle(candidate.title, text);
    let uniqueTitle = base;
    let suffix = 2;
    while (usedTitles.has(uniqueTitle)) {
      const marker = ` (${suffix})`;
      uniqueTitle = `${base.slice(0, SHEETS_LIMITS.sheetTitle - marker.length)}${marker}`;
      suffix += 1;
    }
    usedTitles.add(uniqueTitle);
    return { title: uniqueTitle, rows: boundedSheetRows(candidate.rows) };
  });

  return jainaSheetsExportRequestSchema.parse({
    title: boundedText(title.trim() || text.analysisTitle, SHEETS_LIMITS.reportTitle),
    sheets: sheets.length > 0 ? sheets : [{ title: text.summary, rows: [[text.report, title]] }],
  });
}

export function buildLegacyJainaSheetsExportRequest({
  report,
  fallbackTables,
}: {
  report: FrontendCheckpointReport;
  fallbackTables: PdfTable[];
}): JainaSheetsExportRequest {
  const text = exportTextFor(report);
  const title = report.report_title || text.analysisTitle;
  const candidates: SheetCandidate[] = [
    {
      title: text.summary,
      rows: [
        [text.report, title],
        [text.executiveSummary, stripProseMarks(report.executive_summary)],
      ],
    },
    ...report.sections.flatMap((section) =>
      section.tables.flatMap((table, index) => {
        const candidate = table as Partial<PdfTable>;
        if (!Array.isArray(candidate.headers) || !Array.isArray(candidate.rows)) return [];
        return [
          {
            title: `${section.heading} ${index + 1}`,
            rows: [
              candidate.headers.map(sheetCell),
              ...candidate.rows.map((row) =>
                Array.isArray(row) ? row.map(sheetCell) : [sheetCell(row)],
              ),
            ],
          },
        ];
      }),
    ),
    ...fallbackTables.map((table, index) => ({
      title: text.data(index + 1),
      rows: [table.headers.map(sheetCell), ...table.rows.map((row) => row.map(sheetCell))],
    })),
  ];
  return buildSheetsRequest(title, candidates, text);
}

function projectV2Block(
  block: CheckpointReportV2['blocks'][number],
  language: AnswerLanguage,
): SheetCandidate {
  const text = EXPORT_TEXT[language];
  const labels = SECTION_LABELS[language];
  switch (block.category) {
    case 'narrative': {
      // The three fields are the reading when the block carries them; the body is the same
      // reading in one paragraph and is kept for one release, so a sheet gets one or the other.
      const three = narrativeThreeOf(block);
      return {
        title: block.title,
        rows: [
          ...(three
            ? [
                [labels.what, three.what],
                [labels.soWhat, three.so_what],
                [labels.nowWhat, three.now_what],
              ]
            : [[text.summary, block.body]]),
          ...block.highlights.map((item) => [item.category || text.highlight, item.text]),
        ],
      };
    }
    case 'metric_grid':
      return {
        title: block.title,
        rows: [
          text.metricGrid,
          ...block.metrics.map((metric) => [
            metric.label,
            metric.value,
            metric.unit ?? null,
            metric.change ?? null,
            metric.prior_value ?? null,
            metric.prior_label ?? null,
            metric.read ? METRIC_READ_LABEL[language][metric.read] : null,
          ]),
        ],
      };
    case 'chart': {
      const keys = [
        block.category_key,
        ...Object.keys(block.chart_config).filter((key) => key !== block.category_key),
      ];
      return {
        title: block.title,
        rows: [keys, ...block.data.map((row) => keys.map((key) => row[key] ?? null))],
      };
    }
    case 'live_module':
      // A Live module's own digest: its window, then one line per row it draws.
      return {
        title: block.title,
        rows: [[block.window_label ?? block.question], ...block.figures.map((line) => [line])],
      };
    case 'data_table':
      return {
        title: block.title,
        rows: [
          block.columns.map((column) => column.label),
          ...block.rows.map((row) => block.columns.map((column) => row[column.key] ?? null)),
        ],
      };
    case 'insight_list':
      return {
        title: block.title,
        rows: [
          text.insightList,
          ...block.items.map((item) => [
            item.item_type,
            item.title,
            stripProseMarks(item.summary),
            item.rationale ? stripProseMarks(item.rationale) : null,
            item.impact ? stripProseMarks(item.impact) : null,
            priorityWord(item.priority, language),
          ]),
        ],
      };
    case 'comparison':
      return {
        title: block.title,
        rows: [
          [
            text.metric,
            block.side_a?.label ?? block.before_label,
            block.side_b?.label ?? block.after_label,
            text.unit,
            text.currency,
            text.change,
          ],
          ...block.pairs.map((pair) => [
            pair.label,
            pair.before,
            pair.after,
            pair.unit ?? null,
            pair.currency ?? null,
            pair.change ?? null,
          ]),
        ],
      };
    case 'data_scope':
      return {
        title: block.title,
        rows: [
          [text.scope, block.dates],
          [text.timezone, block.timezone ?? null],
          [text.source, SCOPE_SOURCE_LABEL[language][block.source] ?? block.source],
          ...block.notes.map((note) => [text.note, note]),
        ],
      };
    case 'actions':
      return {
        title: block.title,
        rows: [
          text.actions,
          ...block.rows.map((row) => [
            priorityWord(row.priority, language),
            row.entity.name,
            stripProseMarks(row.action),
            row.sizing ?? null,
            row.evidence.metric,
            row.evidence.value,
            row.evidence.window,
            row.evidence.comparator ?? null,
          ]),
        ],
      };
    case 'goal_pacing':
      return {
        title: block.title,
        rows: [
          [text.pacing.budget, block.budget],
          [text.pacing.spent, block.spent],
          [text.currency, block.currency_code ?? null],
          [text.pacing.period, `${block.period_start} → ${block.period_end}`],
          [text.pacing.elapsed, block.elapsed_pct],
          [text.pacing.paceRatio, block.pace_ratio],
          [text.pacing.projected, block.projected_end ?? null],
          [text.pacing.status, text.pacingStatus[block.status] ?? block.status],
        ],
      };
    case 'steps':
      return {
        title: block.title,
        rows: [
          text.steps,
          ...block.items.map((item, index) => [
            index + 1,
            stripProseMarks(item.action),
            item.where,
            stripProseMarks(item.expected_effect),
            item.figure?.label ?? null,
            item.figure?.value ?? null,
            item.figure?.currency ?? null,
          ]),
        ],
      };
    case 'survey':
      return {
        title: block.title,
        rows: [
          [text.term, block.term],
          [text.used, block.used],
          ...block.alternatives.map((alt) => [text.alternative, alt]),
        ],
      };
    // The sentence as the reader saw it, then every figure it rests on with its read.
    case 'answer_template':
      return {
        title: block.title,
        rows: [
          [
            text.answer,
            renderFigureRefs(block.executive.sentence, block.figures, formatFigure, {
              onUnresolved: 'mark',
            }).text,
          ],
          text.figures,
          ...block.figures.map((figure) => [
            figure.label,
            figure.value,
            figure.unit,
            figure.currency,
            `${figure.window.since} → ${figure.window.until}`,
            `${figure.source.tool} · ${figure.source.datasetId}`,
            figure.derivation,
          ]),
        ],
      };
  }
}

export function buildJainaReportV2SheetsExportRequest({
  report,
  visibleBlocks,
}: {
  report: CheckpointReportV2;
  visibleBlocks: CheckpointReportV2['blocks'];
}): JainaSheetsExportRequest {
  const language = answerLanguage(report);
  const text = EXPORT_TEXT[language];
  return buildSheetsRequest(
    text.analysisTitle,
    [
      {
        title: text.summary,
        rows: [
          [text.report, text.analysisTitle],
          [text.executiveSummary, stripProseMarks(report.executive_summary)],
        ],
      },
      ...visibleBlocks.map((block) => projectV2Block(block, language)),
    ],
    text,
  );
}

function isGoogleWorkspaceNotConnected(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  return (
    error.code === 'google_workspace_not_connected' ||
    error.message === 'google_workspace_not_connected'
  );
}

async function connectGoogleWorkspace(uiTranslate?: ScaleCopy): Promise<void> {
  const context = 'jaina-report';
  const callbackUrl = new URL('/integrations/callback', window.location.origin);
  callbackUrl.searchParams.set('provider', 'google_workspace');
  callbackUrl.searchParams.set('context', context);
  const sync = await startGoogleWorkspaceSync(callbackUrl.toString());
  const popup = openCenteredPopup(sync.url, 'Connect Google Sheets', 600, 700);
  if (!popup)
    throw uiTranslate
      ? new LocalizedUiError(uiTranslate('jainaExportPopupBlocked'))
      : new Error('Please allow popups for this site and try again.');

  const abortController = new AbortController();
  const timeoutId = window.setTimeout(() => abortController.abort(), 120_000);
  try {
    await waitForOAuthCompletion({
      popup,
      signal: abortController.signal,
      predicate: (message) =>
        message.provider === 'google_workspace' &&
        message.context === context &&
        message.state === sync.state,
    });
  } finally {
    window.clearTimeout(timeoutId);
    abortController.abort();
    try {
      popup.close();
    } catch {
      // Popup may already be closed.
    }
  }
}

export async function exportJainaReportToSheets(
  request: JainaSheetsExportRequest,
  uiTranslate?: ScaleCopy,
): Promise<JainaSheetsExportResponse> {
  try {
    return await exportJainaReportToGoogleSheets(request);
  } catch (error) {
    if (!isGoogleWorkspaceNotConnected(error)) throw error;
  }

  await connectGoogleWorkspace(uiTranslate);
  return exportJainaReportToGoogleSheets(request);
}

export type JainaNativeShareResult = 'shared' | 'cancelled' | 'unsupported';

export async function shareJainaReportFile(
  file: File,
  title: string,
  language: AnswerLanguage = 'en',
): Promise<JainaNativeShareResult> {
  if (!navigator.share || !navigator.canShare?.({ files: [file] })) return 'unsupported';
  try {
    await navigator.share({
      title,
      text: EXPORT_TEXT[language].shareText,
      files: [file],
    });
    return 'shared';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    throw error;
  }
}

export function openJainaReportMailDraft(title: string, language: AnswerLanguage = 'en'): void {
  const params = new URLSearchParams({
    subject: title,
    body: EXPORT_TEXT[language].mailBody,
  });
  window.location.href = `mailto:?${params.toString()}`;
}

export function createJainaReportFilename(now: Date = new Date()): string {
  const safeDate = Number.isNaN(now.getTime()) ? new Date() : now;
  const day = safeDate.toISOString().split('T')[0];
  return `jaina-report-${day}.pdf`;
}

export function createJainaReportHtmlFilename(now: Date = new Date()): string {
  const safeDate = Number.isNaN(now.getTime()) ? new Date() : now;
  const day = safeDate.toISOString().split('T')[0];
  return `jaina-report-${day}.html`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function serializeJsonForScript(value: unknown): string {
  return JSON.stringify(value ?? null)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function renderParagraph(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  return `<p>${escapeHtml(text)
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\n/g, '<br />')}</p>`;
}

function renderKeyValueList(entries: Array<[string, unknown]>): string {
  const rows = entries
    .filter(([, value]) => value !== null && value !== undefined && String(value).trim().length > 0)
    .map(
      ([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`,
    )
    .join('');
  return rows ? `<dl class="kv">${rows}</dl>` : '';
}

function renderHtmlTable(title: string, table: PdfTable): string {
  if (!table.headers.length || !table.rows.length) return '';
  const head = table.headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('');
  const body = table.rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
    .join('');
  return `
    <section class="card">
      <h2>${escapeHtml(title)}</h2>
      <div class="table-wrap">
        <table>
          <thead><tr>${head}</tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    </section>
  `;
}

function renderChartFigure({
  title,
  type,
  payload,
  text,
}: {
  title: unknown;
  type: unknown;
  payload: unknown;
  text: ExportText;
}): string {
  const titleText = String(title || text.chartFallbackTitle);
  const typeText = String(type || 'chart');
  return `
    <div class="chart-visual" data-jaina-chart data-chart-type="${escapeHtml(typeText)}">
      <div class="chart-stage" role="img" aria-label="${escapeHtml(text.chartAria(titleText))}"></div>
      <p class="chart-fallback">${escapeHtml(text.chartEmbedded)}</p>
      <script type="application/json" class="chart-payload">${serializeJsonForScript(payload)}</script>
    </div>
  `;
}

function renderReportShell({
  title,
  language,
  body,
  text,
  dateLocale,
}: {
  title: string;
  language?: string;
  body: string;
  text: ExportText;
  dateLocale: string;
}): string {
  const generatedAt = new Date().toLocaleString(dateLocale);
  return `<!doctype html>
<html lang="${escapeHtml(language || 'en')}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f8f7ff;
      --surface: #ffffff;
      --surface-soft: #f1efff;
      --text: #171429;
      --muted: #605d78;
      --border: #dedaf5;
      --accent: #5a48f9;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #070b16;
        --surface: #0d1424;
        --surface-soft: #151d30;
        --text: #eef0f8;
        --muted: #a9aec2;
        --border: #26304a;
        --accent: #8b7dff;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font: 14px/1.55 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    main { max-width: 1120px; margin: 0 auto; padding: 32px 20px 56px; }
    header.report-header { margin-bottom: 20px; }
    h1 { margin: 0 0 6px; font-size: 28px; line-height: 1.1; letter-spacing: -0.03em; }
    h2 { margin: 0 0 12px; font-size: 16px; letter-spacing: -0.01em; }
    h3 { margin: 0 0 8px; font-size: 13px; }
    p { margin: 0 0 10px; color: var(--muted); }
    .meta { color: var(--muted); font-size: 12px; }
    .card {
      margin: 12px 0;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      padding: 16px;
    }
    .grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }
    .metric { border: 1px solid var(--border); border-radius: 12px; background: var(--surface-soft); padding: 12px; }
    .metric .label { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
    .metric .value { margin-top: 4px; font-size: 20px; font-weight: 700; }
    .pill { display: inline-block; margin: 0 6px 6px 0; border: 1px solid var(--border); border-radius: 999px; padding: 3px 8px; color: var(--muted); font-size: 11px; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border-bottom: 1px solid var(--border); padding: 8px; text-align: left; vertical-align: top; }
    th { color: var(--muted); background: var(--surface-soft); font-weight: 700; }
    ul { margin: 8px 0 0 18px; padding: 0; color: var(--muted); }
    li { margin: 5px 0; }
    .kv { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); margin: 0; }
    .kv div { border: 1px solid var(--border); border-radius: 10px; padding: 9px; background: var(--surface-soft); }
    dt { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
    dd { margin: 4px 0 0; font-weight: 650; }
    .chart-visual {
      margin: 12px 0;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: linear-gradient(180deg, var(--surface-soft), var(--surface));
      padding: 10px;
    }
    .chart-stage svg { display: block; width: 100%; height: auto; min-height: 220px; }
    .chart-fallback { margin: 8px 0 0; font-size: 12px; }
    .chart-empty { min-height: 180px; display: grid; place-items: center; color: var(--muted); }
    .chart-spec pre {
      overflow-x: auto;
      max-height: 240px;
      border-radius: 10px;
      background: var(--surface-soft);
      padding: 10px;
      color: var(--muted);
      font-size: 11px;
    }
  </style>
</head>
<body>
  <main>
    <header class="report-header">
      <h1>${escapeHtml(title)}</h1>
      <div class="meta">${escapeHtml(text.generated)} ${escapeHtml(generatedAt)}${language ? ` · ${escapeHtml(language)}` : ''}</div>
    </header>
    ${body}
  </main>
  <script>
    (function () {
      var TEXT = ${serializeJsonForScript(text.chartScript)};
      function escapeText(value) {
        return String(value).replace(/[&<>]/g, function (char) {
          return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[char];
        });
      }
      var colors = ["#5a48f9", "#0ea5e9", "#f97316", "#16a34a", "#e11d48", "#8b5cf6"];

      function asNumber(value) {
        if (typeof value === "number" && Number.isFinite(value)) return value;
        if (typeof value !== "string") return null;
        var parsed = Number(value.replace(/[$,%x,]/g, ""));
        return Number.isFinite(parsed) ? parsed : null;
      }

      function labelFor(value, index) {
        if (value === null || value === undefined || value === "") return String(index + 1);
        return String(value);
      }

      function pickNumeric(row, preferredKey) {
        if (!row || typeof row !== "object") return null;
        if (preferredKey && asNumber(row[preferredKey]) !== null) return asNumber(row[preferredKey]);
        var preferred = ["spend", "value", "y", "roas", "ctr", "cpc", "cpm", "conversions"];
        for (var i = 0; i < preferred.length; i += 1) {
          if (asNumber(row[preferred[i]]) !== null) return asNumber(row[preferred[i]]);
        }
        for (var key in row) {
          if (Object.prototype.hasOwnProperty.call(row, key) && asNumber(row[key]) !== null) return asNumber(row[key]);
        }
        return null;
      }

      function normalizeFromRows(rows, categoryKey, valueKey, name) {
        if (!Array.isArray(rows)) return [];
        var points = rows
          .map(function (row, index) {
            var y = pickNumeric(row, valueKey);
            if (y === null) return null;
            var x = row && typeof row === "object" ? row[categoryKey] || row.date || row.label || row.name || row.campaign || row.title : null;
            return { x: labelFor(x, index), y: y };
          })
          .filter(Boolean);
        return points.length > 0 ? [{ label: name || valueKey || TEXT.value, points: points }] : [];
      }

      function normalizePayload(payload) {
        var chart = payload && payload.chart ? payload.chart : payload;
        if (!chart || typeof chart !== "object") return [];
        var categoryKey = payload.category_key || chart.category_key || "date";
        var valueKey = payload.value_key || chart.value_key || "value";
        var labels = Array.isArray(chart.labels) ? chart.labels : [];
        var datasets = Array.isArray(chart.datasets) ? chart.datasets : [];
        if (datasets.length > 0) {
          return datasets
            .map(function (dataset, datasetIndex) {
              var values = Array.isArray(dataset.data) ? dataset.data : [];
              var points = values
                .map(function (value, index) {
                  var y = asNumber(value);
                  return y === null ? null : { x: labelFor(labels[index], index), y: y };
                })
                .filter(Boolean);
              return { label: dataset.label || TEXT.series + " " + (datasetIndex + 1), points: points };
            })
            .filter(function (series) { return series.points.length > 0; });
        }
        if (Array.isArray(chart.series)) {
          return chart.series
            .map(function (series, seriesIndex) {
              var values = Array.isArray(series.data) ? series.data : Array.isArray(series.values) ? series.values : [];
              var points = values
                .map(function (value, index) {
                  if (value && typeof value === "object") {
                    var yFromRow = pickNumeric(value, valueKey);
                    return yFromRow === null ? null : { x: labelFor(value[categoryKey] || value.x || value.date || value.label, index), y: yFromRow };
                  }
                  var y = asNumber(value);
                  return y === null ? null : { x: labelFor(labels[index], index), y: y };
                })
                .filter(Boolean);
              return { label: series.label || series.name || TEXT.series + " " + (seriesIndex + 1), points: points };
            })
            .filter(function (series) { return series.points.length > 0; });
        }
        if (Array.isArray(chart.data)) {
          return normalizeFromRows(chart.data, categoryKey, valueKey, chart.value_label || valueKey || TEXT.value);
        }
        if (Array.isArray(payload.data)) {
          return normalizeFromRows(payload.data, categoryKey, valueKey, payload.value_label || valueKey || TEXT.value);
        }
        return [];
      }

      function renderChart(container, payload) {
        var chartType = String(container.getAttribute("data-chart-type") || payload.chart_type || payload.type || "line").toLowerCase();
        var series = normalizePayload(payload);
        var stage = container.querySelector(".chart-stage");
        var fallback = container.querySelector(".chart-fallback");
        if (!stage) return;
        if (series.length === 0) {
          stage.innerHTML = '<div class="chart-empty">' + escapeText(TEXT.noData) + '</div>';
          return;
        }

        var width = 860;
        var height = 280;
        var padLeft = 52;
        var padRight = 22;
        var padTop = 20;
        var padBottom = 42;
        var allPoints = series.reduce(function (points, item) { return points.concat(item.points); }, []);
        var min = Math.min.apply(null, allPoints.map(function (point) { return point.y; }));
        var max = Math.max.apply(null, allPoints.map(function (point) { return point.y; }));
        if (min === max) {
          min = min - Math.max(1, Math.abs(min) * 0.15);
          max = max + Math.max(1, Math.abs(max) * 0.15);
        }
        var chartWidth = width - padLeft - padRight;
        var chartHeight = height - padTop - padBottom;
        var longestSeries = series.reduce(function (longest, item) { return item.points.length > longest.points.length ? item : longest; }, series[0]);

        function xFor(index, count) {
          if (count <= 1) return padLeft + chartWidth / 2;
          return padLeft + (index / (count - 1)) * chartWidth;
        }

        function yFor(value) {
          return padTop + chartHeight - ((value - min) / (max - min)) * chartHeight;
        }

        function escapeSvg(value) {
          return String(value).replace(/[&<>"']/g, function (char) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
          });
        }

        var svg = '<svg viewBox="0 0 ' + width + ' ' + height + '" aria-hidden="true">';
        svg += '<rect x="0" y="0" width="' + width + '" height="' + height + '" rx="16" fill="transparent"></rect>';
        for (var tick = 0; tick <= 3; tick += 1) {
          var yTick = padTop + (tick / 3) * chartHeight;
          var value = max - (tick / 3) * (max - min);
          svg += '<line x1="' + padLeft + '" x2="' + (width - padRight) + '" y1="' + yTick + '" y2="' + yTick + '" stroke="currentColor" opacity="0.1"></line>';
          svg += '<text x="10" y="' + (yTick + 4) + '" fill="currentColor" opacity="0.56" font-size="11">' + escapeSvg(value.toLocaleString(undefined, { maximumFractionDigits: 2 })) + '</text>';
        }

        series.forEach(function (item, seriesIndex) {
          var color = colors[seriesIndex % colors.length];
          if (chartType.indexOf("bar") >= 0) {
            var barWidth = Math.max(6, chartWidth / Math.max(item.points.length, 1) / (series.length + 1));
            item.points.forEach(function (point, index) {
              var x = xFor(index, item.points.length) - barWidth / 2 + seriesIndex * Math.min(barWidth, 10);
              var y = yFor(point.y);
              svg += '<rect x="' + x + '" y="' + y + '" width="' + barWidth + '" height="' + (padTop + chartHeight - y) + '" rx="4" fill="' + color + '" opacity="0.82"></rect>';
            });
            return;
          }
          var path = item.points
            .map(function (point, index) {
              var command = index === 0 ? "M" : "L";
              return command + xFor(index, item.points.length).toFixed(2) + " " + yFor(point.y).toFixed(2);
            })
            .join(" ");
          if (chartType.indexOf("area") >= 0) {
            var areaPath = path + " L" + xFor(item.points.length - 1, item.points.length).toFixed(2) + " " + (padTop + chartHeight) + " L" + xFor(0, item.points.length).toFixed(2) + " " + (padTop + chartHeight) + " Z";
            svg += '<path d="' + areaPath + '" fill="' + color + '" opacity="0.14"></path>';
          }
          svg += '<path d="' + path + '" fill="none" stroke="' + color + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path>';
          item.points.forEach(function (point, index) {
            svg += '<circle cx="' + xFor(index, item.points.length) + '" cy="' + yFor(point.y) + '" r="3.2" fill="' + color + '"></circle>';
          });
        });

        var labelIndexes = [0, Math.floor((longestSeries.points.length - 1) / 2), longestSeries.points.length - 1]
          .filter(function (value, index, self) { return value >= 0 && self.indexOf(value) === index; });
        labelIndexes.forEach(function (index) {
          var point = longestSeries.points[index];
          svg += '<text x="' + xFor(index, longestSeries.points.length) + '" y="' + (height - 16) + '" fill="currentColor" opacity="0.56" font-size="11" text-anchor="middle">' + escapeSvg(point.x) + '</text>';
        });
        series.forEach(function (item, index) {
          var x = padLeft + index * 148;
          var y = 16;
          svg += '<circle cx="' + x + '" cy="' + y + '" r="4" fill="' + colors[index % colors.length] + '"></circle>';
          svg += '<text x="' + (x + 10) + '" y="' + (y + 4) + '" fill="currentColor" opacity="0.74" font-size="11">' + escapeSvg(item.label) + '</text>';
        });
        svg += '</svg>';
        stage.innerHTML = svg;
        if (fallback) fallback.hidden = true;
      }

      document.querySelectorAll("[data-jaina-chart]").forEach(function (container) {
        var payloadNode = container.querySelector(".chart-payload");
        if (!payloadNode) return;
        try {
          renderChart(container, JSON.parse(payloadNode.textContent || "{}"));
        } catch (error) {
          var stage = container.querySelector(".chart-stage");
          if (stage) stage.innerHTML = '<div class="chart-empty">' + escapeText(TEXT.failed) + '</div>';
        }
      });
    })();
  </script>
</body>
</html>`;
}

export function formatMetricValueForPdf(
  metric: FrontendCheckpointReport['performance_snapshot'][number],
): string {
  if (!metric || typeof metric !== 'object') return '';
  const typedMetric = metric as {
    value?: unknown;
    format?: string;
    prefix?: string;
    suffix?: string;
  };
  const value = typedMetric.value;
  if (typeof value !== 'number') return String(value);
  if (typedMetric.format === 'currency' || typedMetric.prefix === '$') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(value);
  }
  if (typedMetric.format === 'percentage' || typedMetric.suffix === '%') {
    return `${value}%`;
  }
  const formatted = value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return `${typedMetric.prefix || ''}${formatted}${typedMetric.suffix || ''}`;
}

export function renderReportPdf(
  doc: JainaPdfDocument,
  report: FrontendCheckpointReport,
  fallbackTables: PdfTable[],
) {
  const marginX = 40;
  const marginY = 44;
  const maxWidth = doc.internal.pageSize.getWidth() - marginX * 2;
  const maxY = doc.internal.pageSize.getHeight() - marginY;
  let y = marginY;

  const ensureSpace = (requiredHeight = 16) => {
    if (y + requiredHeight > maxY) {
      doc.addPage();
      y = marginY;
    }
  };

  const addHeading = (text: string, size = 14) => {
    ensureSpace(size + 10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(size);
    doc.text(text, marginX, y);
    y += size + 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
  };

  const addParagraph = (text?: string | null) => {
    if (!text) return;
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(15);
      doc.text(line, marginX, y);
      y += 15;
    }
    y += 4;
  };

  const addBullet = (text: string) => {
    const lines = doc.splitTextToSize(`• ${text}`, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(14);
      doc.text(line, marginX, y);
      y += 14;
    }
  };

  const addTable = (title: string, table: PdfTable) => {
    if (!table.headers.length || !table.rows.length) return;
    addHeading(title, 12);
    addParagraph(table.headers.join(' | '));
    for (const row of table.rows) {
      addParagraph(row.join(' | '));
    }
  };

  const language = answerLanguage(report);
  const text = EXPORT_TEXT[language];
  addHeading(text.reportHeading, 16);
  addParagraph(`${text.generated}: ${new Date().toLocaleString(exportDateLocale(language))}`);
  addParagraph(`${text.language}: ${report.language || 'EN'}`);

  addHeading(text.executiveSummary);
  addParagraph(stripProseMarks(report.executive_summary) || text.noSummary);

  if (report.performance_snapshot.length > 0) {
    addHeading(text.performanceSnapshot);
    for (const metric of report.performance_snapshot) {
      const metricRecord = metric as {
        metric?: string;
        change?: string | number | null;
        context?: string;
        sub_label?: string;
      };
      const metricLabel = metricRecord.metric || text.metric;
      const metricValue = formatMetricValueForPdf(metric);
      const change =
        metricRecord.change === undefined || metricRecord.change === null
          ? ''
          : ` (Δ ${metricRecord.change})`;
      const context =
        metricRecord.context || metricRecord.sub_label
          ? ` — ${metricRecord.context || metricRecord.sub_label}`
          : '';
      addBullet(`${metricLabel}: ${metricValue}${change}${context}`);
    }
    y += 4;
  }

  if (report.sections.length > 0) {
    addHeading(text.strategicInsights);
    for (const section of report.sections) {
      addHeading(`${section.heading} (${section.scope})`, 12);
      addParagraph(section.summary);
      for (const insight of section.highlights) {
        const title = insight.title ? `${insight.title}: ` : '';
        const impact = insight.impact ? ` [${insight.impact}]` : '';
        addBullet(`${title}${insight.text}${impact}`);
      }
      for (let index = 0; index < section.tables.length; index += 1) {
        const table = section.tables[index] as Partial<PdfTable>;
        if (!table || !Array.isArray(table.headers) || !Array.isArray(table.rows)) {
          continue;
        }
        addTable(text.sectionTable(section.heading, index + 1), {
          headers: table.headers.map((header) => String(header)),
          rows: table.rows.map((row) =>
            Array.isArray(row) ? row.map((cell) => String(cell)) : [],
          ),
        });
      }
    }
  }

  if (fallbackTables.length > 0) {
    addHeading(text.detailedData);
    for (let index = 0; index < fallbackTables.length; index += 1) {
      addTable(text.dataTable(index + 1), fallbackTables[index]);
    }
  }

  if (report.strategic_recommendations.length > 0) {
    addHeading(text.priorityRecommendations);
    for (const recommendation of report.strategic_recommendations) {
      const title = recommendation.title || text.recommendation;
      const details = recommendation.rationale || '';
      const tags = [
        recommendation.priority
          ? `${text.priority}: ${priorityWord(recommendation.priority, language)}`
          : '',
        recommendation.expected_impact ? `${text.impact}: ${recommendation.expected_impact}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      addBullet(title);
      addParagraph(details);
      if (tags) addParagraph(tags);
    }
  }
}

export async function downloadJainaReportPdf({
  report,
  fallbackTables,
}: DownloadJainaReportPdfOptions): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  renderReportPdf(doc, report, fallbackTables);
  doc.save(createJainaReportFilename());
}

// V2 report export.
//
// The report is composed node by node into a standalone document (see
// `./export/renderExportDocument`) and handed to the browser's own print engine,
// which writes a real PDF: selectable text, embedded fonts, and charts that stay
// vector SVG at any zoom. The previous implementation rasterized the live DOM with
// html2canvas and sliced the resulting PNG at fixed offsets, which cut through
// charts and table rows and produced a document nobody could search or copy from.
//
// The print dialog is the deliberate cost of that: writing a PDF file silently
// would mean shipping a headless Chromium, and the browser already contains one.

// Loaded on demand. The export engine pulls in the whole document renderer and is
// only reachable from a button click, so it has no business in the /scale route's
// first load — the same reason the previous implementation imported jsPDF lazily.
const exportEngine = () => import('./export/renderExportDocument');

async function withExportDocument<T>(
  options: JainaReportV2ExportOptions,
  use: (handle: ExportDocumentHandle) => T | Promise<T>,
): Promise<T> {
  const { renderExportDocument } = await exportEngine();
  const handle = await renderExportDocument(options);
  try {
    return await use(handle);
  } finally {
    handle.cleanup();
  }
}

export async function downloadJainaReportV2Pdf(options: JainaReportV2ExportOptions): Promise<void> {
  const { renderExportDocument, exportUnopenedMessage } = await exportEngine();
  const handle = await renderExportDocument(options);
  const view = handle.iframe.contentWindow;
  if (!view) {
    handle.cleanup();
    throw new Error(exportUnopenedMessage(options.report));
  }
  // The frame has to outlive print(): Chrome reads the document while the dialog is
  // open, and tearing it down first prints a blank page. `afterprint` fires on both
  // save and cancel; the timeout is the belt for browsers that never fire it.
  view.addEventListener('afterprint', () => handle.cleanup(), { once: true });
  setTimeout(() => handle.cleanup(), PRINT_CLEANUP_DELAY_MS);
  view.focus();
  view.print();
}

export async function createJainaReportV2HtmlFile(
  options: JainaReportV2ExportOptions,
): Promise<File> {
  const { serializeExportDocument } = await exportEngine();
  const html = await withExportDocument(options, (handle) => serializeExportDocument(handle.doc));
  return new File([html], createJainaReportHtmlFilename(), { type: 'text/html;charset=utf-8' });
}

export async function downloadJainaReportV2Html(
  options: JainaReportV2ExportOptions,
): Promise<void> {
  downloadFile(await createJainaReportV2HtmlFile(options));
}

function renderLegacyChartSpecs(report: FrontendCheckpointReport, text: ExportText): string {
  const charts = [...report.graphs, ...report.sections.flatMap((section) => section.graphs)];
  if (charts.length === 0) return '';

  return `
    <section class="card">
      <h2>${escapeHtml(text.charts)}</h2>
      ${charts
        .map((chart, index) => {
          const record = chart as Record<string, unknown>;
          const title = record.title || text.chart(index + 1);
          const type = record.type || record.graph_type || record.chart_type || 'chart';
          return `
            <article class="chart-spec">
              <h3>${escapeHtml(title)}</h3>
              ${renderChartFigure({
                title,
                type,
                payload: {
                  chart: record,
                  chart_type: type,
                  category_key: record.category_key || record.x_axis_key || 'date',
                  value_key: record.value_key || record.y_axis_key || 'value',
                },
                text,
              })}
              ${renderKeyValueList([
                [text.chartType, type],
                [text.xAxis, record.x_axis_label],
                [text.yAxis, record.y_axis_label],
                [
                  text.cachedSources,
                  Array.isArray(record.cached_sources) ? record.cached_sources.join(', ') : '',
                ],
              ])}
              <pre>${escapeHtml(JSON.stringify(record.data ?? record.datasets ?? record.series ?? record.labels ?? {}, null, 2))}</pre>
            </article>
          `;
        })
        .join('')}
    </section>
  `;
}

export function buildJainaReportHtml({
  report,
  fallbackTables,
}: {
  report: FrontendCheckpointReport;
  fallbackTables: PdfTable[];
}): string {
  const language = answerLanguage(report);
  const text = EXPORT_TEXT[language];
  const title = report.report_title || text.analysisTitle;
  const metrics = report.performance_snapshot
    .map((metric) => {
      const record = metric as Record<string, unknown>;
      return `
        <div class="metric">
          <div class="label">${escapeHtml(record.metric || text.metric)}</div>
          <div class="value">${escapeHtml(formatMetricValueForPdf(metric))}</div>
          ${record.change ? `<p>${escapeHtml(`${text.change}: ${record.change}`)}</p>` : ''}
          ${record.context || record.sub_label ? `<p>${escapeHtml(record.context ?? record.sub_label)}</p>` : ''}
        </div>
      `;
    })
    .join('');

  const sections = report.sections
    .map(
      (section) => `
        <section class="card">
          <h2>${escapeHtml(section.heading)}</h2>
          <span class="pill">${escapeHtml(section.scope)}</span>
          ${section.confidence ? `<span class="pill">${escapeHtml(text.confidence)}: ${escapeHtml(section.confidence)}</span>` : ''}
          ${renderParagraph(section.summary)}
          ${
            section.highlights.length > 0
              ? `<h3>${escapeHtml(text.highlights)}</h3><ul>${section.highlights
                  .map(
                    (insight) =>
                      `<li><strong>${escapeHtml(insight.title || insight.category)}</strong>: ${escapeHtml(insight.text)}${insight.impact ? ` (${escapeHtml(insight.impact)})` : ''}</li>`,
                  )
                  .join('')}</ul>`
              : ''
          }
          ${
            section.actions.length > 0
              ? `<h3>${escapeHtml(text.sectionActions)}</h3><ul>${section.actions
                  .map(
                    (action) =>
                      `<li><strong>${escapeHtml(action.title)}</strong>: ${escapeHtml(action.rationale)}${action.expected_impact ? ` (${escapeHtml(action.expected_impact)})` : ''}</li>`,
                  )
                  .join('')}</ul>`
              : ''
          }
        </section>
      `,
    )
    .join('');

  const recommendations = report.strategic_recommendations
    .map(
      (recommendation) => `
        <li>
          <strong>${escapeHtml(recommendation.title)}</strong>
          ${recommendation.priority ? `<span class="pill">${escapeHtml(priorityWord(recommendation.priority, language))}</span>` : ''}
          ${renderParagraph(recommendation.rationale)}
          ${recommendation.expected_impact ? `<p>${escapeHtml(text.expectedImpact)}: ${escapeHtml(recommendation.expected_impact)}</p>` : ''}
        </li>
      `,
    )
    .join('');

  const body = `
    ${
      report.executive_summary
        ? `<section class="card"><h2>${escapeHtml(text.executiveSummary)}</h2>${renderParagraph(stripProseMarks(report.executive_summary))}</section>`
        : ''
    }
    ${metrics ? `<section class="card"><h2>${escapeHtml(text.performanceSnapshot)}</h2><div class="grid">${metrics}</div></section>` : ''}
    ${sections}
    ${renderLegacyChartSpecs(report, text)}
    ${fallbackTables.map((table, index) => renderHtmlTable(text.dataTable(index + 1), table)).join('')}
    ${recommendations ? `<section class="card"><h2>${escapeHtml(text.recommendations)}</h2><ul>${recommendations}</ul></section>` : ''}
    ${
      report.follow_up_questions.length > 0
        ? `<section class="card"><h2>${escapeHtml(text.followUps)}</h2><ul>${report.follow_up_questions.map((question) => `<li>${escapeHtml(question)}</li>`).join('')}</ul></section>`
        : ''
    }
  `;

  return renderReportShell({
    title,
    language: report.language,
    body,
    text,
    dateLocale: exportDateLocale(language),
  });
}

// ---------------------------------------------------------------------------
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function createJainaReportHtmlFile(options: {
  report: FrontendCheckpointReport;
  fallbackTables: PdfTable[];
}): File {
  return new File([buildJainaReportHtml(options)], createJainaReportHtmlFilename(), {
    type: 'text/html;charset=utf-8',
  });
}

export function downloadJainaReportHtml(options: {
  report: FrontendCheckpointReport;
  fallbackTables: PdfTable[];
}) {
  downloadFile(createJainaReportHtmlFile(options));
}
