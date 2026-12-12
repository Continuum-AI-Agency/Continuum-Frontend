'use client';

// Every refusal the History tab can meet, in one table keyed by the refusal's code: what it means to
// a designer and the one way past it. Every History section renders a refusal with <Refusal>, which
// shows the code as a word of its own, the reason and the control that takes the way. A section passes
// the handlers it can perform; a way it cannot perform falls back to Refresh. A code the table does
// not know shows the server's own message and Retry.
import { useTranslations as useUiTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { FOCUS_RING, type FocusRequest, refusalCode, useFocusOn } from './shared';

/** A forge message key: what a refusal means, and the label of the control past it. */
export type ForgeKey = Parameters<ReturnType<typeof useUiTranslations<'forge'>>>[0];

/**
 * The way past a refusal.
 * - propose: take the change through a proposal (the ref moves only that way);
 * - preview: preview the merge again, so the picker shows the parts as they are now;
 * - merge-or-rebase: take the update by merging it in or by rebasing onto it;
 * - pull: take the update of the template the ref follows;
 * - retype: change what was typed or picked;
 * - retry: send the same request again (the server was busy);
 * - refresh: read the state again, then act on what it shows.
 */
export type RefusalWay =
  | 'propose'
  | 'preview'
  | 'merge-or-rebase'
  | 'pull'
  | 'retype'
  | 'retry'
  | 'refresh';
export type RefusalMeaning = { key: ForgeKey; way: RefusalWay };

const meaning = (key: ForgeKey, way: RefusalWay): RefusalMeaning => ({ key, way });
const protectedRef = meaning('this_branch_is_protected_so_it_can_363c4769', 'propose');
const tracking = meaning('this_branch_follows_another_templat_531658b5', 'pull');
const releaseOnly = meaning('this_branch_is_a_release_so_it_only_8072ae12', 'refresh');
const tag = meaning('a_tag_names_one_version_for_good_so_7e54d92a', 'refresh');
const forbidden = meaning('you_don_t_have_the_access_this_need_e25d1c40', 'refresh');
const sourceClosed = meaning('the_template_this_proposal_comes_fr_83f92a7c', 'refresh');
const approval = meaning('this_proposal_needs_an_approving_re_2e1bdec0', 'refresh');
const closed = meaning('this_proposal_is_already_merged_or_bb1b6618', 'refresh');
const moved = meaning('someone_changed_this_branch_meanwhi_a80ae4df', 'refresh');
const stale = meaning('this_proposal_or_the_branch_it_merg_bfc19869', 'preview');
const unresolved = meaning('both_sides_changed_the_same_part_pr_6d9b7d15', 'preview');
const busy = meaning('the_history_is_busy_right_now_wait_1d3427df', 'retry');
const gone = meaning('that_version_or_branch_is_gone_refr_5f275a01', 'refresh');
const branchExists = meaning('a_branch_with_that_name_already_exi_e193a2a7', 'retype');
const plan = meaning('your_brand_s_plan_doesn_t_include_r_f8ac89f4', 'refresh');
const released = meaning('someone_released_to_this_target_mea_446deed9', 'refresh');
const unverified = meaning('this_version_s_files_aren_t_verifie_8bc1ad37', 'retype');
const target = meaning('that_target_can_t_take_this_release_8f95222a', 'refresh');

/**
 * forge-store's codes as the Backend's /vcs/* passthrough sends them, the spellings the Backend's own
 * routes give some of them (template_*), and the Backend's release-route codes. A Backend spelling
 * `template_forge_<code>` of a forge-store code reads as that code (codeMeaning).
 */
export const REFUSALS: Record<string, RefusalMeaning> = {
  // Guards (403, and 409 for a ref that moves only one way): someone else's rule, said with its way.
  PROTECTED_REF: protectedRef,
  template_protected_ref: protectedRef,
  TRACKING_REF: tracking,
  RELEASE_REQUIRED: releaseOnly,
  TAG_IMMUTABLE: tag,
  APPROVAL_REQUIRED: approval,
  FORBIDDEN: forbidden,
  template_forbidden: forbidden,
  RECORDER_REQUIRED: forbidden,
  SOURCE_CLOSED: sourceClosed,
  PROPOSAL_CLOSED: closed,
  // Someone moved what this write expected (409): read it again, or preview the merge again.
  REF_CONFLICT: moved,
  REF_MOVED: moved,
  template_revision_head_conflict: moved,
  STATE_CONFLICT: moved,
  OPSET_BASE_MISMATCH: moved,
  MERGE_PREVIEW_STALE: stale,
  template_merge_preview_stale: stale,
  STALE_PREVIEW: stale,
  PROPOSAL_MOVED: stale,
  MERGE_CONFLICTS: unresolved,
  MERGE_UNRESOLVED: unresolved,
  template_merge_conflicts_unresolved: unresolved,
  INVALID_RESOLUTION: unresolved,
  template_merge_resolution_invalid: unresolved,
  NOT_FAST_FORWARD: meaning('this_template_has_changes_of_its_ow_f64b4fe1', 'merge-or-rebase'),
  // The server is busy (503) or still finishing the same request: send it again shortly.
  EVENTS_BUSY: busy,
  CATALOG_CONTENDED: busy,
  DATABASE_BUSY: busy,
  DATABASE_UNAVAILABLE: busy,
  MIGRATION_PENDING: busy,
  IDEMPOTENCY_IN_FLIGHT: busy,
  // What was named is not there (404): read again to see what is.
  VERSION_NOT_FOUND: gone,
  REF_NOT_FOUND: gone,
  BRANCH_NOT_FOUND: gone,
  PROPOSAL_NOT_FOUND: gone,
  TEMPLATE_NOT_FOUND: gone,
  template_revision_not_found: gone,
  template_variant_not_found: gone,
  template_revision_source_missing: gone,
  NOT_A_FORK: meaning('this_template_was_not_forked_from_a_11c2bf23', 'refresh'),
  // What was typed or picked cannot be taken as it is.
  BRANCH_EXISTS: branchExists,
  VARIANT_EXISTS: branchExists,
  template_variant_exists: branchExists,
  INVALID_BRANCH: meaning('a_branch_name_is_1_to_120_character_594265e9', 'retype'),
  INVALID_COMMENT: meaning('a_comment_is_1_to_4_000_characters_1fd85e0f', 'retype'),
  SECRET_IN_COMMENT: meaning('this_comment_holds_a_password_or_ke_bb55a5e9', 'retype'),
  INVALID_REF: meaning('protection_names_branches_not_relea_0fbbe268', 'refresh'),
  PICK_ROOT: meaning('the_first_version_has_no_change_to_290ff36a', 'refresh'),
  PICK_MERGE: meaning('a_merge_cannot_be_copied_copy_one_o_313d8da0', 'refresh'),
  STASH_NOT_FOUND: meaning('that_work_is_no_longer_put_aside_re_02f52e1e', 'refresh'),
  NO_RECORDED_EDITS: meaning('this_branch_s_newest_change_has_no_9f038dec', 'refresh'),
  REFLOG_ENTRY_NOT_FOUND: meaning('that_move_is_too_old_to_undo_from_h_d0638ee1', 'refresh'),
  // The Backend's release routes: the plan check and the release registry.
  template_forge_tier_required: plan,
  template_release_head_conflict: released,
  template_release_idempotency_conflict: released,
  template_release_source_unverified: unverified,
  template_release_materialization_unverified: unverified,
  template_release_target_required: target,
  template_publication_target_invalid: target,
  template_release_missing: gone,
  template_variant_missing: gone,
  template_variant_archived: gone,
};

const BACKEND_SPELLING = 'template_forge_';

/** What a code means: a section's own word for it first, then the table, then its forge-store code. */
export function codeMeaning(
  code: string | null,
  meanings: Record<string, RefusalMeaning> = {},
): RefusalMeaning | undefined {
  if (!code) return undefined;
  const forgeCode = code.startsWith(BACKEND_SPELLING)
    ? code.slice(BACKEND_SPELLING.length).toUpperCase()
    : null;
  return (
    meanings[code] ??
    REFUSALS[code] ??
    (forgeCode ? (meanings[forgeCode] ?? REFUSALS[forgeCode]) : undefined)
  );
}

/** What a section can do about a refusal; `onRefresh` it always can. */
export type RefusalHandlers = {
  /** Read the state again (and clear the refused write). */
  onRefresh: () => void;
  /** Send the same request again; without it, Retry reads the state again. */
  onRetry?: () => void;
  onPropose?: () => void;
  onPreview?: () => void;
  onMode?: (mode: 'merge' | 'rebase') => void;
  onPull?: () => void;
  onRetype?: () => void;
  /** The forge message key of the retype control's label (Pick another name, Pick another version). */
  retypeLabel?: ForgeKey;
  /** Disables the controls while the way past is already running. */
  busy?: boolean;
};

/**
 * A refused History request: its code as a word of its own, what it means, and the control that gets
 * past it. `meanings` holds a section's own word for a code where the operation changes what it means
 * (who may comment, who may change protection); every other code means what REFUSALS says.
 */
export function Refusal({
  error,
  meanings,
  request,
  ...handlers
}: RefusalHandlers & {
  error: Error;
  meanings?: Record<string, RefusalMeaning>;
  /**
   * Whose answer this is, as useFocusOn takes it: omitted for a refused write (it takes focus), the
   * section's request for a read the person asked for, null for a read nobody asked for (announced,
   * focus stays where it is).
   */
  request?: FocusRequest | null;
}) {
  const translateUi = useUiTranslations('forge');
  const code = refusalCode(error);
  const known = codeMeaning(code, meanings);
  const box = useFocusOn<HTMLDivElement>(error, request);
  const control = (label: ForgeKey, act: () => void) => (
    <Button key={label} size="sm" variant="outline" disabled={handlers.busy} onClick={act}>
      {translateUi(label)}
    </Button>
  );
  const way = known?.way ?? 'retry';
  const { onMode, onPropose, onPreview, onPull, onRetype, retypeLabel } = handlers;
  const controls =
    way === 'merge-or-rebase' && onMode
      ? [
          control('merge_the_update_in_d5596fd4', () => onMode('merge')),
          control('rebase_my_changes_onto_it_9062d81b', () => onMode('rebase')),
        ]
      : way === 'propose' && onPropose
        ? [control('propose_instead_02384657', onPropose)]
        : way === 'preview' && onPreview
          ? [control('preview_again_2dd16fef', onPreview)]
          : way === 'pull' && onPull
            ? [control('take_the_update_aeb54cb1', onPull)]
            : way === 'retype' && onRetype && retypeLabel
              ? [control(retypeLabel, onRetype)]
              : way === 'retry'
                ? [control('retry_942087cc', handlers.onRetry ?? handlers.onRefresh)]
                : [control('refresh_0e916101', handlers.onRefresh)];
  return (
    <div
      ref={box}
      role="alert"
      tabIndex={-1}
      className={`flex flex-wrap items-center gap-2 text-destructive text-sm ${FOCUS_RING}`}
    >
      {/* Spaces keep the code a word of its own in the region's text, as a reader or search sees it. */}
      {code ? (
        <>
          {' '}
          <code className="text-xs">{code}</code>{' '}
        </>
      ) : null}
      <span className="flex-1">{known ? translateUi(known.key) : error.message}</span>
      {controls}
    </div>
  );
}
