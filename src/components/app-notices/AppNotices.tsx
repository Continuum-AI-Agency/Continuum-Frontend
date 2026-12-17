// The app shell's global notices, rendered above every signed-in page. Copy is resolved here on
// the server and handed down, so the client notice needs no scoped message catalog of its own.

import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { ApiReachabilityNotice } from './ApiReachabilityNotice';
import { ImpersonationNotice } from './ImpersonationNotice';

export async function AppNotices({
  userId,
  email,
}: {
  userId: string | null;
  email: string | null;
}) {
  const [cookieStore, t] = await Promise.all([cookies(), getTranslations('common')]);

  return (
    <>
      <ImpersonationNotice
        cookieStore={cookieStore}
        userId={userId}
        email={email}
        copy={{
          withEmail: (address) => t('impersonationNotice', { email: address }),
          withoutEmail: t('impersonationNoticeNoEmail'),
        }}
      />
      <ApiReachabilityNotice
        copy={{
          unreachable: { title: t('apiUnreachableTitle'), body: t('apiUnreachableBody') },
          trouble: { title: t('apiTroubleTitle'), body: t('apiTroubleBody') },
          dismiss: t('apiUnreachableDismiss'),
        }}
      />
    </>
  );
}
