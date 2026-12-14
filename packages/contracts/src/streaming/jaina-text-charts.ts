/**
 * Text charts: a table or a chart drawn in characters inside Jaina's prose.
 *
 * Owner, 2026-12-09: "Nunca debería hacer un gráfico en texto. Tenemos un montón de módulos para
 * que Jaina pueda hacer gráficos y evitar tablas o texto." When an answer has data, modules carry
 * it; the prose carries the conclusion and the figures it stands on. Every analyst answer of the
 * 30 days before that decision drew at least one markdown table, and the analyst prompt asked for
 * them ("ranking → a markdown table", "trend → … an ASCII sparkline").
 *
 * Four shapes, one code each:
 * - `md_table`: a GFM table — a header row, then a delimiter row with the same number of cells.
 *   No delimiter row, no table: a campaign named "VENTAS | NOV" in a sentence is prose.
 * - `glyph_bars`: three or more consecutive block or bar glyphs (`███▌`, `■■■`).
 * - `sparkline`: a run of rising and falling block heights (`▁▃▅▇▆`), or a run of four or more
 *   `#`, `=` or `*` beside a number (`Lun ######## 120`). A heading's `####` is not one.
 * - `fenced_block`: a code fence that holds a digit. An answer to a client never needs code, and
 *   every fence in Jaina's answers held a table or bars drawn in characters.
 *
 * ONE transducer finds them, streaming or not: `createTextChartGuard` releases prose a line at a
 * time and never releases a line that belongs to a text chart; `detectTextCharts` is that guard
 * run over a finished text, so the stream, the grader and the finished-prose pass cannot
 * disagree about what a text chart is. Defined here because the Backend strips them and the
 * golden grader and the Frontend count them.
 */

export const TEXT_CHART_CODES = ['md_table', 'glyph_bars', 'sparkline', 'fenced_block'] as const;
export type TextChartCode = (typeof TEXT_CHART_CODES)[number];

export type TextChartSpan = {
  code: TextChartCode;
  /** Offset of the span's first character in the text the guard was given. */
  start: number;
  /** Offset just past the span: its last line's newline when it had one. */
  end: number;
  /** The span's lines, without the final newline. */
  text: string;
  /**
   * Where the span stood in the text the guard released (every step's `text`, concatenated):
   * the prose before it is exactly that text up to here.
   */
  releasedAt: number;
};

/** What one push released: prose that may stream now, and the text charts that closed. */
export type TextChartGuardStep = { text: string; spans: TextChartSpan[] };

export type TextChartGuard = {
  push: (chunk: string) => TextChartGuardStep;
  /** The end of the text: an unfinished line, table or fence is decided as it stands. */
  end: () => TextChartGuardStep;
};

