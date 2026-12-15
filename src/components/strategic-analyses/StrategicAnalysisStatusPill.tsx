'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { Pill, PillIndicator } from '@/components/kibo-ui/pill';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { coalesceRefresh } from '@/lib/supabase/coalesceRefresh';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';
import { registerStrategicRunsCatchUp } from './realtimeBus';

type Props = {
  brandId: string;
};

const ACTIVE_STATUSES = ['queued', 'running', 'in_progress', 'pending'] as const;

type ActiveRunRow = { id: string; status: string | null; started_at: string | null };

async function fetchActiveRun(brandId: string): Promise<ActiveRunRow | null> {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .schema('brand_trends' as never)
    .from('strategic_analysis_runs')
    .select('id, status, started_at')
    .eq('brand_id', brandId)
    .in('status', ACTIVE_STATUSES as unknown as string[])
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as ActiveRunRow | null) ?? null;
}

export function StrategicAnalysisStatusPill({ brandId }: Props) {
  const uiText = useTranslations('common');
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ['strategic-analysis-active', brandId] as const, [brandId]);
  const [pushed, setPushed] = useState(false);
  const { data: activeRun } = useQuery({
    queryKey,
    queryFn: () => fetchActiveRun(brandId),
    refetchInterval: (q) => {
      if (pushed && !q.state.error) return q.state.data ? 60_000 : 300_000;
      return q.state.data ? 5_000 : 30_000;
    },
    staleTime: 0,
  });
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setHidden(false);
  }, [activeRun?.id]);

  useEffect(() => {
    let active = true;
    const refresh = coalesceRefresh(async () => {
      // Wait for an older mount or fallback read before checking a newly committed change.
      if (queryClient.isFetching({ queryKey })) {
        await queryClient.refetchQueries({ queryKey }, { cancelRefetch: false });
      }
      if (active) await queryClient.invalidateQueries({ queryKey });
    });
    const unregister = registerStrategicRunsCatchUp(brandId, refresh);
    const unsubscribe = subscribeToRowBroadcasts({
      topic: `strategic_analysis_runs:${brandId}`,
      bindings: [
        { event: 'INSERT', onRow: refresh },
        {
          event: 'UPDATE',
          onRow: (row, meta) => {
            if (row.status !== meta.old.status) void refresh();
          },
        },
      ],
      onStatus: (status) => setPushed(status === 'SUBSCRIBED'),
      onSubscribed: refresh,
    });
    return () => {
      active = false;
      setPushed(false);
      unregister();
      unsubscribe();
    };
  }, [brandId, queryClient, queryKey]);

  const visible = Boolean(activeRun) && !hidden;

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          initial={{ opacity: 0, y: -8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-auto fixed right-4 top-4 z-40"
          role="status"
          aria-live="polite"
        >
          <Pill variant="violet" className="gap-2 py-1 pl-2.5 pr-2 text-xs shadow-sm backdrop-blur">
            <PillIndicator variant="info" pulse />
            <span>{uiText('m_fcd0f6698b')}</span>
            <button
              type="button"
              onClick={() => setHidden(true)}
              className="ml-1 text-2xs font-semibold uppercase tracking-wide text-primary/70 hover:text-primary"
              aria-label={uiText('dismiss_48845bf')}
            >
              {uiText('hide_ac20a57')}
            </button>
          </Pill>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
