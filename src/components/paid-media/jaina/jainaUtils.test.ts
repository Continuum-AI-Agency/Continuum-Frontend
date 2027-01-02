import { describe, expect, it } from 'bun:test';

import { frontendCheckpointReportSchema } from '@/lib/jaina/schemas';
import {
  extractRenderableFallbackFromReport,
  extractRenderableFallbackFromStructuredContent,
  formatStageLabel,
  formatToolLabel,
  getReportSummary,
  resolveReportSignal,
} from './jainaUtils';

describe('extractRenderableFallbackFromStructuredContent', () => {
  it('extracts summary, sections, and recommendations from checkpoint json', () => {
    const content = JSON.stringify({
      checkpoint_report: {
        report_metadata: {
          title: 'Weekly Summary',
        },
        blocks: [
          {
            category: 'summary_breakdown',
            scope: 'account',
            title: 'Performance Summary',
            summary: 'Account performance is stable with room to scale.',
            highlights: [
              {
                text: 'ROAS improved by 12% week over week.',
              },
            ],
            actions: [
              {
                title: 'Scale top campaign',
                rationale: 'Best blend of spend and return this week.',
              },
            ],
            tables: [],
            cached_sources: [],
          },
        ],
      },
    });

    const fallback = extractRenderableFallbackFromStructuredContent(content);

    expect(fallback).toContain('Weekly Summary');
    expect(fallback).toContain('Performance Summary');
    expect(fallback).toContain('ROAS improved by 12%');
    expect(fallback).toContain('Scale top campaign');
  });
});

describe('extractRenderableFallbackFromReport', () => {
  it('extracts direct answer content', () => {
    const fallback = extractRenderableFallbackFromReport({
      type: 'direct_answer',
      content: 'Use broad match with CPA guardrails.',
    });

    expect(fallback).toBe('Use broad match with CPA guardrails.');
  });
});

describe('resolveReportSignal', () => {
  const progressEntry = (data?: Record<string, unknown>) => ({
    stage: 'thinking',
    at: '2026-03-01T00:00:00.000Z',
    ...(data === undefined ? {} : { data }),
  });

  it('is false with no arguments, empty inputs, and records that carry no signal', () => {
    expect(resolveReportSignal()).toBe(false);
    expect(resolveReportSignal([], [])).toBe(false);
    expect(resolveReportSignal([progressEntry({ note: 'report' })], [{ title: 'report' }])).toBe(
      false,
    );
  });

  it('reads the signal from a record under every key the wire has used', () => {
    for (const key of [
      'render_as',
      'renderAs',
      'render_mode',
      'render_as_report',
      'renderAsReport',
      'output_format',
      'report_view',
    ]) {
      expect(resolveReportSignal([], [{ [key]: 'report' }])).toBe(true);
      expect(resolveReportSignal([], [{ [key]: true }])).toBe(true);
    }
  });

  it('reads the signal from the data of a progress entry', () => {
    expect(resolveReportSignal([progressEntry({ renderAsReport: true })])).toBe(true);
    expect(resolveReportSignal([progressEntry({ render_as: 'report' })], [])).toBe(true);
  });

  it('matches the word report in any letter case', () => {
    expect(resolveReportSignal([], [{ render_as: 'REPORT' }])).toBe(true);
    expect(resolveReportSignal([], [{ output_format: 'Report' }])).toBe(true);
  });

  it('ignores values that do not ask for a report', () => {
    for (const value of ['table', 'text', '', 'true', false, 1, 0, null, undefined, ['report']]) {
      expect(resolveReportSignal([], [{ render_as: value }])).toBe(false);
      expect(resolveReportSignal([progressEntry({ render_as: value })], [])).toBe(false);
    }
  });

  it('finds the signal in any position, in either source', () => {
    expect(
      resolveReportSignal(
        [progressEntry({ step: 1 }), progressEntry(), progressEntry({ report_view: true })],
        [{ render_as: 'table' }],
      ),
    ).toBe(true);
    expect(
      resolveReportSignal([progressEntry()], [{ summary: 'x' }, { render_mode: 'report' }]),
    ).toBe(true);
  });

  it('tolerates progress entries with missing or null data', () => {
    const noData = progressEntry();
    const nullData = { ...progressEntry(), data: null } as unknown as typeof noData;
    expect(resolveReportSignal([noData, nullData])).toBe(false);
  });
});

