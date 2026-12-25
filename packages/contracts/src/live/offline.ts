// Continuum Live — offline sales (V2, F37: the funnel through WhatsApp to the sale).
//
// One standard (decision): a CSV a brand uploads — date, channel, leads or conversations,
// appointments, sales, revenue — stored per brand in `public.live_offline_sales`
// (20261204000300_live_v2_offline_sales.sql), plus a brand's existing synced sales sheet mapped
// onto the same row (`source = 'synced_sheet'`). CRM/API connectors come later. A count the file did
// not carry is null (not measured), never 0.
//
// parseOfflineSalesCsv is the one parser: the Backend stores what it accepts, the Frontend can
// preview the same verdicts before upload. Headers are read in English or Spanish.

import { z } from 'zod';

export const liveOfflineSalesSourceSchema = z.enum(['csv', 'synced_sheet']);
export type LiveOfflineSalesSource = z.infer<typeof liveOfflineSalesSourceSchema>;

const countSchema = z.number().int().nonnegative().nullable();

export const offlineSalesRowSchema = z.object({
  /** YYYY-MM-DD. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Where the sale was worked ("whatsapp", "tienda", "teléfono"), lower-cased and trimmed. */
  channel: z.string().min(1).max(60),
  leads: countSchema,
  conversations: countSchema,
  appointments: countSchema,
  sales: countSchema,
  revenue: z.number().nonnegative().nullable(),
  /** ISO 4217. */
  currency: z.string().length(3),
});
export type OfflineSalesRow = z.infer<typeof offlineSalesRowSchema>;

export const offlineSalesRejectionSchema = z.object({
  /** 1-based line in the file (the header is line 1). */
  line: z.number().int().positive(),
  reason: z.string().min(1),
});
export type OfflineSalesRejection = z.infer<typeof offlineSalesRejectionSchema>;

// --- HTTP ------------------------------------------------------------------------------------

/** POST LIVE_HTTP_PATHS.offlineSales — the file's text, at most 2 MB. Flat. */
export const offlineSalesUploadRequestSchema = z.object({
  brandId: z.string().uuid(),
  filename: z.string().min(1).max(200),
  csv: z.string().min(1).max(2_000_000),
  /** Used for rows whose file has no currency column. */
  defaultCurrency: z.string().length(3),
});
export type OfflineSalesUploadRequest = z.infer<typeof offlineSalesUploadRequestSchema>;

export const offlineSalesUploadResponseSchema = z.object({
  /** Rows written (inserted or replacing the same date + channel). */
  accepted: z.number().int().nonnegative(),
  /** How many of those replaced a row already stored. */
  replaced: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative(),
  /** The first rejections, line by line (at most 50). */
  rejected: z.array(offlineSalesRejectionSchema).max(50),
  /** The dates the accepted rows cover; null when none was accepted. */
  from: z.string().nullable(),
  to: z.string().nullable(),
  channels: z.array(z.string()),
});
export type OfflineSalesUploadResponse = z.infer<typeof offlineSalesUploadResponseSchema>;

/** GET LIVE_HTTP_PATHS.offlineSales ?brandId=&from=&to= */
export const offlineSalesListResponseSchema = z.object({
  rows: z.array(offlineSalesRowSchema.extend({ source: liveOfflineSalesSourceSchema })),
});
export type OfflineSalesListResponse = z.infer<typeof offlineSalesListResponseSchema>;

// --- the parser ------------------------------------------------------------------------------

type Column =
  | 'date'
  | 'channel'
  | 'leads'
  | 'conversations'
  | 'appointments'
  | 'sales'
  | 'revenue'
  | 'currency';

const HEADER_ALIASES: Record<Column, readonly string[]> = {
  date: ['date', 'fecha', 'dia', 'day'],
  channel: ['channel', 'canal', 'fuente', 'source'],
  leads: ['leads', 'prospectos', 'lead'],
  conversations: ['conversations', 'conversaciones', 'chats', 'mensajes', 'conversation'],
  appointments: ['appointments', 'citas', 'agendas', 'agendados', 'appointment'],
  sales: ['sales', 'ventas', 'cierres', 'altas', 'sale'],
  revenue: ['revenue', 'ingresos', 'monto', 'importe', 'facturacion', 'ventas_monto'],
  currency: ['currency', 'moneda', 'divisa'],
};

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s-]+/g, '_');
}

/** RFC 4180-ish: quoted fields, doubled quotes, the given delimiter. */
function splitLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) {
      cells.push(cell);
      cell = '';
    } else cell += char;
  }
  cells.push(cell);
  return cells.map((value) => value.trim());
}

