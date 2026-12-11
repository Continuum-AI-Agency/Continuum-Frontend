'use client';

// Every refusal the History tab can meet, in one table: what it means in a designer's words and the
// way past it. Each section renders a refusal with <Refusal>, which shows the code as a word of its
// own, the reason, and the control that takes the way; a section passes the handlers it can perform,
// and a way it cannot perform falls back to one it can (Ask the owner, then Refresh).
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { writeForgeHistory } from '@/lib/library/templateSources';
import {
  type ForgeGraphVersion,
  forgeHistoryGraph,
  type HistoryScope,
  refusalCode,
  useHistoryKeys,
} from './shared';

/** A forge message key: what a refusal means, and the label of the control past it. */
export type ForgeKey = Parameters<ReturnType<typeof useUiTranslations<'forge'>>>[0];

/**
 * The way past a refusal.
 * - propose: take the change through a proposal (a protected ref);
 * - update: refresh, then run the write again against the new head (someone moved it);
 * - preview / resolve: preview again, so the picker shows the parts as they are now;
 * - merge-or-rebase: take a fork's update by merging it in or rebasing onto it;
 * - fetch: check the parent for updates (a tracking ref moves only that way);
 * - ask-owner: ask the brand's owner, in the version's comments (access, approval, plan);
 * - close: close the proposal (its source closed);
 * - release: go to Releases (a release or a tag moves only by releasing);
 * - retry: send the same write again (busy, or a key already spent);
 * - retype: change what was typed or picked;
 * - refresh: read the state again.
 */
export type RefusalWay =
  | 'propose'
  | 'update'
  | 'preview'
  | 'resolve'
  | 'merge-or-rebase'
  | 'fetch'
  | 'ask-owner'
  | 'close'
  | 'release'
  | 'retry'
  | 'retype'
  | 'refresh';
export type RefusalMeaning = { key: ForgeKey; way: RefusalWay };

const meaning = (key: ForgeKey, way: RefusalWay): RefusalMeaning => ({ key, way });
const protectedRef = meaning('this_branch_is_protected_so_it_can_363c4769', 'propose');
const moved = meaning('someone_changed_this_branch_meanwhi_a80ae4df', 'update');
const stale = meaning('this_proposal_or_the_branch_it_merg_bfc19869', 'preview');
const unresolved = meaning('both_sides_changed_the_same_part_pr_6d9b7d15', 'resolve');
const gone = meaning('that_version_or_branch_is_gone_refr_5f275a01', 'refresh');
const forbidden = meaning('you_don_t_have_the_access_this_need_b2bc2ef7', 'ask-owner');
const approval = meaning('this_proposal_needs_an_approving_re_dcaaae78', 'ask-owner');
const sourceClosed = meaning('the_template_this_proposal_comes_fr_c2f40d86', 'close');
const tracking = meaning('this_branch_follows_another_templat_531658b5', 'fetch');
const releaseOnly = meaning('this_branch_is_a_release_so_it_only_8072ae12', 'release');
const tag = meaning('a_tag_never_moves_once_it_s_made_re_8e751192', 'release');
const keySpent = meaning('this_request_s_key_was_already_used_ba577706', 'retry');
const busy = meaning('the_server_is_busy_right_now_try_ag_72d0e5f9', 'retry');
const plan = meaning('your_brand_s_plan_doesn_t_include_r_f8ac89f4', 'ask-owner');
const unverified = meaning('this_version_s_files_aren_t_verifie_8bc1ad37', 'retype');
const target = meaning('that_target_can_t_take_this_release_8f95222a', 'refresh');
const branchExists = meaning('a_branch_with_that_name_already_exi_e193a2a7', 'retype');
const comment = meaning('a_comment_is_1_to_4_000_characters_1fd85e0f', 'retype');
const needsApplier = meaning('this_change_edits_the_template_s_fi_07cbed4e', 'ask-owner');

