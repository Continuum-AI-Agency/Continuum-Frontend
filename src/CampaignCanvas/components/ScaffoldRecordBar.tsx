'use client';
import type { useTranslations as ScaleTranslationHook } from 'next-intl';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import React from 'react';
import { Rocket, Save, Send, Spinner } from '@/components/icons';
import { Pill, PillIndicator } from '@/components/kibo-ui/pill';
import { PAID_SCAFFOLD_TREE_QUERY_ROOT } from '@/components/paid-media/jaina/scaffold/usePaidScaffoldTree';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useUiErrorMessage } from '@/i18n/errors';
import { buildHydratedCanvasGraph, type CanvasHydration } from '@/lib/campaign-canvas/hydrate';
import {
  buildScaffoldSaveRequest,
  CanvasSaveError,
  saveScaffoldVersion,
} from '@/lib/campaign-canvas/saveVersion';
import {
  canvasReadFailureReason,
  fetchBrandScaffolds,
  fetchCanvasScaffoldRead,
  type ScaffoldSummary,
} from '@/lib/paid-media/jaina-activity-client';
import type { CanvasDeployRequest } from '../hooks/useDeployRequest';
import { graphFingerprint, useCampaignStore } from '../stores/useCampaignStore';

/**
 * The bar that turns the canvas from a sketchpad into an editor of the record.
 *
 * It picks one of the brand's scaffolds and loads it as the graph. From there:
 *   - SAVE writes the edited graph as a NEW scaffold version through the Backend's save route
 *     (the same compiler Jaina proposes through), then reloads exactly that version. Nothing is
 *     overwritten: every save is a version with its own content hash.
 *   - DEPLOY PAUSED opens the deploy approval for the version on screen — an operator action,
 *     no model turn — and the card lands in the Jaina panel, where a person approves or denies
 *     it. It is disabled while there are unsaved edits: what gets approved is always a version
 *     that exists, never the local graph.
 *   - PROPOSE VIA JAINA hands a draft to Jaina, for graphs that are not a record yet.
 */

/**
 * The named state of a canvas with nothing on it, or null when there is something to show or
 * it is still loading. A brand with proposals used to land on a blank canvas with an empty
 * picker and two disabled buttons — nothing said what the page was for
 * (PP-L1-campaign-canvas-near-blank-landing).
 */
export function recordBarEmptyState(
  params: {
    /** null while the brand's proposals are still being read. */
    scaffoldCount: number | null;
    hydration: CanvasHydration | null;
    nodeCount: number;
    isLoadingGraph: boolean;
    /** The page was opened on `?scaffold=` naming a proposal this brand's list does not hold. */
    requestedMissing?: boolean;
  },
  uiTranslate?: ScaleCopy,
): string | null {
  const { scaffoldCount, hydration, nodeCount, isLoadingGraph, requestedMissing = false } = params;
  if (scaffoldCount === null) return null;
  const canvasInUse = hydration !== null || nodeCount > 0 || isLoadingGraph;
  if (requestedMissing && !canvasInUse) {
    if (scaffoldCount === 0) {
      return uiTranslate
        ? uiTranslate('the_proposal_this_link_opened_is_not_on_this__d9ebcf1')
        : 'The proposal this link opened is not on this brand, and it has no other proposal yet. Ask Jaina to propose a campaign.';
    }
    return uiTranslate
      ? uiTranslate('the_proposal_this_link_opened_is_not_on_this__8a679af')
      : 'The proposal this link opened is not on this brand. Pick one below, or ask Jaina to propose a campaign.';
  }
  if (scaffoldCount === 0) {
    return uiTranslate
      ? uiTranslate('no_proposals_yet_ask_jaina_to_propose_a_campa_a681317')
      : 'No proposals yet — ask Jaina to propose a campaign and it will appear here.';
  }
  if (canvasInUse) return null;
  return uiTranslate
    ? uiTranslate('nothing_on_the_canvas_yet_pick_a_proposal_to__f339fe8')
    : 'Nothing on the canvas yet. Pick a proposal to edit it here, or ask Jaina to propose a campaign.';
}

/** The picker's value: `''` is a value to the Select (an empty trigger, no placeholder), so
 *  "nothing chosen" is handed over as null. */
export function pickerValue(selectedId: string): string | null {
  return selectedId === '' ? null : selectedId;
}

/**
 * What stops Save and Deploy paused right now, each said in the words a person acts on. Pure,
 * so the rules are graded apart from the bar.
 */
