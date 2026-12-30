import { z } from 'zod';

/**
 * Where in Continuum Live a planner draft was placed from, stored on the draft at placement
 * (`content_json.liveOrigin`). The planner reads it to say «Creada en Live · {proyecto}» and to
 * offer «Volver a Live»; Live's own surfaces read it to mark what came from them.
 *
 * `slot_data.origin` already names the author (agent, mcp, manual…), so this lives under its own
 * key: it says where in Live, not who.
 *   `creative_card` — the creative card's place or schedule decision.
 *   `chat`          — a Jaina turn in the chat drawer.
 *   `module`        — a module on a Live tab.
 */
export const plannerLiveOriginSchema = z
  .object({
    surface: z.enum(['creative_card', 'chat', 'module']),
    /** The Live tab (a project canvas); null on Now. */
    canvasId: z.string().uuid().nullable(),
    /** The chat drawer's conversation (`?chat=`). */
    chatSessionId: z
      .string()
      .regex(/^[\w-]{8,80}$/)
      .nullable(),
    /** The module to scroll to and flash once (`?module=`). */
    moduleId: z.string().uuid().nullable(),
    /** The project's name as Live showed it, for «Creada en Live · {proyecto}». */
    projectName: z.string().trim().min(1).max(120).nullable(),
    /** The project's Organic studio room, for «Abrir en Canvas»; absent on an origin with none. */
    roomId: z.string().uuid().nullable().optional(),
    placedAt: z.string().datetime().optional(),
  })
  .strict();
export type PlannerLiveOrigin = z.infer<typeof plannerLiveOriginSchema>;

/** The origin stored on a draft's `content_json`, or null when it did not come from Live. */
export function readPlannerLiveOrigin(contentJson: unknown): PlannerLiveOrigin | null {
  if (!contentJson || typeof contentJson !== 'object') return null;
  const raw = (contentJson as { liveOrigin?: unknown }).liveOrigin;
  if (raw == null) return null;
  const parsed = plannerLiveOriginSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Live, open on the tab, the conversation and the module the draft came from (`LiveShell`). */
export function liveReturnHref(origin: PlannerLiveOrigin): string {
  const params = new URLSearchParams();
  if (origin.canvasId) params.set('canvas', origin.canvasId);
  if (origin.chatSessionId) params.set('chat', origin.chatSessionId);
  if (origin.moduleId) params.set('module', origin.moduleId);
  const query = params.toString();
  return query ? `/dashboard?${query}` : '/dashboard';
}

/** The Organic studio on the project's room and conversation («Abrir en Canvas»); null with no room. */
export function liveCanvasHref(origin: PlannerLiveOrigin): string | null {
  if (!origin.roomId) return null;
  const query = new URLSearchParams({ roomId: origin.roomId, panes: 'chat,canvas' });
  if (origin.chatSessionId) query.set('sessionId', origin.chatSessionId);
  return `/organic?${query.toString()}`;
}