/**
 * Every code forge-store answers through the Backend's /vcs/* passthrough (raw), every spelling the
 * Backend's own routes give it (template_*, backend.mjs CODES in the harness), and the Backend's
 * release-route codes. A code missing here still shows itself and the server's message, and takes the
 * way its status gives (wayByStatus).
 */
export const REFUSALS: Record<string, RefusalMeaning> = {
  PROTECTED_REF: protectedRef,
  template_protected_ref: protectedRef,
  TRACKING_REF: tracking,
  template_forge_tracking_ref: tracking,
  RELEASE_REQUIRED: releaseOnly,
  template_forge_release_required: releaseOnly,
  TAG_IMMUTABLE: tag,
  template_forge_tag_immutable: tag,
  APPROVAL_REQUIRED: approval,
  template_forge_approval_required: approval,
  SELF_REVIEW: meaning('you_can_t_approve_your_own_proposal_f5be4241', 'ask-owner'),
  template_forge_self_review: meaning('you_can_t_approve_your_own_proposal_f5be4241', 'ask-owner'),
  SOURCE_CLOSED: sourceClosed,
  template_forge_source_closed: sourceClosed,
  FORBIDDEN: forbidden,
  template_forbidden: forbidden,
  PROPOSAL_CLOSED: meaning('this_proposal_is_already_merged_or_bb1b6618', 'refresh'),
  REF_CONFLICT: moved,
  REF_MOVED: moved,
  template_revision_head_conflict: moved,
  template_forge_ref_conflict: moved,
  MERGE_PREVIEW_STALE: stale,
  template_merge_preview_stale: stale,
  PROPOSAL_MOVED: stale,
  MERGE_CONFLICTS: unresolved,
  MERGE_UNRESOLVED: unresolved,
  template_merge_conflicts_unresolved: unresolved,
  INVALID_RESOLUTION: unresolved,
  template_merge_resolution_invalid: unresolved,
  NOT_FAST_FORWARD: meaning('this_template_has_changes_of_its_ow_f64b4fe1', 'merge-or-rebase'),
  NOT_A_FORK: meaning('this_template_was_not_forked_from_a_11c2bf23', 'refresh'),
  IDEMPOTENCY_REUSED: keySpent,
  template_forge_idempotency_reused: keySpent,
  EVENTS_BUSY: busy,
  template_forge_events_busy: busy,
  CATALOG_CONTENDED: busy,
  DATABASE_BUSY: busy,
  DATABASE_UNAVAILABLE: busy,
  MIGRATION_PENDING: busy,
  IDEMPOTENCY_IN_FLIGHT: busy,
  OPSET_BASE_MISMATCH: moved,
  STATE_CONFLICT: moved,
  REPLAY_NEEDS_APPLIER: needsApplier,
  template_merge_source_review_required: needsApplier,
  PROPOSAL_EXISTS: meaning('this_branch_already_has_an_open_pro_fd24cd10', 'refresh'),
  RECORDER_REQUIRED: forbidden,
  VERSION_NOT_FOUND: gone,
  REF_NOT_FOUND: gone,
  BRANCH_NOT_FOUND: gone,
  PROPOSAL_NOT_FOUND: gone,
  TEMPLATE_NOT_FOUND: gone,
  template_revision_not_found: gone,
  template_variant_not_found: gone,
  template_revision_source_missing: gone,
  BRANCH_EXISTS: branchExists,
  template_variant_exists: branchExists,
  INVALID_BRANCH: meaning('a_branch_name_is_1_to_120_character_594265e9', 'retype'),
  PICK_ROOT: meaning('the_first_version_has_no_change_to_290ff36a', 'refresh'),
  PICK_MERGE: meaning('a_merge_cannot_be_copied_copy_one_o_313d8da0', 'refresh'),
  STASH_NOT_FOUND: meaning('that_work_is_no_longer_put_aside_re_02f52e1e', 'refresh'),
  NO_RECORDED_EDITS: meaning('this_branch_s_newest_change_has_no_9f038dec', 'refresh'),
  REFLOG_ENTRY_NOT_FOUND: meaning('that_move_is_too_old_to_undo_from_h_d0638ee1', 'refresh'),
  INVALID_COMMENT: comment,
  SECRET_IN_COMMENT: meaning('this_comment_holds_a_password_or_ke_bb55a5e9', 'retype'),
  INVALID_REF: meaning('protection_names_branches_not_relea_0fbbe268', 'refresh'),
  // The Backend's release routes: the plan check and the release registry.
  template_forge_tier_required: plan,
  template_release_head_conflict: meaning('someone_released_to_this_target_mea_446deed9', 'update'),
  template_release_idempotency_conflict: keySpent,
  template_forge_release_unsynced: meaning('the_release_was_made_but_its_versio_c4b4315f', 'retry'),
  template_release_source_unverified: unverified,
  template_release_materialization_unverified: unverified,
  template_release_target_required: target,
  template_publication_target_invalid: target,
  template_release_missing: gone,
  template_variant_missing: gone,
  template_variant_archived: gone,
};