export function recordBarBlockers(
  params: {
    hydration: CanvasHydration | null;
    isDirty: boolean;
    isSaving: boolean;
    deployInFlight: boolean;
  },
  uiTranslate?: ScaleCopy,
): { save: string | null; deploy: string | null } {
  const { hydration, isDirty, isSaving, deployInFlight } = params;
  if (!hydration) {
    return {
      save: uiTranslate
        ? uiTranslate('load_a_scaffold_to_save_edits_to_it_a_new_gra_a953dbf')
        : 'Load a scaffold to save edits to it. A new graph goes through Propose via Jaina.',
      deploy: uiTranslate
        ? uiTranslate('load_a_scaffold_to_deploy_it_c3ec101')
        : 'Load a scaffold to deploy it.',
    };
  }
  // A version proposed before typed plans cannot deploy — the Backend compiles from the plan —
  // but saving it, even unchanged, writes one. So Save stays enabled for exactly that case.
  const deployable = Boolean(hydration.plan) && Boolean(hydration.contentHash);
  return {
    save: isSaving
      ? uiTranslate
        ? uiTranslate('saving_23e3929')
        : 'Saving…'
      : !isDirty && deployable
        ? uiTranslate
          ? uiTranslate('no_unsaved_edits_3ac608b')
          : 'No unsaved edits.'
        : null,
    deploy: isSaving
      ? uiTranslate
        ? uiTranslate('wait_for_the_save_to_finish_818bea2')
        : 'Wait for the save to finish.'
      : deployInFlight
        ? uiTranslate
          ? uiTranslate('opening_the_approval_in_the_jaina_panel_89126c8')
          : 'Opening the approval in the Jaina panel…'
        : isDirty
          ? uiTranslate
            ? uiTranslate('save_your_edits_first_deploy_approves_a_saved_e14584a')
            : 'Save your edits first — deploy approves a saved version, never unsaved changes.'
          : !deployable
            ? uiTranslate
              ? uiTranslate('this_version_predates_one_click_deploy_save_i_7ec6c88')
              : 'This version predates one-click deploy. Save it as a new version to deploy it.'
            : // Compile-time blockers are hashed into the version; the server refuses a deploy
              // on them by name, so the button says so before anyone clicks.
              (hydration.plan?.blockers[0]?.message ?? null),
  };
}

const lifecycleTone = (lifecycle: string): 'success' | 'info' | 'warning' =>
  lifecycle === 'activated' || lifecycle === 'populated'
    ? 'success'
    : lifecycle === 'failed'
      ? 'warning'
      : 'info';

