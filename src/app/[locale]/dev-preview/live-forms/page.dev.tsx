import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { LiveModule } from '@continuum/contracts';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { LiveFormsPreview } from './LiveFormsPreview';

// Dev-only visual-QA harness for Live modules: every visual form that can draw each module, at
// several cell widths and both row heights, so a person (or scripts/live/forms-fit.bench.ts) can
// see text that collides or spills. Not a production route: `page.dev.tsx` is only a page
// extension in development.
//
// Modules come from the anonymized recorded fixture in this repo, or from the JSON file named by
// LIVE_FORMS_FIXTURE (a local dump of real modules; it never enters the repo).

function readModules(): LiveModule[] {
  const file =
    process.env.LIVE_FORMS_FIXTURE ??
    path.join(process.cwd(), 'scripts/live/fixtures/live-recorded.json');
  const raw: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (Array.isArray(raw)) return raw as LiveModule[];
  const recorded = raw as { now?: { modules?: LiveModule[] } };
  return recorded.now?.modules ?? [];
}

async function Preview() {
  await connection();
  return <LiveFormsPreview modules={readModules()} />;
}

export default function LiveFormsPreviewPage() {
  return (
    <Suspense fallback={null}>
      <Preview />
    </Suspense>
  );
}
