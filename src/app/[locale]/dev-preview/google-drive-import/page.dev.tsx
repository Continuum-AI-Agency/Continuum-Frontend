import { connection } from 'next/server';
import { Suspense } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';
import { GoogleDriveImportPreview } from './GoogleDriveImportPreview';

async function Preview() {
  await connection();
  return <GoogleDriveImportPreview />;
}

// dev-preview is outside the message-scope scan, so borrow the /open scope: its Drive handoff
// page renders the same button and dialog, so it carries every key they use.
export default function GoogleDriveImportPreviewPage() {
  return (
    <FeatureMessages scope="app/[locale]/open/layout.tsx">
      <Suspense fallback={null}>
        <Preview />
      </Suspense>
    </FeatureMessages>
  );
}
