// The reader's view in Live is their role on the brand, never this browser: a client always gets the
// client's view, the agency its own, and an owner or admin may preview the client's («Ver como
// cliente») for one brand, in this tab's memory only, so a reload ends it.

import { afterEach, describe, expect, it } from 'bun:test';
import {
  audienceOfRole,
  canPreviewAsClient,
  isClientPreview,
  liveRoleOf,
  liveViewOf,
  sessionRoleFor,
  startClientPreview,
  stopClientPreview,
  subscribeClientPreview,
  withClientView,
} from './clientView';

const BRAND = '00000000-0000-4000-8000-0000000000b1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';

afterEach(() => stopClientPreview());

describe('liveRoleOf', () => {
  it('reads the five roles, the legacy editor as operator, and nothing else', () => {
    for (const role of ['owner', 'admin', 'operator', 'viewer', 'client'] as const)
      expect(liveRoleOf(role)).toBe(role);
    expect(liveRoleOf(' Client ')).toBe('client');
    expect(liveRoleOf('editor')).toBe('operator');
    expect(liveRoleOf('superuser')).toBeNull();
    expect(liveRoleOf(null)).toBeNull();
    expect(liveRoleOf(undefined)).toBeNull();
  });
});

describe('sessionRoleFor', () => {
  const held = [
    { brand_profile_id: BRAND, role: 'client' },
    { brand_profile_id: OTHER, role: 'owner' },
  ];
  it('is the role the session holds on that brand', () => {
    expect(sessionRoleFor(held, BRAND)).toBe('client');
    expect(sessionRoleFor(held, OTHER)).toBe('owner');
  });
  it('is unknown with no brand or no membership', () => {
    expect(sessionRoleFor(held, null)).toBeNull();
    expect(sessionRoleFor(held, '00000000-0000-4000-8000-0000000000b9')).toBeNull();
  });
});

describe('audienceOfRole', () => {
  it('gives the agency to the team and the client view to the client', () => {
    for (const role of ['owner', 'admin', 'operator', 'viewer', 'editor'])
      expect(audienceOfRole(role)).toBe('agency');
    expect(audienceOfRole('client')).toBe('client');
  });
  it('reads a role it does not know as the client, the narrowest view', () => {
    expect(audienceOfRole(null)).toBe('client');
    expect(audienceOfRole('guest')).toBe('client');
  });
});

describe('canPreviewAsClient', () => {
  it('is the owners and admins only', () => {
    expect(canPreviewAsClient('owner')).toBe(true);
    expect(canPreviewAsClient('admin')).toBe(true);
    for (const role of ['operator', 'viewer', 'client', 'editor', null])
      expect(canPreviewAsClient(role)).toBe(false);
  });
});

describe('liveViewOf', () => {
  it('the agency: its own view, the preview offered to an owner', () => {
    expect(liveViewOf('owner', false)).toEqual({
      role: 'owner',
      audience: 'agency',
      previewing: false,
      canPreview: true,
    });
    expect(liveViewOf('operator', false)).toEqual({
      role: 'operator',
      audience: 'agency',
      previewing: false,
      canPreview: false,
    });
  });
  it('the client: always the client view, never a preview', () => {
    expect(liveViewOf('client', false)).toEqual({
      role: 'client',
      audience: 'client',
      previewing: false,
      canPreview: false,
    });
    expect(liveViewOf('client', true).previewing).toBe(false);
  });
  it('an owner or admin previewing: the client view, marked as a preview', () => {
    expect(liveViewOf('admin', true)).toEqual({
      role: 'admin',
      audience: 'client',
      previewing: true,
      canPreview: true,
    });
  });
  it('ignores a preview the role may not take', () => {
    expect(liveViewOf('viewer', true)).toEqual({
      role: 'viewer',
      audience: 'agency',
      previewing: false,
      canPreview: false,
    });
  });
});

describe('the preview switch', () => {
  it('is on for one brand at a time and tells who listens', () => {
    let heard = 0;
    const stop = subscribeClientPreview(() => {
      heard += 1;
    });
    expect(isClientPreview(BRAND)).toBe(false);
    startClientPreview(BRAND);
    expect(isClientPreview(BRAND)).toBe(true);
    expect(isClientPreview(OTHER)).toBe(false);
    startClientPreview(BRAND);
    expect(heard).toBe(1);
    startClientPreview(OTHER);
    expect(isClientPreview(BRAND)).toBe(false);
    expect(isClientPreview(OTHER)).toBe(true);
    stopClientPreview();
    expect(isClientPreview(OTHER)).toBe(false);
    expect(heard).toBe(3);
    stop();
    startClientPreview(BRAND);
    expect(heard).toBe(3);
  });

  it('keeps nothing in the browser, so a reload ends it', () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    startClientPreview(BRAND);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('is off for no brand', () => {
    startClientPreview(BRAND);
    expect(isClientPreview(null)).toBe(false);
    expect(isClientPreview('')).toBe(false);
  });
});

describe('withClientView', () => {
  it('leaves a read alone unless the preview is on for its brand', () => {
    expect(withClientView(`/api/live/now?brandId=${BRAND}`, BRAND)).toBe(
      `/api/live/now?brandId=${BRAND}`,
    );
    startClientPreview(OTHER);
    expect(withClientView(`/api/live/now?brandId=${BRAND}`, BRAND)).toBe(
      `/api/live/now?brandId=${BRAND}`,
    );
  });
  it('asks for the client answer while previewing', () => {
    startClientPreview(BRAND);
    expect(withClientView(`/api/live/now?brandId=${BRAND}`, BRAND)).toBe(
      `/api/live/now?brandId=${BRAND}&as=client`,
    );
    expect(withClientView('/api/live/canvases', BRAND)).toBe('/api/live/canvases?as=client');
  });
});
