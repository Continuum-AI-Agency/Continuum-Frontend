import { NextIntlClientProvider } from 'next-intl';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { UploadStrip } from '@/components/library/UploadStrip';
import { type UploadItem, useMediaUpload } from '@/components/library/useMediaUpload';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import common from '../../messages/common/en.json';
import library from '../../messages/library/en.json';

// The Library page's upload hook and strip, wired as the page wires them, without the rest of it.
declare global {
  interface Window {
    /** Every state the first upload in the strip has shown since the page loaded. */
    shown: Pick<UploadItem, 'status' | 'progress'>[];
  }
}
window.shown = [];

function Uploads({ brandId }: { brandId: string }) {
  const queue = useMediaUpload(brandId, { largeMedia: true });
  const [first] = queue.uploads;
  useEffect(() => {
    if (first) window.shown.push({ status: first.status, progress: first.progress });
  }, [first]);
  return (
    <>
      <input
        type="file"
        data-testid="file"
        onChange={(event) => void queue.uploadFiles(event.target.files)}
      />
      <UploadStrip
        uploads={queue.uploads}
        onPause={queue.pauseUpload}
        onResume={queue.resumeUpload}
        onRetry={queue.retryUpload}
        onCancel={queue.cancelUpload}
      />
    </>
  );
}

const { brandId, session } = await (await fetch(`/session${location.search}`)).json();
const { error } = await createSupabaseBrowserClient().auth.setSession(session);
if (error) throw error;
createRoot(document.getElementById('root') as HTMLElement).render(
  <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, library }}>
    <Uploads brandId={brandId} />
  </NextIntlClientProvider>,
);
