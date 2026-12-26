import { connection } from 'next/server';
import { Suspense } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';
import { ContentTracePreview } from './ContentTracePreview';

async function Preview() {
  await connection();
  return <ContentTracePreview />;
}

// dev-preview is outside the message-scope scan, so borrow the planner's scope: it renders both panels.
export default function ContentTracePreviewPage() {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/organic/layout.tsx">
      <Suspense fallback={null}>
        <Preview />
      </Suspense>
    </FeatureMessages>
  );
}
