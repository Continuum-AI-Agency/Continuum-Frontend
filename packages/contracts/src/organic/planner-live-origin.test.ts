import { describe, expect, it } from 'bun:test';
import {
  liveCanvasHref,
  liveReturnHref,
  plannerLiveOriginSchema,
  readPlannerLiveOrigin,
} from './planner-live-origin';

const CANVAS = '0b4f6f3e-2a39-4a43-9a52-2d7c6f0c1a10';
const MODULE = '7d0b8e7c-5d0b-4d55-8f39-7b1e9d4a2c33';

describe('plannerLiveOriginSchema', () => {
  it('keeps where in Live a post was placed from', () => {
    const origin = plannerLiveOriginSchema.parse({
      surface: 'creative_card',
      canvasId: CANVAS,
      chatSessionId: 'chat-session-1',
      moduleId: MODULE,
      projectName: 'Lanzamiento',
      placedAt: '2026-12-28T22:10:00.000Z',
    });
    expect(origin.surface).toBe('creative_card');
  });

  it('refuses a malformed tab or module id, and extra keys', () => {
    const base = {
      surface: 'chat',
      canvasId: null,
      chatSessionId: null,
      moduleId: null,
      projectName: null,
    };
    expect(plannerLiveOriginSchema.safeParse({ ...base, canvasId: 'x' }).success).toBe(false);
    expect(plannerLiveOriginSchema.safeParse({ ...base, moduleId: 'x' }).success).toBe(false);
    expect(plannerLiveOriginSchema.safeParse({ ...base, other: 1 }).success).toBe(false);
  });
});

describe('readPlannerLiveOrigin', () => {
  it('reads the origin a placement stored on the draft', () => {
    expect(
      readPlannerLiveOrigin({
        liveOrigin: {
          surface: 'module',
          canvasId: CANVAS,
          chatSessionId: null,
          moduleId: MODULE,
          projectName: null,
        },
      }),
    ).toMatchObject({ surface: 'module', canvasId: CANVAS, moduleId: MODULE });
  });

  it('says nothing for a draft that did not come from Live, or a stamp that does not parse', () => {
    expect(readPlannerLiveOrigin({})).toBeNull();
    expect(readPlannerLiveOrigin(null)).toBeNull();
    expect(readPlannerLiveOrigin({ liveOrigin: { surface: 'nowhere' } })).toBeNull();
  });
});

describe('liveReturnHref', () => {
  it('opens Live on the tab, the conversation and the module the post came from', () => {
    expect(
      liveReturnHref({
        surface: 'creative_card',
        canvasId: CANVAS,
        chatSessionId: 'chat-session-1',
        moduleId: MODULE,
        projectName: null,
      }),
    ).toBe(`/dashboard?canvas=${CANVAS}&chat=chat-session-1&module=${MODULE}`);
  });

  it('opens Live on Now when the origin names nothing to return to', () => {
    expect(
      liveReturnHref({
        surface: 'chat',
        canvasId: null,
        chatSessionId: null,
        moduleId: null,
        projectName: null,
      }),
    ).toBe('/dashboard');
  });
});

describe('liveCanvasHref', () => {
  const origin = {
    surface: 'creative_card' as const,
    canvasId: CANVAS,
    chatSessionId: 'chat-session-1',
    moduleId: null,
    projectName: 'Lanzamiento',
  };
  it('opens the project’s room and conversation in the Organic studio', () => {
    expect(liveCanvasHref({ ...origin, roomId: MODULE })).toBe(
      `/organic?roomId=${MODULE}&panes=chat%2Ccanvas&sessionId=chat-session-1`,
    );
    expect(liveCanvasHref({ ...origin, roomId: MODULE, chatSessionId: null })).toBe(
      `/organic?roomId=${MODULE}&panes=chat%2Ccanvas`,
    );
  });
  it('is null for an origin that names no room', () => {
    expect(liveCanvasHref(origin)).toBeNull();
    expect(plannerLiveOriginSchema.safeParse({ ...origin, roomId: 'x' }).success).toBe(false);
  });
});
