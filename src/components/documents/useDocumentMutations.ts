'use client';

import { DOCUMENT_CATEGORY_DEFAULT, type DocumentCategory } from '@continuum/contracts';
import { useCallback, useRef, useState } from 'react';
import {
  createInlineDocumentUrlAction,
  createSignedDocumentUrlAction,
} from '@/app/[locale]/(post-auth)/settings/actions';
import {
  archiveDocumentAction,
  deleteDocumentPermanentlyAction,
  renameDocumentAction,
  restoreDocumentAction,
  saveDocumentPermanentlyAction,
  updateDocumentCategoryAction,
} from '@/app/[locale]/onboarding/actions';
import { useUiErrorMessage } from '@/i18n/errors';
import { uploadBrandDocument } from '@/lib/documents/uploadBrandDocument';
import type { OnboardingState } from '@/lib/onboarding/state';

export type UploadEntry = {
  key: string;
  file: File;
  status: 'uploading' | 'error';
  error?: string;
  loadedBytes?: number;
  totalBytes?: number;
  /** False once the metadata write has started or the upload has failed. */
  canCancel?: boolean;
  category: DocumentCategory;
};

type ApplyState = (state: OnboardingState) => void;

export type DocumentMutationsHandle = {
  uploads: UploadEntry[];
  uploadFiles: (
    files: File[],
    onApplied?: ApplyState,
    category?: DocumentCategory,
  ) => Promise<{ succeeded: number; failed: number }>;
  retryUpload: (key: string, onApplied?: ApplyState) => Promise<boolean>;
  discardUpload: (key: string) => void;
  /** Stops a queued or transferring upload. Returns false after finalization starts. */
  cancelUpload: (key: string) => boolean;
  /** Swap a document's bytes, keeping its id, category and history. */
  replaceDocumentFile: (
    documentId: string,
    currentVersion: number,
    file: File,
    onApplied?: ApplyState,
  ) => Promise<void>;
  renameDocument: (
    documentId: string,
    displayName: string,
    onApplied?: ApplyState,
  ) => Promise<void>;
  /** Reversible take-down. */
  archiveDocument: (documentId: string, onApplied?: ApplyState) => Promise<void>;
  restoreDocument: (documentId: string, onApplied?: ApplyState) => Promise<void>;
  /** Irreversible; only offered from the Archived view. */
  deleteDocumentPermanently: (documentId: string, onApplied?: ApplyState) => Promise<void>;
  /** Promote a one-off chat upload to permanent brand knowledge. */
  saveDocumentPermanently: (documentId: string, onApplied?: ApplyState) => Promise<void>;
  updateCategory: (
    documentId: string,
    category: DocumentCategory,
    onApplied?: ApplyState,
  ) => Promise<void>;
  openSignedUrl: (storagePath: string) => Promise<string>;
  openInlineUrl: (storagePath: string) => Promise<string>;
};

