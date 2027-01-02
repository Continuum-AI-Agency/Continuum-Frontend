// One Jaina turn as the facade takes it (`POST /api/jaina/chat/stream`, contracts `jaina-turn.ts`).
//
// Every chat that talks to Jaina (Live's drawer, the /jaina page) builds its request here and only
// here, parsed against `jainaTurnRequestSchema` on the way out: a field the facade does not accept
// fails in the browser, not as a 400 the reader never sees. The facade picks the runtime (the
// paid leg, the organic leg or both); the chat never names an agent. `leg` is sent only to answer
// one leg's own card (an organic approval, a plan verdict), where the protocol field already says
// which leg it is.

import {
  type ExecutionPlanKind,
  type JainaCanvasRoom,
  type JainaLeg,
  type JainaTurnDataScope,
  type JainaTurnLocale,
  type JainaTurnRequest,
  jainaTurnRequestSchema,
  type LiveSelection,
} from '@continuum/contracts';
import type { AgentMentionReference } from '@/lib/agent-references';

export type JainaTurnLive = {
  canvasId: string | null;
  selectedModuleId?: string;
  locale?: 'es' | 'en';
};

export type OrganicPlanVerdict = {
  planId: string;
  decision: 'approve' | 'reject' | 'edit';
  [key: string]: unknown;
};

export type JainaTurnInput = {
  query: string;
  brandId: string;
  /** The thread id. Both legs write under it. */
  sessionId: string;
  timezone?: string;
  locale?: JainaTurnLocale;
  live?: JainaTurnLive;
  selection?: LiveSelection;
  dataScope?: JainaTurnDataScope;
  /** An optional primary paid account (an account picker, a deep link). Never required. */
  adAccountId?: string | null;
  projectId?: string | null;
  weekStart?: string;
  /** The Canvas room creative is proposed in (Live's selected project tab). */
  canvasRoom?: JainaCanvasRoom;
  /**
   * The opt-in Ejecutar cards this chat draws (the portfolio card): Jaina files such a plan only
   * for a chat that names it. A facade that predates the field strips it.
   */
  planKinds?: readonly ExecutionPlanKind[];
  references?: AgentMentionReference[];
  /** The leg(s) of the previous turn: a bare follow-up stays where it was. */
  lastLeg?: JainaLeg;
  /** Organic tool approvals (the organic leg's signed approval card). */
  approvals?: Array<{ id: string; approved: boolean; reason?: string }>;
  /** The organic plan card's verdict. */
  planApproval?: OrganicPlanVerdict;
};

/** The date (`YYYY-MM-DD`, the person's own calendar) of the Monday at or before `now`. */
export function weekStartIso(now = new Date()): string {
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
}

export function browserTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/** The UI language as the facade spells it. */
export function jainaTurnLocaleOf(locale: string | null | undefined): JainaTurnLocale {
  const lower = locale?.toLowerCase() ?? '';
  if (lower.startsWith('pt')) return 'pt-BR';
  return lower.startsWith('es') ? 'es' : 'en';
}

export function buildJainaTurnRequest(input: JainaTurnInput): JainaTurnRequest {
  const references = input.references ?? [];
  const live = input.live
    ? {
        canvasId: input.live.canvasId,
        ...(input.live.selectedModuleId ? { selectedModuleId: input.live.selectedModuleId } : {}),
        ...(input.live.locale ? { locale: input.live.locale } : {}),
      }
    : undefined;
  return jainaTurnRequestSchema.parse({
    query: input.query,
    context: {
      brandId: input.brandId,
      sessionId: input.sessionId,
      ...(input.timezone ? { timezone: input.timezone } : {}),
      ...(input.locale ? { locale: input.locale } : {}),
      ...(live ? { live } : {}),
      ...(input.selection ? { selection: input.selection } : {}),
      ...(input.dataScope ? { dataScope: input.dataScope } : {}),
      ...(input.adAccountId ? { adAccountId: input.adAccountId } : {}),
      ...(input.projectId ? { projectId: input.projectId } : {}),
      ...(input.weekStart ? { weekStart: input.weekStart } : {}),
      ...(input.canvasRoom ? { canvasRoom: input.canvasRoom } : {}),
      ...(input.planKinds?.length ? { planKinds: [...input.planKinds] } : {}),
      ...(references.length > 0 ? { references } : {}),
    },
    ...(input.lastLeg ? { lastLeg: input.lastLeg } : {}),
    ...(input.approvals?.length ? { leg: 'organic', approvals: input.approvals } : {}),
    ...(input.planApproval ? { leg: 'organic', planApproval: input.planApproval } : {}),
    ...(references.length > 0 ? { message_metadata: { references } } : {}),
  });
}
