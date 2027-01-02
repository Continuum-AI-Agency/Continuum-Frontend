import { useTranslations } from 'next-intl';
import { Link2Off } from '@/components/icons';
import type { ShareUnavailableReason } from './loadSharePayload';

const MESSAGE_KEYS = {
  missing: 'shareLinkMissing',
  revoked: 'shareLinkRevoked',
  expired: 'shareLinkExpired',
} as const satisfies Record<ShareUnavailableReason, string>;

export function ShareUnavailableCard({ reason }: { reason: ShareUnavailableReason }) {
  const uiText = useTranslations('public');
  return (
    <div
      data-share-unavailable={reason}
      className="flex w-full max-w-md flex-col items-center gap-3 rounded-xl border border-border bg-muted/30 px-8 py-12 text-center"
    >
      <Link2Off className="size-8 text-muted-foreground" aria-hidden />
      <h1 className="text-base font-semibold text-foreground">
        {uiText('link_unavailable_8ccf202')}
      </h1>
      <p className="text-sm text-muted-foreground">{uiText(MESSAGE_KEYS[reason])}</p>
    </div>
  );
}
