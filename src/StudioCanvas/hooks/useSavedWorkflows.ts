'use client';

// The saved-workflows list behind the "My workflows" panel. It loads when the panel opens or
// the brand changes, and on an explicit refresh(), never because a caller's callbacks changed
// identity: next-intl hands back a new `t` whenever the provider re-renders (a Server Action
// that refreshes the auth cookie re-renders the route), and when `t` was an effect dependency
// the panel re-fetched every ~2 s and blanked its rows behind "Loading workflows..." (Dec 20,
// La Chica de la IA: 46 list calls in 2 minutes). A refresh keeps the rows already on screen,
// and a reply for a brand the panel has left is dropped.

import React from 'react';
import type { AiStudioWorkflow } from '@/lib/schemas/aiStudio';
import { sortWorkflowsByRecency } from '../utils/workflowList';

type Options = {
  brandProfileId: string | undefined;
  isOpen: boolean;
  load: (brandProfileId: string) => Promise<AiStudioWorkflow[]>;
  onError: (error: unknown) => string;
};

export type SavedWorkflows = {
  workflows: AiStudioWorkflow[];
  /** True only while nothing is on screen yet; a refresh keeps the current rows. */
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

export function useSavedWorkflows({
  brandProfileId,
  isOpen,
  load,
  onError,
}: Options): SavedWorkflows {
  const [workflows, setWorkflows] = React.useState<AiStudioWorkflow[]>([]);
  const [loadedFor, setLoadedFor] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const latestRequest = React.useRef(0);
  const callbacks = React.useRef({ load, onError });
  React.useLayoutEffect(() => {
    callbacks.current = { load, onError };
  });

  const refresh = React.useCallback(async () => {
    const request = ++latestRequest.current;
    if (!brandProfileId) {
      setWorkflows([]);
      setLoadedFor(null);
      setPending(false);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await callbacks.current.load(brandProfileId);
      if (request !== latestRequest.current) return;
      setWorkflows(sortWorkflowsByRecency(result));
      setLoadedFor(brandProfileId);
    } catch (err) {
      if (request !== latestRequest.current) return;
      setError(callbacks.current.onError(err));
    } finally {
      if (request === latestRequest.current) setPending(false);
    }
  }, [brandProfileId]);

  React.useEffect(() => {
    if (isOpen) void refresh();
  }, [isOpen, refresh]);

  const showingCurrentBrand = loadedFor !== null && loadedFor === brandProfileId;
  return {
    workflows: showingCurrentBrand ? workflows : [],
    isLoading: pending && !showingCurrentBrand,
    error,
    refresh,
  };
}