export function ScaffoldRecordBar({
  brandId,
  requestedScaffoldId = null,
  onAdAccountChange,
  onPropose,
  onDeploy,
  deployInFlight = false,
  deployRefusal = null,
  onScaffoldPicked,
}: {
  brandId: string;
  /**
   * Set by a chat card's "Open on canvas" (via `?scaffold=`). Part of the list effect's deps
   * because the scaffold it names was usually proposed AFTER this list loaded.
   */
  requestedScaffoldId?: string | null;
  /** The ad account the chat should run against: the loaded scaffold owns it. */
  onAdAccountChange: (adAccountId: string | null) => void;
  /**
   * Omitted beside the Scale chat: there the canvas saves versions and the chat follows the
   * saved one, so re-proposing the graph through a turn has nothing left to do.
   */
  onPropose?: () => void;
  /** Opens the deploy gate for the loaded version in the canvas's Jaina panel. */
  onDeploy: (request: CanvasDeployRequest) => void;
  /** A Deploy paused is on its way to the panel; a second click must not open a second gate. */
  deployInFlight?: boolean;
  /** Why the last Deploy paused opened no gate, in the Backend's words. */
  deployRefusal?: string | null;
  /** The person picked a scaffold from the list themselves: a task they opened by hand. */
  onScaffoldPicked?: () => void;
}) {
  const formatUiError = useUiErrorMessage();
  const uiText = useTranslations('scale');
  const { show: toast } = useToast();
  const queryClient = useQueryClient();
  const hydration = useCampaignStore((store) => store.hydration);
  const reloadNonce = useCampaignStore((store) => store.reloadNonce);
  const isDirty = useCampaignStore((store) => store.isDirty);
  const nodeCount = useCampaignStore((store) => store.nodes.length);
  const loadHydratedGraph = useCampaignStore((store) => store.loadHydratedGraph);
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveIssues, setSaveIssues] = React.useState<string[]>([]);

  const [scaffolds, setScaffolds] = React.useState<ScaffoldSummary[] | null>(null);
  const [selectedId, setSelectedId] = React.useState<string>('');
  const [requestedMissing, setRequestedMissing] = React.useState(false);
  const [isLoadingGraph, setIsLoadingGraph] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Bumped by Retry: the brand read's effect re-ran only on a brand change, so a failed read
  // left the bar with an error and no way back but a reload.
  const [readAttempt, setReadAttempt] = React.useState(0);
  const readGeneration = React.useRef(0);

  React.useLayoutEffect(() => {
    // Invalidate before late promises can write into a different brand or selection.
    readGeneration.current++;
    return () => {
      readGeneration.current++;
    };
  }, [brandId, requestedScaffoldId]);

  const loadScaffold = React.useCallback(
    (scaffold: ScaffoldSummary) => {
      const generation = ++readGeneration.current;
      const isCurrent = () => generation === readGeneration.current;
      setSelectedId(scaffold.id);
      setIsLoadingGraph(true);
      setError(null);
      setSaveIssues([]);
      return fetchCanvasScaffoldRead({ brandId, scaffold })
        .then((read) => {
          if (!isCurrent()) return;
          loadHydratedGraph(buildHydratedCanvasGraph(read));
          onAdAccountChange(read.scaffold.adAccountId);
          return true;
        })
        .catch((cause: unknown) => {
          if (!isCurrent()) return;
          setError(
            uiText('couldn_t_load_this_proposal_reason_7cfded2', {
              reason: canvasReadFailureReason(cause, uiText) ?? formatUiError(cause),
            }),
          );
          return false;
        })
        .finally(() => {
          if (isCurrent()) setIsLoadingGraph(false);
        });
    },
    [brandId, loadHydratedGraph, onAdAccountChange, formatUiError, uiText],
  );

  /**
   * Save = serialize the graph as it stands, write it as a new version, reload exactly that
   * version. Editing is LOCKED for the whole flight: the reload replaces the graph, so an edit
   * made in between would vanish under a "Saved" toast. The fingerprint check proves the lock
   * held; if it ever did not, the canvas keeps the newer edits and says the save lacks them.
   */
  const handleSave = React.useCallback(async () => {
    const store = useCampaignStore.getState();
    const { nodes, edges, hydration: current } = store;
    const scaffold = scaffolds?.find((entry) => entry.id === current?.scaffoldId);
    if (!current || !scaffold || store.editLocked) return;
    const snapshot = graphFingerprint(nodes, edges);
    store.setEditLocked(true);
    setIsSaving(true);
    setSaveIssues([]);
    setError(null);
    try {
      const saved = await saveScaffoldVersion({
        scaffoldId: current.scaffoldId,
        body: buildScaffoldSaveRequest({ nodes, edges, hydration: current, uiTranslate: uiText }),
      });
      const now = useCampaignStore.getState();
      if (graphFingerprint(now.nodes, now.edges) !== snapshot) {
        // The next save must build on the version just written, not on the one it replaced.
        useCampaignStore.setState({
          hydration: {
            ...current,
            versionId: saved.versionId,
            version: saved.version,
            contentHash: saved.contentHash,
            plan: saved.plan,
            lifecycle: 'proposed',
          },
        });
        toast({
          title: uiText('saved_as_v_version_without_your_latest_edits_9ddfffa', {
            version: saved.version,
          }),
          description: uiText('they_changed_while_the_save_ran_and_are_still_49a8247'),
          variant: 'warning',
        });
        return;
      }
      // Reload EXACTLY the version the save wrote — the graph on screen must be the record.
      const next = { ...scaffold, currentVersionId: saved.versionId };
      setScaffolds((rows) => rows?.map((row) => (row.id === next.id ? next : row)) ?? rows);
      const reloaded = await loadScaffold(next);
      if (!reloaded) {
        setError(uiText('canvas_reload_saved_version', { version: saved.version }));
        return;
      }
      // The chat's card for this scaffold redraws from the saved rows. Not awaited: a slow
      // refetch must never hold the save's own spinner.
      void queryClient.invalidateQueries({ queryKey: [PAID_SCAFFOLD_TREE_QUERY_ROOT] });
      toast({
        title: uiText('saved_as_v_version_a129d44', { version: saved.version }),
        description: uiText('a_new_version_of_this_scaffold_nothing_reache_499397d'),
        variant: 'success',
      });
    } catch (cause: unknown) {
      if (cause instanceof CanvasSaveError) {
        setError(cause.message);
        setSaveIssues(cause.issues);
      } else {
        setError(formatUiError(cause));
      }
    } finally {
      useCampaignStore.getState().setEditLocked(false);
      setIsSaving(false);
    }
  }, [loadScaffold, queryClient, scaffolds, toast, formatUiError, uiText]);

  // Jaina changed the scaffold on screen (attached a creative): show it. Once per request, and
  // never over unsaved edits — those are the person's, and a reload would erase them.
  const handledReloadRef = React.useRef(reloadNonce);
  React.useEffect(() => {
    if (handledReloadRef.current === reloadNonce) return;
    handledReloadRef.current = reloadNonce;
    const { hydration: current, isDirty: dirty, editLocked } = useCampaignStore.getState();
    const scaffold = scaffolds?.find((entry) => entry.id === current?.scaffoldId);
    if (!scaffold || dirty || editLocked) return;
    void loadScaffold(scaffold);
  }, [loadScaffold, reloadNonce, scaffolds]);

  const blockers = recordBarBlockers({ hydration, isDirty, isSaving, deployInFlight }, uiText);
  const saveBlockedBecause = blockers.save;
  const deployBlockedBecause = blockers.deploy;

  React.useEffect(() => {
    let cancelled = false;
    setScaffolds(null);
    setSelectedId('');
    setIsLoadingGraph(false);
    setError(null);
    fetchBrandScaffolds({ brandId })
      .then((rows) => {
        if (cancelled) return;
        setScaffolds(rows);
        setError(null);
        const requested = rows.find((row) => row.id === requestedScaffoldId);
        setRequestedMissing(Boolean(requestedScaffoldId) && !requested);
        if (requested) {
          loadScaffold(requested);
          return;
        }
        // Before anything is loaded the newest scaffold still names the account this
        // brand runs paid media on — which is what the chat needs to accept a turn.
        onAdAccountChange(rows[0]?.adAccountId ?? null);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setScaffolds([]);
        setError(
          uiText('couldn_t_load_this_brand_s_proposals_reason_845c89d', {
            reason: canvasReadFailureReason(cause, uiText) ?? formatUiError(cause),
          }),
        );
      });
    return () => {
      cancelled = true;
      readGeneration.current++;
    };
  }, [
    brandId,
    onAdAccountChange,
    requestedScaffoldId,
    loadScaffold,
    readAttempt,
    formatUiError,
    uiText,
  ]);

  const handleSelect = React.useCallback(
    (scaffoldId: string) => {
      const scaffold = scaffolds?.find((entry) => entry.id === scaffoldId);
      if (!scaffold) return;
      loadScaffold(scaffold);
      onScaffoldPicked?.();
    },
    [loadScaffold, onScaffoldPicked, scaffolds],
  );

  const emptyState = recordBarEmptyState(
    {
      scaffoldCount: scaffolds?.length ?? null,
      hydration,
      nodeCount,
      isLoadingGraph,
      requestedMissing,
    },
    uiText,
  );

  const proposeBlockedBecause = isLoadingGraph
    ? uiText('wait_for_the_selected_proposal_to_finish_load_e85d811')
    : nodeCount === 0
      ? uiText('load_a_proposal_or_add_a_node_there_is_nothin_6ec0c55')
      : null;

  return (
    <div
      className="pointer-events-auto flex max-w-[min(94vw,880px)] flex-wrap items-center gap-2 rounded-xl border bg-background/85 px-2.5 py-2 shadow-sm backdrop-blur-md"
      data-testid="canvas-record-bar"
    >
      {scaffolds === null ? (
        <Skeleton className="h-9 w-[260px] rounded-md" />
      ) : scaffolds.length === 0 ? null : (
        <Select value={pickerValue(selectedId)} onValueChange={handleSelect}>
          <SelectTrigger className="w-[260px]" data-testid="canvas-scaffold-picker">
            {/* Without `items` the closed trigger renders the raw uuid, not the name. */}
            <SelectValue
              placeholder={uiText('load_a_proposal_9e92dbc')}
              items={Object.fromEntries(scaffolds.map((scaffold) => [scaffold.id, scaffold.name]))}
            />
          </SelectTrigger>
          <SelectContent>
            {scaffolds.map((scaffold) => (
              <SelectItem key={scaffold.id} value={scaffold.id}>
                {scaffold.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {emptyState ? (
        <span className="px-1 text-muted-foreground text-xs" data-testid="canvas-record-empty">
          {emptyState}
        </span>
      ) : null}

      {isLoadingGraph ? (
        <span className="flex items-center gap-1.5 text-muted-foreground text-xs">
          <Spinner className="h-3.5 w-3.5 animate-spin" />
          {uiText('loading_dc38088')}
        </span>
      ) : null}

      {hydration ? (
        <div className="flex items-center gap-1.5" data-testid="canvas-record-version">
          <Pill className="whitespace-nowrap">
            {uiText.rich('sentence_e1e203de7227', {
              v0: () => (
                <PillIndicator variant={lifecycleTone(hydration.lifecycle)} pulse={false} />
              ),
              v1: hydration.version,
              v2: hydration.lifecycle,
            })}
          </Pill>
          {isDirty ? (
            <Pill
              className="whitespace-nowrap"
              data-testid="canvas-record-dirty"
              title={uiText('these_edits_are_local_until_you_save_them_as__66193ee')}
            >
              {uiText.rich('sentence_92eb1008de0c', {
                v0: () => <PillIndicator variant="warning" pulse={false} />,
              })}
            </Pill>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <span
          className="flex items-center gap-1.5 text-destructive-ink text-xs"
          data-testid="canvas-record-error"
          role="alert"
        >
          {error}
          <Button
            className="h-6 px-1.5 text-xs"
            data-testid="canvas-record-retry"
            onClick={() => setReadAttempt((attempt) => attempt + 1)}
            size="sm"
            type="button"
            variant="link"
          >
            {uiText('retry_942087c')}
          </Button>
        </span>
      ) : null}

      <TooltipProvider delay={180}>
        <div className="ml-auto flex items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={Boolean(saveBlockedBecause)}
                  onClick={() => void handleSave()}
                  data-testid="canvas-save"
                >
                  {isSaving ? (
                    <Spinner className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  {isSaving ? uiText('saving_096b736') : uiText('save_1509f56')}
                </Button>
              }
            />
            <TooltipContent side="bottom">
              {saveBlockedBecause ??
                uiText('saves_these_edits_as_a_new_version_nothing_re_e024a06')}
            </TooltipContent>
          </Tooltip>

          {onPropose ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    // On a loaded record, Deploy is the primary action and Jaina the alternative.
                    variant={hydration ? 'ghost' : 'default'}
                    className="gap-1.5"
                    disabled={Boolean(proposeBlockedBecause)}
                    onClick={onPropose}
                    data-testid="canvas-propose-via-jaina"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {uiText('propose_via_jaina_78b1b78')}
                  </Button>
                }
              />
              <TooltipContent side="bottom">
                {proposeBlockedBecause ??
                  uiText('sends_this_graph_to_jaina_building_it_on_meta_d1f0a79')}
              </TooltipContent>
            </Tooltip>
          ) : null}

          {hydration ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    className="gap-1.5"
                    disabled={Boolean(deployBlockedBecause)}
                    onClick={() =>
                      hydration.contentHash &&
                      onDeploy({
                        versionId: hydration.versionId,
                        contentHash: hydration.contentHash,
                        name: hydration.scaffoldName,
                        version: hydration.version,
                      })
                    }
                    data-testid="canvas-deploy-paused"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    {uiText('deploy_paused_69832af')}
                  </Button>
                }
              />
              <TooltipContent side="bottom">
                {deployBlockedBecause ??
                  uiText('opens_the_approval_to_create_this_version_on__24d37c2')}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </TooltipProvider>

      {hydration && !isDirty && (hydration.plan?.blockers.length ?? 0) > 0 ? (
        <ul
          className="w-full list-disc space-y-0.5 pl-5 text-muted-foreground text-xs"
          data-testid="canvas-deploy-blockers"
        >
          {hydration.plan?.blockers.map((blocker) => (
            <li key={`${blocker.code}:${blocker.path_key ?? ''}`} data-code={blocker.code}>
              {blocker.message}
            </li>
          ))}
        </ul>
      ) : null}

      {deployRefusal ? (
        <p
          className="w-full text-destructive text-xs"
          data-testid="canvas-deploy-refusal"
          role="alert"
        >
          {deployRefusal}
        </p>
      ) : null}

      {saveIssues.length > 0 ? (
        <ul
          className="w-full list-disc space-y-0.5 pl-5 text-destructive text-xs"
          data-testid="canvas-save-issues"
          role="alert"
        >
          {saveIssues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
