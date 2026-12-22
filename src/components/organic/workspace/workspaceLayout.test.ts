import { describe, expect, it } from 'bun:test';
import {
  buildStudioSearch,
  parseLayoutCookie,
  parseOrganicView,
  parseStoredLayout,
  resolveInitialFocus,
  resolveStudioLayout,
  restrictLayout,
  studioLayoutReducer,
} from './workspaceLayout';

const params = (query: string) => new URLSearchParams(query);

describe('resolveStudioLayout', () => {
  it('opens Organic chat alongside Canvas on a first visit', () => {
    expect(resolveStudioLayout(params(''), null).panes).toEqual(['chat', 'canvas']);
  });

  it('prefers an explicit panes param in canonical order', () => {
    expect(resolveStudioLayout(params('panes=planner,chat,bogus&expanded=chat'), null)).toEqual({
      panes: ['chat', 'planner'],
      expanded: 'chat',
    });
  });

  it('drops an expanded pane that is not open', () => {
    expect(resolveStudioLayout(params('panes=chat&expanded=canvas'), null).expanded).toBeNull();
  });

  it('maps the old agent deep link onto the chat pane, keeping the remembered panes', () => {
    const stored = { panes: ['canvas' as const], expanded: null };
    expect(resolveStudioLayout(params('tab=agent&sessionId=s1'), stored).panes).toEqual([
      'chat',
      'canvas',
    ]);
  });

  it('maps planner deep links onto the planner pane', () => {
    expect(resolveStudioLayout(params('draftId=d1'), null).panes).toEqual(['planner']);
    expect(resolveStudioLayout(params('tab=planner'), null).panes).toEqual(['planner']);
    expect(resolveStudioLayout(params('composeTrendId=t'), null).panes).toEqual(['planner']);
  });

  it('opens the canvas for a room deep link', () => {
    expect(resolveStudioLayout(params('roomId=r1'), null).panes).toEqual(['canvas']);
  });

  it('restores the remembered layout when the URL says nothing', () => {
    const stored = { panes: ['chat' as const, 'canvas' as const], expanded: 'canvas' as const };
    expect(resolveStudioLayout(params('tab=metrics'), stored)).toEqual(stored);
  });
});

describe('resolveInitialFocus', () => {
  it('focuses the surface the deep link names', () => {
    const layout = resolveStudioLayout(params('tab=agent&sessionId=s'), null);
    expect(resolveInitialFocus(params('tab=agent&sessionId=s'), layout)).toBe('chat');
    expect(resolveInitialFocus(params('panes=chat,canvas&focus=canvas'), layout)).toBe('chat');
  });

  it('honours an explicit focus on an open pane', () => {
    const query = params('panes=chat,canvas&focus=canvas');
    expect(resolveInitialFocus(query, resolveStudioLayout(query, null))).toBe('canvas');
  });
});

describe('studioLayoutReducer', () => {
  const both = { panes: ['chat' as const, 'canvas' as const], expanded: null };

  it('opens panes in canonical order', () => {
    expect(studioLayoutReducer(both, { type: 'open', pane: 'planner' }).panes).toEqual([
      'chat',
      'canvas',
      'planner',
    ]);
  });

  it('switches between mounted surfaces, restores after reload, and can split again', () => {
    const planner = studioLayoutReducer(both, { type: 'focus', pane: 'planner' });
    expect(planner.stage).toBe('planner');
    expect(resolveStudioLayout(params(buildStudioSearch('', { layout: planner })), null)).toEqual(
      planner,
    );
    expect(parseStoredLayout(JSON.stringify(planner))).toEqual(planner);
    const canvas = studioLayoutReducer(planner, { type: 'focus', pane: 'canvas' });
    expect(canvas.stage).toBe('canvas');
    expect(canvas.panes).toEqual(['chat', 'canvas', 'planner']);
    expect(studioLayoutReducer(canvas, { type: 'split' })).toEqual({
      panes: canvas.panes,
      expanded: null,
    });
    expect(studioLayoutReducer(planner, { type: 'close', pane: 'planner' })).toEqual(both);
  });

  it('never closes the last pane', () => {
    const single = { panes: ['chat' as const], expanded: null };
    expect(studioLayoutReducer(single, { type: 'close', pane: 'chat' })).toBe(single);
  });

  it('clears the expansion of a pane that closes', () => {
    const expanded = { ...both, expanded: 'canvas' as const };
    expect(studioLayoutReducer(expanded, { type: 'close', pane: 'canvas' })).toEqual({
      panes: ['chat'],
      expanded: null,
    });
  });

  it('toggles', () => {
    expect(studioLayoutReducer(both, { type: 'toggle', pane: 'chat' }).panes).toEqual(['canvas']);
    expect(studioLayoutReducer(both, { type: 'toggle', pane: 'planner' }).panes).toHaveLength(3);
  });

  it('expanding a closed pane opens it', () => {
    expect(studioLayoutReducer(both, { type: 'expand', pane: 'planner' })).toEqual({
      panes: ['chat', 'canvas', 'planner'],
      expanded: 'planner',
    });
    expect(
      studioLayoutReducer({ ...both, expanded: 'chat' }, { type: 'expand', pane: null }).expanded,
    ).toBeNull();
  });

  it('focusing another pane collapses an expansion that would hide it', () => {
    const expanded = { ...both, expanded: 'canvas' as const };
    expect(studioLayoutReducer(expanded, { type: 'focus', pane: 'planner' })).toEqual({
      panes: ['chat', 'canvas', 'planner'],
      expanded: null,
      stage: 'planner',
    });
    expect(studioLayoutReducer(expanded, { type: 'focus', pane: 'canvas' }).expanded).toBe(
      'canvas',
    );
  });
});

