'use client';

// The weekly Live summary on Slack (stage 7): which of the brand's Slack rooms (Settings →
// Connections) the Monday summary is posted to — the summary, the key figures and the client
// link — besides the email. "None" keeps it off Slack. A client room is never offered: the
// Backend lists only the brand's own team rooms. Hidden when the person may not pick (a viewer).

import { useTranslations } from 'next-intl';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useDigestSlack, useSetDigestSlack } from './api';

const NO_ROOM = 'none';

export function DigestSlackSection({ brandId, enabled }: { brandId: string; enabled: boolean }) {
  const t = useTranslations('dashboard');
  const slack = useDigestSlack(brandId, enabled);
  const save = useSetDigestSlack(brandId);
  if (!slack.data) return null;
  const { rooms, destinationId } = slack.data;
  const chosen = rooms.find((room) => room.id === destinationId);
  const nameOf = (channelName: string | null) =>
    channelName ? `#${channelName}` : t('live_digest_slack_unnamed');
  return (
    <section className="flex flex-col gap-1.5" data-testid="live-digest-slack">
      <h3 className="text-xs font-medium">{t('live_digest_slack_title')}</h3>
      {rooms.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('live_digest_slack_no_rooms')}</p>
      ) : (
        <Select
          value={destinationId ?? NO_ROOM}
          disabled={save.isPending}
          onValueChange={(next) => save.mutate(next === NO_ROOM ? null : next)}
        >
          <SelectTrigger
            aria-label={t('live_digest_slack_title')}
            className="w-full sm:w-64"
            size="sm"
          >
            <SelectValue>
              {chosen ? nameOf(chosen.channelName) : t('live_digest_slack_none')}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_ROOM}>{t('live_digest_slack_none')}</SelectItem>
            {rooms.map((room) => (
              <SelectItem key={room.id} value={room.id}>
                {nameOf(room.channelName)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <p className="text-xs text-muted-foreground">{t('live_digest_slack_hint')}</p>
      {save.isError ? (
        <p className="text-xs text-destructive" role="alert">
          {t('live_digest_slack_failed')}
        </p>
      ) : null}
    </section>
  );
}