/** The control each way offers. merge-or-rebase offers two, so it has none here. */
const LABELS: Record<Exclude<RefusalWay, 'merge-or-rebase' | 'retype'>, ForgeKey> = {
  propose: 'propose_instead_02384657',
  update: 'refresh_and_try_again_188f190e',
  preview: 'preview_again_2dd16fef',
  resolve: 'resolve_the_conflicts_2a73771f',
  fetch: 'check_for_updates_f26f3275',
  'ask-owner': 'ask_the_owner_e79144ba',
  close: 'close_this_proposal_2a46f45c',
  release: 'go_to_releases_f066e122',
  retry: 'try_again_d8b8392e',
  refresh: 'refresh_0e916101',
};

/** What a section can do about a refusal; `onRefresh` it always can. */
export type RefusalHandlers = {
  onRefresh: () => void;
  onPropose?: () => void;
  /** Refresh, then the same write against the head as it is now. */
  onUpdate?: () => void;
  /** Preview again; a merge that moved or was left unresolved shows its parts as they are now. */
  onPreview?: () => void;
  onMode?: (mode: 'merge' | 'rebase') => void;
  onFetch?: () => void;
  onClose?: () => void;
  onRetry?: () => void;
  onRetype?: () => void;
  /** The forge message key of the retype control's label (Pick another name, Edit the comment). */
  retypeLabel?: ForgeKey;
};

/** The way a section can take: the meaning's, else the nearest one it has a handler for. */
function wayFor(way: RefusalWay, h: RefusalHandlers): RefusalWay {
  const has: Record<RefusalWay, boolean> = {
    propose: Boolean(h.onPropose),
    update: Boolean(h.onUpdate),
    preview: Boolean(h.onPreview),
    resolve: Boolean(h.onPreview),
    'merge-or-rebase': Boolean(h.onMode),
    fetch: Boolean(h.onFetch),
    close: Boolean(h.onClose),
    retry: Boolean(h.onRetry),
    retype: Boolean(h.onRetype && h.retypeLabel),
    'ask-owner': true,
    release: true,
    refresh: true,
  };
  if (has[way]) return way;
  // A change a protected ref or a source refuses can still be asked of the owner; a conflict can
  // still be previewed again; anything else is read again.
  if (way === 'propose' || way === 'close') return 'ask-owner';
  if (way === 'merge-or-rebase' && has.preview) return 'resolve';
  return 'refresh';
}

/** A code this table does not know still has a way by its status: busy, not allowed, or changed. */
const wayByStatus = (error: Error): RefusalWay => {
  const status = (error as Error & { status?: number }).status;
  return status === 503 ? 'retry' : status === 403 ? 'ask-owner' : 'refresh';
};

/** Published's head as the panel last read it: the version an ask to the owner is left on. */
function usePublishedHead({ brandId, assetId }: HistoryScope) {
  const queryClient = useQueryClient();
  return () =>
    queryClient
      .getQueryData<{ versions: ForgeGraphVersion[] }>(forgeHistoryGraph(brandId, assetId).queryKey)
      ?.versions.find((v) => v.refs.includes('published'))?.id ?? null;
}