const BAR_GLYPHS = '█▇▆▅▄▃▂▁▉▊▋▌▍▎▏■▪▓▒░▬';
const SPARK_GLYPHS = '▁▂▃▄▅▆▇█';
const GLYPH_RUN = new RegExp(`[${BAR_GLYPHS}]{3,}`, 'gu');
/** Four or more `#`, `=` or `*` touching a number, either side. */
const CHARACTER_BARS = /(\d[\d.,%]*[ \t]{0,2}([#=*])\2{3,})|(([#=*])\4{3,}[ \t]{0,2}[$€]?\d)/;
const HEADING_MARKER = /^\s{0,3}#{1,6}\s/;
const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})/;
const DIGIT = /\d/;

/** A sparkline changes height at least twice; a bar is one glyph repeated, maybe a partial end. */
const isSparkRun = (run: string): boolean => {
  const glyphs = [...run];
  if (!glyphs.every((glyph) => SPARK_GLYPHS.includes(glyph))) return false;
  let changes = 0;
  for (let index = 1; index < glyphs.length; index += 1) {
    if (glyphs[index] !== glyphs[index - 1]) changes += 1;
  }
  return changes >= 2;
};

/** The chart a single line draws in characters, or null for a line of prose. */
const lineChartCodeOf = (line: string): TextChartCode | null => {
  const runs = line.match(GLYPH_RUN) ?? [];
  if (runs.length > 0) return runs.every(isSparkRun) ? 'sparkline' : 'glyph_bars';
  const bars = CHARACTER_BARS.exec(line);
  if (!bars) return null;
  // A heading may open with "####" and carry a number ("#### 2. Acción"): that is a heading.
  const char = bars[2] ?? bars[4];
  if (char === '#' && HEADING_MARKER.test(line) && line.trimStart().startsWith(bars[0].trim())) {
    return null;
  }
  return 'sparkline';
};

/** A GFM row's cells, outer pipes removed; an escaped `\|` stays inside its cell. */
export const tableCellsOf = (line: string): string[] => {
  let body = line.trim();
  if (body.startsWith('|')) body = body.slice(1);
  if (body.endsWith('|') && !body.endsWith('\\|')) body = body.slice(0, -1);
  const cells: string[] = [];
  let current = '';
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (char === '\\' && body[index + 1] === '|') {
      current += '|';
      index += 1;
    } else if (char === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
};

const DELIMITER_CELL = /^:?-+:?$/;

/** A delimiter row: pipes, and every cell only hyphens with optional alignment colons. */
const isDelimiterRow = (line: string): boolean =>
  line.includes('|') && tableCellsOf(line).every((cell) => DELIMITER_CELL.test(cell));

const isTableRow = (line: string): boolean => line.trim().length > 0 && line.includes('|');

const isBlank = (line: string): boolean => line.trim().length === 0;

type HeldLine = { line: string; raw: string; start: number; end: number };
type OpenSpan = { code: TextChartCode; start: number; end: number; lines: string[] };
type OpenFence = OpenSpan & { marker: string; raws: string[] };

const closesFence = (line: string, marker: string): boolean => {
  const trimmed = line.trim();
  if (trimmed.length < marker.length) return false;
  return [...trimmed].every((char) => char === marker[0]);
};

export const createTextChartGuard = (): TextChartGuard => {
  let partial = '';
  let offset = 0;
  let header: HeldLine | null = null;
  let table: OpenSpan | null = null;
  let fence: OpenFence | null = null;
  let drawn: OpenSpan | null = null;
  // Prose around a removed chart: the blank line after it is dropped when the prose before it
  // already ended on one, so removing a chart never leaves a widening gap.
  let releasedEndsBlank = true;
  let afterChart = false;
  let out = '';
  let released = 0;
  let spans: TextChartSpan[] = [];

  const emitSpan = (span: OpenSpan): void => {
    spans.push({
      code: span.code,
      start: span.start,
      end: span.end,
      text: span.lines.join('\n'),
      releasedAt: released,
    });
    afterChart = true;
  };

  const release = (held: HeldLine): void => {
    const blank = isBlank(held.line);
    if (blank && afterChart && releasedEndsBlank) return;
    out += held.raw;
    released += held.raw.length;
    releasedEndsBlank = blank;
    if (!blank) afterChart = false;
  };

  const closeDrawn = (): void => {
    if (!drawn) return;
    emitSpan(drawn);
    drawn = null;
  };

  const closeTable = (): void => {
    if (!table) return;
    emitSpan(table);
    table = null;
  };

  const closeFence = (): void => {
    if (!fence) return;
    const open = fence;
    fence = null;
    if (open.lines.some((line) => DIGIT.test(line))) {
      emitSpan(open);
      return;
    }
    // A fence with no figure in it draws nothing: it streams as written.
    open.raws.forEach((raw, index) => {
      release({ line: open.lines[index] ?? '', raw, start: open.start, end: open.end });
    });
  };

  /** A line that is neither a fence nor a table row: prose, or a chart drawn on one line. */
  const ordinary = (held: HeldLine): void => {
    const code = lineChartCodeOf(held.line);
    if (!code) {
      closeDrawn();
      release(held);
      return;
    }
    if (drawn && drawn.code === code && drawn.end === held.start) {
      drawn.lines.push(held.line);
      drawn.end = held.end;
      return;
    }
    closeDrawn();
    drawn = { code, start: held.start, end: held.end, lines: [held.line] };
  };

  const onLine = (held: HeldLine): void => {
    const { line } = held;
    if (fence) {
      fence.lines.push(line);
      fence.raws.push(held.raw);
      fence.end = held.end;
      if (closesFence(line, fence.marker)) closeFence();
      return;
    }
    if (table) {
      if (isTableRow(line)) {
        table.lines.push(line);
        table.end = held.end;
        return;
      }
      closeTable();
    }
    if (header) {
      const candidate = header;
      header = null;
      if (
        isDelimiterRow(line) &&
        tableCellsOf(line).length === tableCellsOf(candidate.line).length
      ) {
        closeDrawn();
        table = {
          code: 'md_table',
          start: candidate.start,
          end: held.end,
          lines: [candidate.line, line],
        };
        return;
      }
      ordinary(candidate);
    }
    const opened = FENCE_OPEN.exec(line);
    if (opened) {
      closeDrawn();
      fence = {
        code: 'fenced_block',
        marker: opened[1] ?? '```',
        start: held.start,
        end: held.end,
        lines: [line],
        raws: [held.raw],
      };
      return;
    }
    // Any line with a pipe may be a table's header: it waits for the next line to decide.
    if (isTableRow(line) && !isDelimiterRow(line)) {
      header = held;
      return;
    }
    ordinary(held);
  };

  const takeStep = (): TextChartGuardStep => {
    const step = { text: out, spans };
    out = '';
    spans = [];
    return step;
  };

  return {
    push(chunk) {
      partial += chunk;
      let newline = partial.indexOf('\n');
      while (newline >= 0) {
        const raw = partial.slice(0, newline + 1);
        onLine({ line: raw.slice(0, -1), raw, start: offset, end: offset + raw.length });
        offset += raw.length;
        partial = partial.slice(newline + 1);
        newline = partial.indexOf('\n');
      }
      return takeStep();
    },
    end() {
      if (partial.length > 0) {
        const raw = partial;
        partial = '';
        onLine({ line: raw, raw, start: offset, end: offset + raw.length });
        offset += raw.length;
      }
      if (header) {
        const candidate = header;
        header = null;
        ordinary(candidate);
      }
      closeTable();
      closeFence();
      closeDrawn();
      return takeStep();
    },
  };
};

/** Every text chart in a finished text, in order. */
export const detectTextCharts = (text: string): TextChartSpan[] => {
  const guard = createTextChartGuard();
  return [...guard.push(text).spans, ...guard.end().spans];
};

/** A finished text without its text charts, and the charts it lost. */
export const withoutTextCharts = (text: string): { text: string; spans: TextChartSpan[] } => {
  const guard = createTextChartGuard();
  const first = guard.push(text);
  const last = guard.end();
  return { text: first.text + last.text, spans: [...first.spans, ...last.spans] };
};

/** Counts by code, every code present (zero included). */
export const countTextCharts = (
  spans: readonly Pick<TextChartSpan, 'code'>[],
): Record<TextChartCode, number> => {
  const counts = Object.fromEntries(TEXT_CHART_CODES.map((code) => [code, 0])) as Record<
    TextChartCode,
    number
  >;
  for (const span of spans) counts[span.code] += 1;
  return counts;
};

export type ParsedTextTable = {
  headers: string[];
  /** Per column, from the delimiter row's colons. */
  align: Array<'left' | 'center' | 'right'>;
  rows: string[][];
};

/** Inline markdown a cell does not need once it is a cell: bold, italics and code ticks. */
const plainCell = (cell: string): string =>
  cell
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|[^\w*])\*(?!\s)(.+?)(?<!\s)\*(?!\w)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(new RegExp(`[${BAR_GLYPHS}]{3,}`, 'gu'), '')
    .replace(/\s{2,}/g, ' ')
    .trim();

/**
 * A `md_table` span as data: its headers, alignment and rows, each row as many cells as the
 * header (a short row is padded, a long one cut — GFM renders it that way too).
 */
export const parseMarkdownTable = (text: string): ParsedTextTable | null => {
  const lines = text.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length < 2 || !isDelimiterRow(lines[1] ?? '')) return null;
  const headers = tableCellsOf(lines[0] ?? '').map(plainCell);
  const align = tableCellsOf(lines[1] ?? '').map((cell) =>
    cell.startsWith(':') && cell.endsWith(':') ? 'center' : cell.endsWith(':') ? 'right' : 'left',
  ) as ParsedTextTable['align'];
  const rows = lines.slice(2).map((line) => {
    const cells = tableCellsOf(line).map(plainCell);
    return headers.map((_, index) => cells[index] ?? '');
  });
  return { headers, align, rows };
};
