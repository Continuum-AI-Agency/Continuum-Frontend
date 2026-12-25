import { describe, expect, it } from 'bun:test';

import en from '../../../../messages/organic/en.json';
import es from '../../../../messages/organic/es.json';
import pt from '../../../../messages/organic/pt-BR.json';
import { formatOrganicToolName } from './organicToolLabels';

describe('formatOrganicToolName', () => {
  it('uses stable labels for dashboard pack and analytics tools', () => {
    expect(formatOrganicToolName('summarizeOrganicDashboardData')).toBe('Dashboard data pack');
    expect(formatOrganicToolName('getFacebookOrganicAnalytics')).toBe('Facebook analytics');
  });

  it('falls back to readable labels for unknown tool names', () => {
    expect(formatOrganicToolName('unknown_tool-name')).toBe('Unknown Tool Name');
    expect(formatOrganicToolName('customOrganicTool')).toBe('Custom Organic Tool');
  });

  it('names a tool the reader sees in every language, never the generic word', () => {
    // One per kind of work: a read, a write, a background job, a repaired call.
    for (const tool of ['getBrandIntegrationSummary', 'updateDraft', 'delegateWork', 'toolUnavailable'])
      for (const messages of [en, es, pt]) {
        const label = formatOrganicToolName(tool, (key) => messages[key]);
        expect(label).toBeTruthy();
        expect(label).not.toBe(messages.toolUnknown);
      }
  });
});