function detectDelimiter(header: string): string {
  const counts = [',', ';', '\t'].map((d) => [d, header.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0]?.[1] ? counts[0][0] : ',';
}

/** "1.234,50", "1,234.50", "$ 1 234", "1234" → a number; null for an empty cell; NaN for junk. */
export function parseOfflineNumber(raw: string): number | null {
  const text = raw.replace(/[^\d.,-]/g, '');
  if (text === '' || text === '-') return raw.trim() === '' ? null : Number.NaN;
  const lastDot = text.lastIndexOf('.');
  const lastComma = text.lastIndexOf(',');
  let normalized = text;
  if (lastDot >= 0 && lastComma >= 0) {
    normalized =
      lastComma > lastDot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const decimals = text.length - lastComma - 1;
    normalized =
      decimals === 3 && text.split(',').length >= 2
        ? text.replace(/,/g, '')
        : text.replace(',', '.');
  } else if (lastDot >= 0 && (text.split('.').length > 2 || text.length - lastDot - 1 === 3)) {
    // "1.234.567" or "1.234": dots group thousands (money never carries three decimals).
    normalized = text.replace(/\./g, '');
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : Number.NaN;
}

/** YYYY-MM-DD, or DD/MM/YYYY and D-M-YYYY (day first, as Latin America writes it). */
export function parseOfflineDate(raw: string): string | null {
  const text = raw.trim();
  let year: number;
  let month: number;
  let day: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  const dayFirst = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (dayFirst) {
    day = Number(dayFirst[1]);
    month = Number(dayFirst[2]);
    year = Number(dayFirst[3]);
  } else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

export type OfflineSalesParse = {
  rows: OfflineSalesRow[];
  rejected: OfflineSalesRejection[];
  /** Header problems that stop the whole file (no date or channel column). */
  fatal: string | null;
};

export function parseOfflineSalesCsv(text: string, defaultCurrency: string): OfflineSalesParse {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const headerLine = lines[0] ?? '';
  const delimiter = detectDelimiter(headerLine);
  const headers = splitLine(headerLine, delimiter).map(normalizeHeader);
  const index = {} as Record<Column, number>;
  for (const column of Object.keys(HEADER_ALIASES) as Column[]) {
    index[column] = headers.findIndex((header) => HEADER_ALIASES[column].includes(header));
  }
  if (index.date < 0 || index.channel < 0) {
    return { rows: [], rejected: [], fatal: 'The file needs a date column and a channel column.' };
  }
  if (
    [index.leads, index.conversations, index.appointments, index.sales, index.revenue].every(
      (i) => i < 0,
    )
  ) {
    return {
      rows: [],
      rejected: [],
      fatal: 'The file needs at least one of: leads, conversations, appointments, sales, revenue.',
    };
  }
  const rows: OfflineSalesRow[] = [];
  const rejected: OfflineSalesRejection[] = [];
  const seen = new Set<string>();
  lines.slice(1).forEach((line, offset) => {
    const lineNumber = offset + 2;
    if (line.trim() === '') return;
    const cells = splitLine(line, delimiter);
    const cell = (column: Column) => (index[column] >= 0 ? (cells[index[column]] ?? '') : '');
    const date = parseOfflineDate(cell('date'));
    if (!date) {
      rejected.push({ line: lineNumber, reason: `unreadable date "${cell('date')}"` });
      return;
    }
    const channel = cell('channel').toLowerCase();
    if (!channel) {
      rejected.push({ line: lineNumber, reason: 'no channel' });
      return;
    }
    const numbers: Record<
      'leads' | 'conversations' | 'appointments' | 'sales' | 'revenue',
      number | null
    > = {
      leads: null,
      conversations: null,
      appointments: null,
      sales: null,
      revenue: null,
    };
    for (const column of Object.keys(numbers) as (keyof typeof numbers)[]) {
      const value = parseOfflineNumber(cell(column));
      if (value !== null && (Number.isNaN(value) || value < 0)) {
        rejected.push({ line: lineNumber, reason: `unreadable ${column} "${cell(column)}"` });
        return;
      }
      if (value !== null && column !== 'revenue' && !Number.isInteger(value)) {
        rejected.push({ line: lineNumber, reason: `${column} must be a whole number` });
        return;
      }
      numbers[column] = value;
    }
    if (Object.values(numbers).every((value) => value === null)) {
      rejected.push({ line: lineNumber, reason: 'no figure on the line' });
      return;
    }
    const currency = (cell('currency') || defaultCurrency).toUpperCase();
    const key = `${date}|${channel}`;
    if (seen.has(key)) {
      rejected.push({ line: lineNumber, reason: `${date} ${channel} appears twice in the file` });
      return;
    }
    const parsed = offlineSalesRowSchema.safeParse({ date, channel, ...numbers, currency });
    if (!parsed.success) {
      rejected.push({ line: lineNumber, reason: parsed.error.issues[0]?.message ?? 'invalid row' });
      return;
    }
    seen.add(key);
    rows.push(parsed.data);
  });
  return { rows, rejected, fatal: null };
}