describe('parseStoredLayout', () => {
  it('reads a remembered layout', () => {
    expect(parseStoredLayout('{"panes":["canvas","chat"],"expanded":"chat"}')).toEqual({
      panes: ['chat', 'canvas'],
      expanded: 'chat',
    });
  });

  it('treats malformed memory as none', () => {
    expect(parseStoredLayout(null)).toBeNull();
    expect(parseStoredLayout('not json')).toBeNull();
    expect(parseStoredLayout('{"panes":[]}')).toBeNull();
    expect(parseStoredLayout('{"panes":"chat"}')).toBeNull();
  });
});

describe('buildStudioSearch', () => {
  it('records panes and drops the legacy studio tabs', () => {
    expect(
      buildStudioSearch('?tab=agent&sessionId=s&draftId=d', {
        layout: { panes: ['chat', 'planner'], expanded: null },
      }),
    ).toBe('sessionId=s&draftId=d&panes=chat%2Cplanner');
  });

  it('sets and clears the secondary tab', () => {
    expect(buildStudioSearch('panes=chat', { view: 'metrics' })).toBe('panes=chat&tab=metrics');
    expect(buildStudioSearch('panes=chat&tab=metrics', { view: 'studio' })).toBe('panes=chat');
  });

  it('records and removes room and session ids', () => {
    expect(buildStudioSearch('a=1', { roomId: 'r', sessionId: 's' })).toBe(
      'a=1&roomId=r&sessionId=s',
    );
    expect(buildStudioSearch('a=1&roomId=r', { roomId: null })).toBe('a=1');
  });
});

describe('parseOrganicView', () => {
  it('maps secondary tabs and treats everything else as the studio', () => {
    expect(parseOrganicView(params('tab=metrics'))).toBe('metrics');
    expect(parseOrganicView(params('tab=agent'))).toBe('studio');
    expect(parseOrganicView(params('tab=planner'))).toBe('studio');
    expect(parseOrganicView(params(''))).toBe('studio');
  });
});

describe('restrictLayout', () => {
  it('drops unavailable panes and never leaves the studio empty', () => {
    expect(
      restrictLayout({ panes: ['chat', 'canvas'], expanded: 'canvas' }, ['chat', 'planner']),
    ).toEqual({ panes: ['chat'], expanded: null });
    expect(restrictLayout({ panes: ['canvas'], expanded: null }, ['chat', 'planner'])).toEqual({
      panes: ['chat'],
      expanded: null,
    });
  });
});

describe('parseLayoutCookie', () => {
  it('reads both encoded and already-decoded cookie values', () => {
    const layout = { panes: ['chat', 'canvas'], expanded: null };
    expect(parseLayoutCookie(encodeURIComponent(JSON.stringify(layout)))).toEqual(layout);
    expect(parseLayoutCookie(JSON.stringify(layout))).toEqual(layout);
    expect(parseLayoutCookie(undefined)).toBeNull();
    expect(parseLayoutCookie('%E0%A4%A')).toBeNull();
  });
});
