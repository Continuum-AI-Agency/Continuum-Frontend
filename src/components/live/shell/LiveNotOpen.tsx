'use client';

// Live's not-yet state (owner, 2027-01-01: every active brand has Live and the old Inicio is gone).
// /dashboard draws it for a brand the Backend has not opened Live to yet (403 live_not_enabled, or
// a Backend without Live routes): Live's own empty state, never the old Inicio and never a blank
// page. It says why and offers the two ways forward, the Chat and connecting accounts.

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CHAT_PATH } from '@/components/navigation/chatRoute';
import { buttonVariants } from '@/components/ui/button';
import { LiveEmpty } from '../states/LiveStates';
import '../tokens.generated.css';

export const LIVE_NOT_OPEN_CONNECT_HREF = '/settings/integrations';

export function LiveNotOpen() {
  const t = useTranslations('dashboard');
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-12">
      <LiveEmpty
        data-testid="live-not-open"
        title={t('live_not_open_title')}
        message={t('live_not_open_body')}
        action={
          <div className="flex flex-wrap gap-2 pt-1">
            <Link href={CHAT_PATH} className={buttonVariants({ size: 'sm' })}>
              {t('live_not_open_chat')}
            </Link>
            <Link
              href={LIVE_NOT_OPEN_CONNECT_HREF}
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
            >
              {t('live_not_open_connect')}
            </Link>
          </div>
        }
      />
    </main>
  );
}