/**
 * A refused History write or read: its code as a word of its own, what it means, and the control
 * that gets past it. `meanings` overrides the shared table where a section says it better (who may
 * comment, who may change protection); an unknown code shows the server's message and Refresh.
 */
export function Refusal({
  scope,
  error,
  meanings,
  ...handlers
}: RefusalHandlers & {
  scope: HistoryScope;
  error: Error;
  meanings?: Record<string, RefusalMeaning>;
}) {
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys(scope);
  const publishedHead = usePublishedHead(scope);
  const code = refusalCode(error);
  const known = code ? (meanings?.[code] ?? REFUSALS[code]) : undefined;
  const reason = known ? translateUi(known.key) : error.message;
  const way = wayFor(known?.way ?? wayByStatus(error), handlers);
  // The owner reads the template's comments: the ask is left on published's head, with the reason.
  const ask = useMutation({
    mutationFn: () => {
      const version = publishedHead();
      if (!version) throw new Error('VERSION_NOT_FOUND');
      return writeForgeHistory(scope.brandId, scope.assetId, 'POST', 'comments', {
        version,
        body: translateUi('asking_the_brand_s_owner_for_help_v_2fc943b8', {
          value0: reason,
          value1: code ?? '',
        }),
      });
    },
    onSuccess: refresh,
  });
  const goToReleases = () => {
    const releases = document.querySelector(
      `section[aria-label="${translateUi('releases_1a6f7cae')}"]`,
    );
    releases?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    releases?.querySelector<HTMLElement>('select, button')?.focus();
  };
  const control = (label: ForgeKey, act: () => void, disabled = false) => (
    <Button key={label} size="sm" variant="outline" disabled={disabled} onClick={act}>
      {translateUi(label)}
    </Button>
  );
  const acts: Partial<Record<RefusalWay, () => void>> = {
    propose: handlers.onPropose,
    update: handlers.onUpdate,
    preview: handlers.onPreview,
    resolve: handlers.onPreview,
    fetch: handlers.onFetch,
    close: handlers.onClose,
    retry: handlers.onRetry,
  };
  const controls =
    way === 'merge-or-rebase' && handlers.onMode
      ? [
          control('merge_the_update_in_d5596fd4', () => handlers.onMode?.('merge')),
          control('rebase_my_changes_onto_it_9062d81b', () => handlers.onMode?.('rebase')),
        ]
      : way === 'retype' && handlers.onRetype && handlers.retypeLabel
        ? [control(handlers.retypeLabel, handlers.onRetype)]
        : way === 'ask-owner'
          ? ask.isSuccess
            ? []
            : [control(LABELS['ask-owner'], () => ask.mutate(), ask.isPending)]
          : way === 'release'
            ? [control(LABELS.release, goToReleases)]
            : [control(LABELS[way as keyof typeof LABELS], acts[way] ?? handlers.onRefresh)];
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-destructive text-sm">
      {/* Spaces keep the code a word of its own in the region's text, as a reader or search sees it. */}
      {code ? (
        <>
          {' '}
          <code className="text-xs">{code}</code>{' '}
        </>
      ) : null}
      <span className="flex-1">{reason}</span>
      {controls}
      {ask.isSuccess ? (
        <span className="basis-full text-muted-foreground">
          {translateUi('asked_the_brand_s_owner_in_this_ver_c510d4e5')}
        </span>
      ) : null}
      {ask.error ? (
        <span className="basis-full text-muted-foreground">
          {' '}
          <code className="text-xs">{refusalCode(ask.error) ?? ''}</code> {ask.error.message}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Refresh, then run `again` once the refreshed reads have landed: the way past a write refused because
 * its head moved. `again` reads what it needs when it runs (a ref, the query cache), not from the
 * render that was refused.
 */
export function useRefreshThen(scope: HistoryScope) {
  const { refresh } = useHistoryKeys(scope);
  return (again: () => void) => () => {
    void refresh().then(again);
  };
}