export function useDocumentMutations(
  brandId: string,
  trackProgress = false,
): DocumentMutationsHandle {
  const getUiErrorMessage = useUiErrorMessage();

  const [uploads, setUploads] = useState<UploadEntry[]>([]);
  const jobs = useRef(new Map<string, { controller: AbortController; finalizing: boolean }>());
  const createJob = useCallback((key: string) => {
    const job = { controller: new AbortController(), finalizing: false };
    jobs.current.set(key, job);
    return job;
  }, []);

  const uploadOne = useCallback(
    async (entry: UploadEntry, onApplied?: ApplyState): Promise<boolean> => {
      const job = jobs.current.get(entry.key) ?? createJob(entry.key);
      if (job.controller.signal.aborted) {
        jobs.current.delete(entry.key);
        return false;
      }
      setUploads((prev) =>
        prev.map((p) =>
          p.key === entry.key
            ? {
                ...p,
                status: 'uploading',
                error: undefined,
                loadedBytes: 0,
                totalBytes: entry.file.size,
                canCancel: true,
              }
            : p,
        ),
      );

      try {
        // Every gate, the direct-to-storage upload and the orphan cleanup live in the
        // shared uploader — this hook only owns the in-flight chip state.
        const result = await uploadBrandDocument({
          brandId,
          file: entry.file,
          category: entry.category,
          syncOnboardingState: true,
          signal: job.controller.signal,
          onProgress: trackProgress
            ? ({ uploadedBytes, totalBytes }) => {
                setUploads((prev) =>
                  prev.map((p) =>
                    p.key === entry.key ? { ...p, loadedBytes: uploadedBytes, totalBytes } : p,
                  ),
                );
              }
            : undefined,
          onFinalizing: () => {
            job.finalizing = true;
            setUploads((prev) =>
              prev.map((p) => (p.key === entry.key ? { ...p, canCancel: false } : p)),
            );
          },
        });
        if (result.state) onApplied?.(result.state);
        setUploads((prev) => prev.filter((p) => p.key !== entry.key));
        return true;
      } catch (err) {
        if (job.controller.signal.aborted) return false;
        const message = getUiErrorMessage(err);
        setUploads((prev) =>
          prev.map((p) =>
            p.key === entry.key ? { ...p, status: 'error', error: message, canCancel: false } : p,
          ),
        );
        return false;
      } finally {
        jobs.current.delete(entry.key);
      }
    },
    [brandId, createJob, getUiErrorMessage, trackProgress],
  );

  const uploadFiles = useCallback<DocumentMutationsHandle['uploadFiles']>(
    async (files, onApplied, category = DOCUMENT_CATEGORY_DEFAULT) => {
      if (files.length === 0) return { succeeded: 0, failed: 0 };
      const fresh: UploadEntry[] = files.map((file) => ({
        key: crypto.randomUUID(),
        file,
        status: 'uploading',
        totalBytes: file.size,
        canCancel: true,
        category,
      }));
      for (const entry of fresh) createJob(entry.key);
      setUploads((prev) => [...prev, ...fresh]);
      let succeeded = 0;
      let failed = 0;
      for (const entry of fresh) {
        const job = jobs.current.get(entry.key);
        const ok = await uploadOne(entry, onApplied);
        if (ok) succeeded += 1;
        else if (!job?.controller.signal.aborted) failed += 1;
      }
      return { succeeded, failed };
    },
    [createJob, uploadOne],
  );

  const retryUpload = useCallback<DocumentMutationsHandle['retryUpload']>(
    async (key, onApplied) => {
      const entry = uploads.find((u) => u.key === key);
      if (!entry || entry.status !== 'error' || jobs.current.has(key)) return false;
      return uploadOne(entry, onApplied);
    },
    [uploadOne, uploads],
  );

  const cancelUpload = useCallback<DocumentMutationsHandle['cancelUpload']>((key) => {
    const job = jobs.current.get(key);
    if (!job || job.finalizing || job.controller.signal.aborted) return false;
    job.controller.abort();
    setUploads((prev) => prev.filter((entry) => entry.key !== key));
    return true;
  }, []);

  const discardUpload = useCallback<DocumentMutationsHandle['discardUpload']>((key) => {
    setUploads((prev) => prev.filter((u) => u.key !== key));
  }, []);

  const replaceDocumentFile = useCallback<DocumentMutationsHandle['replaceDocumentFile']>(
    async (documentId, currentVersion, file, onApplied) => {
      const result = await uploadBrandDocument({
        brandId,
        file,
        syncOnboardingState: true,
        replace: { documentId, currentVersion },
      });
      if (result.state) onApplied?.(result.state);
    },
    [brandId],
  );

  const renameDocument = useCallback<DocumentMutationsHandle['renameDocument']>(
    async (documentId, displayName, onApplied) => {
      onApplied?.(await renameDocumentAction(brandId, documentId, displayName));
    },
    [brandId],
  );

  const archiveDocument = useCallback<DocumentMutationsHandle['archiveDocument']>(
    async (documentId, onApplied) => {
      onApplied?.(await archiveDocumentAction(brandId, documentId));
    },
    [brandId],
  );

  const restoreDocument = useCallback<DocumentMutationsHandle['restoreDocument']>(
    async (documentId, onApplied) => {
      onApplied?.(await restoreDocumentAction(brandId, documentId));
    },
    [brandId],
  );

  const deleteDocumentPermanently = useCallback<
    DocumentMutationsHandle['deleteDocumentPermanently']
  >(
    async (documentId, onApplied) => {
      onApplied?.(await deleteDocumentPermanentlyAction(brandId, documentId));
    },
    [brandId],
  );

  const saveDocumentPermanently = useCallback<DocumentMutationsHandle['saveDocumentPermanently']>(
    async (documentId, onApplied) => {
      onApplied?.(await saveDocumentPermanentlyAction(brandId, documentId));
    },
    [brandId],
  );

  const updateCategory = useCallback<DocumentMutationsHandle['updateCategory']>(
    async (documentId, category, onApplied) => {
      onApplied?.(await updateDocumentCategoryAction(brandId, documentId, category));
    },
    [brandId],
  );

  const openSignedUrl = useCallback<DocumentMutationsHandle['openSignedUrl']>(
    async (storagePath) => createSignedDocumentUrlAction(storagePath),
    [],
  );

  const openInlineUrl = useCallback<DocumentMutationsHandle['openInlineUrl']>(
    async (storagePath) => createInlineDocumentUrlAction(storagePath),
    [],
  );

  return {
    uploads,
    uploadFiles,
    retryUpload,
    discardUpload,
    cancelUpload,
    replaceDocumentFile,
    renameDocument,
    archiveDocument,
    restoreDocument,
    deleteDocumentPermanently,
    saveDocumentPermanently,
    updateCategory,
    openSignedUrl,
    openInlineUrl,
  };
}
