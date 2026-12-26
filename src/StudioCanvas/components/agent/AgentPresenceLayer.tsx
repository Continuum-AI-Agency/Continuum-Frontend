'use client';

import {
  CANVAS_PRESENCE_EVENT,
  canvasPresenceClaimSchema,
  canvasPresenceTopic,
} from '@continuum/contracts';
import { ViewportPortal } from '@xyflow/react';
import { useEffect, useState } from 'react';
import { MousePointer2 } from '@/components/icons';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { stringToColor } from '@/lib/utils/color';
import { useAgentPanelStore } from '@/StudioCanvas/stores/useAgentPanelStore';
import { useStudioStore } from '@/StudioCanvas/stores/useStudioStore';
import { liveClaims, presenceRegion } from './agentPanel';

// Where agents are working: each live presence claim (the in-app composer's or an MCP agent's)
// drawn as a labelled outline around its nodes, with the agent's cursor at the corner. Claims
// arrive on the room's presence topic; one that lapses disappears on the next tick.

const EXPIRY_TICK_MS = 15_000;

function useAgentPresence(brandProfileId: string | undefined, roomId: string | undefined): void {
  useEffect(() => {
    useAgentPanelStore.getState().clearClaims();
    if (!brandProfileId || !roomId) return;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(canvasPresenceTopic(brandProfileId, roomId))
      .on('broadcast', { event: CANVAS_PRESENCE_EVENT }, ({ payload }) => {
        const claim = canvasPresenceClaimSchema.safeParse(payload);
        if (claim.success) useAgentPanelStore.getState().applyClaim(claim.data);
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [brandProfileId, roomId]);
}

export function AgentPresenceLayer({
  brandProfileId,
  roomId,
}: {
  brandProfileId: string | undefined;
  roomId: string | undefined;
}) {
  useAgentPresence(brandProfileId, roomId);
  const claims = useAgentPanelStore((state) => state.claims);
  const nodes = useStudioStore((state) => state.nodes);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), EXPIRY_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const regions = liveClaims(claims, now).flatMap((claim) => {
    const region = presenceRegion(nodes, claim.nodeIds);
    return region ? [{ claim, region, color: stringToColor(claim.agentId) }] : [];
  });
  if (regions.length === 0) return null;

  return (
    <ViewportPortal>
      {regions.map(({ claim, region, color }) => (
        <div
          key={claim.agentId}
          data-testid="agent-presence-region"
          className="pointer-events-none absolute rounded-2xl border-2 border-dashed"
          style={{
            transform: `translate(${region.x}px, ${region.y}px)`,
            width: region.width,
            height: region.height,
            borderColor: color,
            backgroundColor: `color-mix(in oklab, ${color} 6%, transparent)`,
          }}
        >
          <div className="absolute -top-3 left-3 flex items-center gap-1">
            <MousePointer2
              className="h-4 w-4 -scale-x-100"
              style={{ color, fill: color }}
              aria-hidden
            />
            <span
              className="rounded-full px-2 py-0.5 text-xs font-medium text-white shadow-sm"
              style={{ backgroundColor: color }}
            >
              {claim.label}
            </span>
          </div>
        </div>
      ))}
    </ViewportPortal>
  );
}
