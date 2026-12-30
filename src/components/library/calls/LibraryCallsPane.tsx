'use client';

// «Llamadas» as the Library page draws it: the open call and its minute come from the URL
// (`?section=calls&call=<id>&at=<seconds>`), so a «min» link from Jaina or the Agency sheet lands
// on its line, and Back returns to the list. The caller's role decides what is offered; the
// Backend refuses the client on every route whatever this draws.

import { callLibraryHref } from '@continuum/contracts';
import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { useBrandRole } from '@/lib/library/useBrandRole';
import { CallsSection } from './CallsSection';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The open call and second the URL names, when they are well formed. */
export function callParamsOf(params: Pick<URLSearchParams, 'get'>): {
  callId: string | null;
  atSeconds: number | null;
} {
  const call = params.get('call');
  const at = params.get('at');
  const callId = call && UUID.test(call) ? call : null;
  const seconds = at !== null && /^\d{1,6}$/.test(at) ? Number(at) : null;
  return { callId, atSeconds: callId ? seconds : null };
}

export function LibraryCallsPane({ brandId, brandName }: { brandId: string; brandName: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const lang = useLocale() === 'en' ? 'en' : 'es';
  const brandRole: string | null | undefined = useBrandRole(brandId);
  const { callId, atSeconds } = callParamsOf(params);
  return (
    <CallsSection
      brandId={brandId}
      brandName={brandName}
      lang={lang}
      brandRole={brandRole}
      callId={callId}
      atSeconds={atSeconds}
      onNavigate={(nextCall, nextAt) => {
        const href = callLibraryHref(nextCall ?? undefined, nextAt ?? null);
        // A new minute on the same call replaces the entry, so Back leaves the call, not the line.
        if (nextCall && nextCall === callId) router.replace(href, { scroll: false });
        else router.push(href);
      }}
      onOpenBoard={(canvasId) => router.push(`/dashboard?canvas=${encodeURIComponent(canvasId)}`)}
    />
  );
}
