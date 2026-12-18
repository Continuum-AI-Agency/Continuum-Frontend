'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DocumentView } from '@/components/documents/types';
import { GoogleDriveImportButton } from '@/components/integrations/google-drive';
import type { DriveQueueItem } from '@/components/integrations/google-drive/driveImportQueue';
import type { DrivePickerLauncherProps } from '@/components/integrations/google-drive/DrivePickerLauncher';

// Harness for `drive:import:e2e:bench` and a visual-QA surface for the Drive import. It runs the
// REAL button, hook, API layer and dialog; only Google's Picker iframe is replaced by a stand-in
// that answers with a fixed pick, because a bench cannot drive Google's own UI. The Backend routes
// are answered by the spec (page.route). Not linked from any nav.

export const PREVIEW_BRAND_ID = '0d7f3a51-8f8a-4c1e-9a3b-2b7c5d9e1f00';

const FIXTURE_PICK = {
  action: 'picked',
  docs: [
    { id: 'drive-doc', name: 'Brand voice guide', mimeType: 'application/vnd.google-apps.document' },
    { id: 'drive-pdf', name: 'Product catalogue.pdf', mimeType: 'application/pdf' },
    { id: 'drive-deck', name: 'Launch deck', mimeType: 'application/vnd.google-apps.presentation' },
    { id: 'drive-sheet', name: 'Price list', mimeType: 'application/vnd.google-apps.spreadsheet' },
  ],
};

function StandInPicker({ session, onPicked, onCanceled }: DrivePickerLauncherProps) {
  return (
    <div
      role="dialog"
      aria-label="Stand-in Google Picker"
      data-token={session.accessToken}
      className="fixed inset-x-0 top-8 z-50 mx-auto w-80 space-y-3 rounded-lg border bg-popover p-4 shadow-lg"
    >
      <p className="text-sm">Stand-in Google Picker</p>
      <div className="flex gap-2">
        <button type="button" className="rounded border px-2 py-1 text-sm" onClick={() => onPicked(FIXTURE_PICK)}>
          Pick fixture files
        </button>
        <button type="button" className="rounded border px-2 py-1 text-sm" onClick={onCanceled}>
          Cancel
        </button>
      </div>
    </div>
  );
}

const EXCERPTS: Record<string, string> = {
  'drive-doc': 'Our voice is warm, direct and a little playful. We speak to makers, never down to them.',
  'drive-pdf': 'Spring catalogue: 42 products across three lines, with prices and launch dates.',
  'drive-sheet': 'SKU, name, list price, wholesale price, margin. 118 rows.',
};

// The rows embed_document writes, in order, as realtime would deliver them.
const STEPS: Array<Pick<DocumentView, 'status' | 'progressStep' | 'progressPercent'> & { excerpt?: true }> = [
  { status: 'processing', progressStep: 'extracting', progressPercent: 0 },
  { status: 'processing', progressStep: 'extracting', progressPercent: 45 },
  { status: 'processing', progressStep: 'extracting', progressPercent: 90 },
  { status: 'processing', progressStep: 'chunking', progressPercent: 0, excerpt: true },
  { status: 'processing', progressStep: 'embedding', progressPercent: 40, excerpt: true },
  { status: 'processing', progressStep: 'embedding', progressPercent: 85, excerpt: true },
  { status: 'ready', progressStep: 'ready', progressPercent: 100, excerpt: true },
];

/** Stands in for useDocuments: plays the ingest of every file the mocked import accepted. */
function useSimulatedIngest() {
  const [documents, setDocuments] = useState<DocumentView[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);
  const start = useCallback((items: readonly DriveQueueItem[]) => {
    const tracked = items.filter((item) => item.documentId && item.status !== 'failed');
    const view = (item: DriveQueueItem, stepIndex: number): DocumentView => {
      const step = STEPS[item.status === 'unchanged' ? STEPS.length - 1 : stepIndex] ?? STEPS[0]!;
      return {
        id: item.documentId ?? item.file.id,
        name: item.file.name,
        source: 'google-drive',
        createdAt: new Date().toISOString(),
        status: step.status,
        progressStep: step.progressStep,
        progressPercent: step.progressPercent,
        pageCount: item.file.id === 'drive-pdf' ? 12 : undefined,
        textExcerpt: step.excerpt ? EXCERPTS[item.file.id] : undefined,
      };
    };
    let stepIndex = 0;
    setDocuments(tracked.map((item) => view(item, stepIndex)));
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      stepIndex += 1;
      setDocuments(tracked.map((item) => view(item, stepIndex)));
      if (stepIndex >= STEPS.length - 1 && timer.current) clearInterval(timer.current);
    }, 450);
  }, []);
  return { documents, start };
}

export function GoogleDriveImportPreview() {
  const ingest = useSimulatedIngest();
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-8">
      <h1 className="text-lg font-semibold">Google Drive import harness</h1>
      <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
        <span className="text-xs text-muted-foreground">Documents toolbar</span>
        <GoogleDriveImportButton
          brandId={PREVIEW_BRAND_ID}
          size="xs"
          className="shadow-sm"
          pickerLauncher={StandInPicker}
          documents={ingest.documents}
          onFinished={ingest.start}
        />
      </div>
    </main>
  );
}