describe('getReportSummary', () => {
  type ReportInput = Parameters<typeof getReportSummary>[0];

  it('returns an empty string when there is no report', () => {
    expect(getReportSummary(null)).toBe('');
  });

  it('returns the content of a direct answer, unchanged', () => {
    expect(getReportSummary({ type: 'direct_answer', content: 'El gasto subió 12%.' })).toBe(
      'El gasto subió 12%.',
    );
    expect(getReportSummary({ type: 'direct_answer', content: '  padded  ' })).toBe('  padded  ');
    expect(getReportSummary({ type: 'direct_answer', content: '' })).toBe('');
  });

  it('returns the executive summary of a checkpoint report', () => {
    const report = frontendCheckpointReportSchema.parse({
      report_title: 'Weekly review',
      executive_summary: 'Spend held at $1,234.50 MXN and results rose.',
    });
    expect(getReportSummary(report)).toBe('Spend held at $1,234.50 MXN and results rose.');
  });

  it('returns an empty string for a checkpoint report without an executive summary', () => {
    expect(getReportSummary(frontendCheckpointReportSchema.parse({}))).toBe('');
    const partial = { report_title: 'Untitled' } as unknown as ReportInput;
    expect(getReportSummary(partial)).toBe('');
  });

  it('does not read other summary-like fields or section summaries', () => {
    const report = frontendCheckpointReportSchema.parse({
      sections: [{ heading: 'Account', scope: 'account', summary: 'Section summary' }],
    });
    expect(getReportSummary(report)).toBe('');
    const legacy = { summary: 'Legacy field' } as unknown as ReportInput;
    expect(getReportSummary(legacy)).toBe('');
  });

  it('treats a typed payload that is not a direct answer as a checkpoint report', () => {
    const other = {
      type: 'checkpoint',
      executive_summary: 'From the report',
    } as unknown as ReportInput;
    expect(getReportSummary(other)).toBe('From the report');
  });
});

describe('formatStageLabel', () => {
  it('names the routing stages', () => {
    expect(formatStageLabel('router')).toBe('Consulting the Council');
    expect(formatStageLabel('routing')).toBe('Consulting the Council');
  });

  it('capitalizes the thinking stage', () => {
    expect(formatStageLabel('thinking')).toBe('Thinking');
  });

  it('turns every underscore of any other stage into a space', () => {
    expect(formatStageLabel('tool_start')).toBe('tool start');
    expect(formatStageLabel('synthesis_start_retry')).toBe('synthesis start retry');
    expect(formatStageLabel('done')).toBe('done');
  });

  it('returns an empty stage as is and matches names exactly', () => {
    expect(formatStageLabel('')).toBe('');
    expect(formatStageLabel('Router')).toBe('Router');
    expect(formatStageLabel('THINKING')).toBe('THINKING');
  });
});

describe('formatToolLabel', () => {
  it('names the router tool', () => {
    expect(formatToolLabel('router')).toBe('Consulting the Council');
  });

  it('turns every underscore of a tool name into a space', () => {
    expect(formatToolLabel('get_key_metrics')).toBe('get key metrics');
    expect(formatToolLabel('search')).toBe('search');
  });

  it('only special-cases the exact router name', () => {
    expect(formatToolLabel('routing')).toBe('routing');
    expect(formatToolLabel('Router')).toBe('Router');
    expect(formatToolLabel('')).toBe('');
  });
});
