'use client';

// What the studio's card shows where the posts would be when a proposal's pieces are campaign ads.
// The studio can create the pieces, but only Live adds them to the campaign (paused) and turns them
// on, so this says where they go and opens the project's tab there with the same conversation.

import type { CreativeProposal } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { useLiveProjects } from '@/lib/live/projects';
import { cn } from '@/lib/utils';

export function CampaignInLive({
  brandId,
  proposal,
  campaign,
}: {
  brandId: string;
  proposal: Pick<CreativeProposal, 'roomId' | 'sessionId'>;
  campaign: NonNullable<CreativeProposal['input']['campaign']>;
}) {
  const t = useTranslations('studio');
  const headingId = useId();
  const projects = useLiveProjects(brandId);
  const project = projects.data?.find((one) => one.roomId === proposal.roomId);
  const query = new URLSearchParams({
    ...(project ? { canvas: project.canvasId } : {}),
    chat: proposal.sessionId,
  });
  return (
    <section
      aria-labelledby={headingId}
      data-section="campaign"
      className="space-y-2 border-t border-foreground/10 pt-2"
    >
      <h4 id={headingId} className="text-sm font-medium">
        {t('proposalCampaignHeading')}
      </h4>
      <p className="text-sm text-muted-foreground">
        {t('proposalCampaignBody', {
          count: campaign.ads.length * campaign.adSets.length,
          named: campaign.campaignName ? 'yes' : 'no',
          campaign: campaign.campaignName ?? '',
        })}
      </p>
      <Link
        href={`/dashboard?${query}`}
        className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'w-fit')}
        data-action="open-live"
      >
        {t('proposalCampaignOpenLive')}
      </Link>
    </section>
  );
}
