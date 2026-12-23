// A canvas read as a document (stage 7): sections in reading order, the brief as the cover, each
// module's window and source. Invented fixtures from the Live gallery (public repo).

import { describe, expect, it } from 'bun:test';
import type { LiveModule } from '@continuum/contracts';
import { galleryCanvas } from '../__gallery__/canvas';
import {
  canvasDocumentOf,
  latestAsOf,
  moduleSourceOf,
  moduleWindowOf,
  readableTool,
} from './document';

const { modules, order } = galleryCanvas('en');
const base = modules[1] as LiveModule;

describe('canvasDocumentOf', () => {
  it('puts the ready brief on the cover and every other module in exactly one section', () => {
    const document = canvasDocumentOf(modules, order);
    expect(document.brief?.module.type).toBe('home-brief');
    const placed = document.sections.flatMap((section) => section.modules.map((m) => m.id));
    expect(new Set(placed).size).toBe(placed.length);
    expect(placed).not.toContain(document.brief?.module.id);
    expect(placed.length).toBe(modules.length - 1);
  });

  it('reads key figures first, then highlights, then the families', () => {
    const kinds = canvasDocumentOf(modules, order).sections.map((section) => section.kind);
    expect(kinds[0]).toBe('kpis');
    expect(kinds[1]).toBe('lead');
    expect(kinds.slice(2).every((kind) => kind === 'family')).toBe(true);
  });

  it('keeps a headline that is not a brief, leading the highlights', () => {
    const withoutBrief = modules.filter((module) => module.type !== 'home-brief');
    const document = canvasDocumentOf(
      withoutBrief,
      order.filter((id) => withoutBrief.some((m) => m.id === id)),
    );
    expect(document.brief).toBeNull();
    const placed = document.sections.flatMap((section) => section.modules);
    expect(placed.length).toBe(withoutBrief.length);
  });

  it('leaves removed modules out and an empty canvas empty', () => {
    const removed = modules.map((module) => ({ ...module, state: 'removed' as const }));
    expect(canvasDocumentOf(removed, order)).toEqual({ brief: null, sections: [] });
  });
});

describe('moduleWindowOf', () => {
  const at = (params: Record<string, string>, range?: string) => ({
    params,
    spec: { ...base.spec, ...(range ? { range } : {}) },
  });
  it('reads day windows, months and date ranges', () => {
    expect(moduleWindowOf(at({ range: 'last_7d' }))).toEqual({ kind: 'days', days: 7 });
    expect(moduleWindowOf(at({}, 'last_30d'))).toEqual({ kind: 'days', days: 30 });
    expect(moduleWindowOf(at({ range: 'last_month' }))).toEqual({
      kind: 'month',
      month: 'last_month',
    });
    expect(moduleWindowOf(at({}, '2026-11-01..2026-11-30'))).toEqual({
      kind: 'dates',
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(moduleWindowOf(at({ since: '2026-11-01', until: '2026-11-15' }))).toEqual({
      kind: 'dates',
      from: '2026-11-01',
      to: '2026-11-15',
    });
  });
  it('names no window when the read has none', () => {
    expect(moduleWindowOf(at({}))).toBeNull();
    expect(moduleWindowOf(at({ range: 'lifetime' }))).toBeNull();
  });
});

describe('moduleSourceOf', () => {
  it('names the platform, the tool and when the figures are true as of', () => {
    const module = {
      params: { platform: 'meta' },
      spec: { tool: 'analytics_query', args: {} },
      envelope: {
        status: 'ready' as const,
        asOf: '2026-12-01T12:00:00.000Z',
        source: { surface: 'mcp' as const },
      },
    };
    expect(moduleSourceOf(module)).toEqual({
      platform: 'meta',
      tool: 'analytics_query',
      asOf: '2026-12-01T12:00:00.000Z',
    });
  });
  it('falls back to the envelope source and says nothing it does not know', () => {
    const module = {
      params: {},
      spec: { tool: ' ', args: {} },
      envelope: { status: 'pending' as const, source: { surface: 'http' as const, tool: 'reads' } },
    };
    expect(moduleSourceOf(module)).toEqual({ platform: null, tool: 'reads', asOf: null });
  });
  it('reads a tool id as words', () => {
    expect(readableTool('analytics_query')).toBe('analytics query');
    expect(readableTool('paid-account--read')).toBe('paid account read');
  });
});

describe('latestAsOf', () => {
  it('is the latest moment any figure is true as of', () => {
    const at = (asOf: string | undefined, updatedAt: string) => ({
      envelope: { ...base.envelope, asOf },
      updatedAt,
    });
    expect(
      latestAsOf([
        at('2026-11-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z'),
        at(undefined, '2026-11-20T00:00:00.000Z'),
      ]),
    ).toBe('2026-11-20T00:00:00.000Z');
    expect(latestAsOf([])).toBeNull();
  });
});
