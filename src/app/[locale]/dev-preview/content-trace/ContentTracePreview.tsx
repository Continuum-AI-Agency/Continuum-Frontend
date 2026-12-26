'use client';

import type { ContentTraceResponse } from '@continuum/contracts';
import { ContentTracePanel } from '@/components/organic/primitives/ContentTracePanel';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { PublishOptionsPanel } from '@/components/organic/publish-options/PublishOptionsPanel';
const trace: ContentTraceResponse = {
  draftId: 'd1',
  platform: 'facebook',
  recordedSince: '2026-12-25T10:00:00Z',
  assets: [
    {
      assetId: 'export',
      title: 'Launch cut',
      kind: 'video',
      source: 'canvas',
      operation: 'video_editor_export',
      model: null,
      generative: true,
      reason: 'made_from_generated',
      createdAt: null,
      madeFrom: ['clip'],
    },
    {
      assetId: 'clip',
      title: 'Sunrise',
      kind: 'video',
      source: 'ai_generated',
      operation: null,
      model: 'veo-3',
      generative: true,
      reason: 'generated',
      createdAt: null,
      madeFrom: [],
    },
  ],
  steps: [
    {
      kind: 'person_acted',
      at: '2026-12-25T09:00:00Z',
      action: 'approved',
      actorId: 'u1',
      actorName: 'Ana',
      source: 'web',
    },
    {
      kind: 'sent',
      at: '2026-12-25T10:01:00Z',
      publishId: 'p1',
      platform: 'facebook',
      requests: [
        {
          method: 'POST',
          endpoint: 'https://graph.facebook.com/v25.0/1/photos',
          fields: { caption: 'Hello' },
          httpStatus: 200,
          answer: { post_id: '1_2' },
          times: 1,
          at: '2026-12-25T10:01:00Z',
        },
      ],
    },
    {
      kind: 'ai_label',
      at: '2026-12-25T10:02:00Z',
      publishId: 'p1',
      platform: 'facebook',
      outcome: { status: 'failed', error: 'Permissions error' },
    },
  ],
};


const full: ContentTraceResponse = { ...trace, steps: [
  { kind: 'draft_created', at: '2026-12-25T08:40:00Z', status: 'draft' },
  { kind: 'draft_changed', at: '2026-12-25T08:50:00Z', fields: ['copy', 'media'] },
  ...trace.steps.slice(0, 1),
  { kind: 'ai_judged', at: '2026-12-25T10:00:30Z', publishId: 'p1', platform: 'facebook', generative: true, label: true, items: [] },
  ...trace.steps.slice(1, 2),
  { kind: 'published', at: '2026-12-25T10:01:30Z', platform: 'facebook', format: 'POST', postId: '1_2', accountId: '1', caption: 'Hello' },
  ...trace.steps.slice(2),
] };
if (typeof window !== 'undefined') {
  const real = window.fetch;
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
    String(input instanceof Request ? input.url : input).includes('/trace') ? Response.json(full) : real(input, init)) as typeof fetch;
}
const draft: OrganicCalendarDraft = { id: 'd', title: 'Post', summary: '', timeLabel: '9:00 AM', dateLabel: 'Mon', status: 'draft' as const, platforms: ['facebook'], format: 'Post', objective: '', captionPreview: 'Hello', tags: [], mediaCount: 1 };
/** A post's history and its AI label switch, on sample data. */
export function ContentTracePreview() {
  return (
    <div className="flex flex-col gap-6 p-6" style={{ width: 420 }}>
      <div className="rounded-xl border border-border/70 bg-background/90 p-3"><ContentTracePanel draftId="d1" /></div>
      <div className="rounded-xl border border-border/70 bg-background/90 p-3"><PublishOptionsPanel publishOptions={undefined} draft={draft} platform="facebook" format="POST" mediaGenerated onChange={() => {}} /></div>
      <div className="rounded-xl border border-border/70 bg-background/90 p-3"><PublishOptionsPanel publishOptions={undefined} draft={draft} platform="instagram" format="POST" onChange={() => {}} /></div>
    </div>
  );
}
