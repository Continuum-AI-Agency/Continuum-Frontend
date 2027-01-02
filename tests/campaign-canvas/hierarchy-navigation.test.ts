import { describe, expect, test } from 'bun:test';

import { AUDIENCE_HANDLE_ID } from '@/CampaignCanvas/types';
import { getNodeTypeToCreateFromHandle } from '@/CampaignCanvas/types/hierarchyNavigation';

describe('hierarchy navigation by handle direction', () => {
  test('creates the next child type from source handles', () => {
    expect(getNodeTypeToCreateFromHandle('campaign', 'source')).toBe('ad-set');
    expect(getNodeTypeToCreateFromHandle('ad-set', 'source')).toBe('ad');
    expect(getNodeTypeToCreateFromHandle('ad', 'source')).toBe('creative');
    expect(getNodeTypeToCreateFromHandle('creative', 'source')).toBeNull();
  });

  test('creates the previous parent type from target handles', () => {
    expect(getNodeTypeToCreateFromHandle('ad-set', 'target')).toBe('campaign');
    expect(getNodeTypeToCreateFromHandle('ad', 'target')).toBe('ad-set');
    expect(getNodeTypeToCreateFromHandle('creative', 'target')).toBe('ad');
    // An audience has one handle, its source, and it feeds the ad set's audience handle.
    expect(getNodeTypeToCreateFromHandle('audience', 'target')).toBeNull();
    expect(getNodeTypeToCreateFromHandle('audience', 'source')).toBe('ad-set');
    expect(getNodeTypeToCreateFromHandle('ad-set', 'target', AUDIENCE_HANDLE_ID)).toBe('audience');
    expect(getNodeTypeToCreateFromHandle('campaign', 'target')).toBeNull();
  });
});
