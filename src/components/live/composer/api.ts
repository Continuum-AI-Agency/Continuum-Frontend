'use client';

// The one call the chat box makes before a turn: POST /api/live/route, through
// `src/lib/api/http.ts` (bearer attached there), parsed against the route contract. The router is
// deterministic and answers in milliseconds, so it carries the default request bound.

import {
  LIVE_ROUTE_PATH,
  type LiveRoutedAgent,
  type LiveRouteResponse,
  type LiveSelection,
  liveRouteResponseSchema,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';
import type { ChatLocale } from './copy';

export type RouteQuestionInput = {
  brandId: string;
  text: string;
  locale: ChatLocale;
  selection?: LiveSelection;
  lastAgent?: LiveRoutedAgent;
};

export const routeApi = {
  route: (input: RouteQuestionInput) =>
    request<LiveRouteResponse>({
      path: LIVE_ROUTE_PATH,
      method: 'POST',
      body: {
        brandId: input.brandId,
        text: input.text,
        locale: input.locale,
        ...(input.selection ? { selection: input.selection } : {}),
        ...(input.lastAgent ? { lastAgent: input.lastAgent } : {}),
      },
      schema: liveRouteResponseSchema,
    }),
};
