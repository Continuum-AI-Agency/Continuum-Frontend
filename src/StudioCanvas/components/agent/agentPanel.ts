import type {
  AgentSpendMode,
  CanvasPresenceClaim,
  CanvasRunStartResponse,
} from '@continuum/contracts';
import type { StudioNode } from '@/StudioCanvas/types';

// The agent panel's decisions, kept pure so the rules are tested without a canvas (plan 073, 3f).

type Quoted = Extract<CanvasRunStartResponse, { status: 'quoted' }>;

export type AgentRunDecision =
  | { kind: 'nothing' }
  | { kind: 'start' }
  | { kind: 'pending'; confirmToken?: string };

/**
 * What happens to a run the agent asked for. Assist: the person approves every spend. Auto: a
 * run the server would start without a confirm just starts; one over the threshold (the quote
 * carries a confirm token) still waits for the person, whatever the mode.
 */
export function agentRunDecision(mode: AgentSpendMode, quoted: Quoted | null): AgentRunDecision {
  if (!quoted) return { kind: 'nothing' };
  if (quoted.confirm_token) return { kind: 'pending', confirmToken: quoted.confirm_token };
  return mode === 'auto' ? { kind: 'start' } : { kind: 'pending' };
}

/** A node not measured yet is drawn at the canvas card's default size. */
const DEFAULT_NODE_SIZE = { width: 280, height: 200 };

export type FlowRect = { x: number; y: number; width: number; height: number };

/** The flow-space box around the claimed nodes on this canvas, or null when none is here. */
export function presenceRegion(
  nodes: readonly StudioNode[],
  nodeIds: readonly string[],
  padding = 24,
): FlowRect | null {
  const claimed = new Set(nodeIds);
  let box: { left: number; top: number; right: number; bottom: number } | null = null;
  for (const node of nodes) {
    if (!claimed.has(node.id)) continue;
    const width = node.measured?.width ?? DEFAULT_NODE_SIZE.width;
    const height = node.measured?.height ?? DEFAULT_NODE_SIZE.height;
    const { x, y } = node.position;
    box = box
      ? {
          left: Math.min(box.left, x),
          top: Math.min(box.top, y),
          right: Math.max(box.right, x + width),
          bottom: Math.max(box.bottom, y + height),
        }
      : { left: x, top: y, right: x + width, bottom: y + height };
  }
  if (!box) return null;
  return {
    x: box.left - padding,
    y: box.top - padding,
    width: box.right - box.left + padding * 2,
    height: box.bottom - box.top + padding * 2,
  };
}

/** Claims still worth drawing: unreleased and unexpired. */
export function liveClaims(
  claims: Readonly<Record<string, CanvasPresenceClaim>>,
  now: number,
): CanvasPresenceClaim[] {
  return Object.values(claims).filter(
    (claim) => !claim.released && Date.parse(claim.expiresAt) > now,
  );
}
