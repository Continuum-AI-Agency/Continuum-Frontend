import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
// sonner's <Toaster/> is never mounted in this app, so every toast.*() call here was a
// silent no-op: "Report ready" has never once reached a user. ToastProvider is the mounted
// system, and its dedupeKey means a job that transitions twice updates one toast in place.
import { useToast } from '@/components/ui/ToastProvider';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';

export const reportJobSchema = z.object({
  job_id: z.string(),
  brand_id: z.string(),
  status: z.enum(['pending', 'running', 'done', 'failed']),
  file_path: z.string().nullable(),
  error_message: z.string().nullable(),
  step_index: z.number().int().optional().default(0),
  step_name: z.string().nullable().optional(),
  steps_json: z.unknown().optional(),
  created_at: z.string(),
  updated_at: z.string().nullable(),
  ad_account_id: z.string().nullable(),
});

export type ReportJob = z.infer<typeof reportJobSchema>;

const emptyJobs: ReportJob[] = [];

export function useReportJobsRealtime(brandProfileId: string) {
  const [jobs, setJobs] = useState<ReportJob[]>(emptyJobs);
  const { show } = useToast();
  // The subscription is rebuilt only on brand change; reading `show` through a ref keeps a
  // provider re-render from tearing down and re-opening the realtime channel.
  const showRef = useRef(show);
  showRef.current = show;
  const tUi = useTranslations('common');
  const tRef = useRef(tUi);
  tRef.current = tUi;

  useEffect(() => {
    setJobs(emptyJobs);
    if (!brandProfileId) return;

    const byId = new Map<string, ReportJob>();

    const applyJob = (row: Record<string, unknown>, removed: boolean) => {
      const result = reportJobSchema.safeParse(row);
      if (!result.success || result.data.brand_id !== brandProfileId) return;

      const job = result.data;
      const prevStatus = byId.get(job.job_id)?.status;
      if (removed) {
        byId.delete(job.job_id);
      } else {
        byId.set(job.job_id, job);
      }
      setJobs([...byId.values()]);

      if (!removed && prevStatus !== undefined && prevStatus !== job.status) {
        if (job.status === 'done') {
          showRef.current({
            title: tRef.current('reportReadyToastTitle'),
            description: tRef.current('reportReadyToastDescription'),
            variant: 'success',
            dedupeKey: `report-job:${job.job_id}`,
          });
        } else if (job.status === 'failed') {
          // The job's own error_message is engineer-facing; the toast says it in the screen's
          // language, as the in-flight list does.
          showRef.current({
            title: tRef.current('reportFailedToastTitle'),
            description: tRef.current('reportFailed'),
            variant: 'error',
            dedupeKey: `report-job:${job.job_id}`,
          });
        }
      }
    };

    return subscribeToRowBroadcasts({
      topic: `report_jobs:${brandProfileId}`,
      bindings: [
        { event: 'INSERT', onRow: (row) => applyJob(row, false) },
        { event: 'UPDATE', onRow: (row) => applyJob(row, false) },
        { event: 'DELETE', onRow: (row) => applyJob(row, true) },
      ],
    });
  }, [brandProfileId]);

  // Do not display the previous brand's reports before the effect switches channels.
  return jobs[0]?.brand_id === brandProfileId ? jobs : emptyJobs;
}
