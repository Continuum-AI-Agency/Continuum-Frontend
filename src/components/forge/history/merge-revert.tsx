'use client';

// Family "merge-revert" (L10, L11): the side picker a conflicting merge waits on, and the revert of a
// ref's newest change. A refused revert says what refusals.tsx says and offers its way past.
import { useMutation } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { writeForgeHistory } from '@/lib/library/templateSources';
import { PartName } from './changes';
import { type ForgeKey, Refusal } from './refusals';
import {
  type ForgeConflict,
  type ForgeResolution,
  type HistoryScope,
  short,
  shown,
  useHistoryKeys,
} from './shared';

/** A conflict's value on one side, as the preview shows it to a person. */
export const valueOf = (c: ForgeConflict, side: 'base' | 'ours' | 'theirs') =>
  c.display && side in c.display ? c.display[side] : c[side];

/** What the picker says, and what it calls each side: a proposal's by default. */
export type PickerWords = { intro: ForgeKey; ours: ForgeKey; theirs: ForgeKey };
const PROPOSAL_WORDS: PickerWords = {
  intro: 'this_proposal_conflicts_pick_a_side_830e825e',
  ours: 'keep_current_1c215e3e',
  theirs: 'use_the_proposal_s_d4ba14fc',
};

/** A side for each conflicting part: the target's current value, or the incoming one. */
export function ConflictPicker({
  conflicts,
  busy,
  onMerge,
  onCancel,
  words = PROPOSAL_WORDS,
}: {
  conflicts: ForgeConflict[];
  busy: boolean;
  onMerge: (resolutions: ForgeResolution[]) => void;
  onCancel: () => void;
  words?: PickerWords;
}) {
  const translateUi = useUiTranslations('forge');
  const [choices, setChoices] = useState<Record<string, ForgeResolution['choice']>>({});
  const resolutions = conflicts.flatMap((c) => {
    const choice = choices[c.target];
    return choice ? [{ target: c.target, choice }] : [];
  });
  const side = (c: ForgeConflict, choice: ForgeResolution['choice'], label: string) => (
    <label className="flex items-center gap-2">
      <input
        type="radio"
        name={c.target}
        value={choice}
        checked={choices[c.target] === choice}
        onChange={() => setChoices((now) => ({ ...now, [c.target]: choice }))}
      />
      {label} <code className="whitespace-pre-line text-xs">{shown(valueOf(c, choice))}</code>
    </label>
  );
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3 text-sm">
      <p>{translateUi(words.intro)}</p>
      <ul className="flex flex-col gap-2">
        {conflicts.map((c) => (
          <li key={c.target} className="flex flex-col gap-1">
            <span className="text-xs">
              {c.comp ? <span className="text-muted-foreground">{c.comp} › </span> : null}
              <PartName part={c} />
            </span>
            {valueOf(c, 'base') !== undefined ? (
              <span className="whitespace-pre-line text-muted-foreground text-xs">
                {translateUi('original_88d759ea')}: {shown(valueOf(c, 'base'))}
              </span>
            ) : null}
            {side(c, 'ours', translateUi(words.ours))}
            {side(c, 'theirs', translateUi(words.theirs))}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={busy || resolutions.length < conflicts.length}
          onClick={() => onMerge(resolutions)}
        >
          {translateUi('merge_with_these_choices_3db76e03')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {translateUi('cancel_19766ed6')}
        </Button>
      </div>
    </div>
  );
}

/**
 * Undo a ref's newest change: forge-store writes a new version on the ref with its parent's content
 * (`POST …/reverts`), so nothing is lost. `expected` refuses the revert if the ref moved meanwhile.
 * The change it undoes is the list shown on the same row. A protected ref refuses it, and the way
 * through is the one a protected ref asks for: the same undo on a branch of its own, proposed back.
 */
export function RevertVersion({
  brandId,
  assetId,
  branchRef,
  head,
  to,
}: HistoryScope & { branchRef: string; head: string; to: string }) {
  const translateUi = useUiTranslations('forge');
  const { refresh } = useHistoryKeys({ brandId, assetId });
  const revert = useMutation({
    mutationFn: () =>
      writeForgeHistory(brandId, assetId, 'POST', 'reverts', {
        ref: branchRef,
        to,
        expected: head,
      }),
    onSuccess: refresh,
  });
  const propose = useMutation({
    mutationFn: async () => {
      const made = await writeForgeHistory<{ branch: { id: string } }>(
        brandId,
        assetId,
        'POST',
        'branches',
        { name: `undo-${short(head)}`, from: head },
      );
      const branch = `draft.${made.branch.id}`;
      await writeForgeHistory(brandId, assetId, 'POST', 'reverts', {
        ref: branch,
        to,
        expected: head,
      });
      return writeForgeHistory(brandId, assetId, 'POST', 'proposals', {
        from: branch,
        into: branchRef,
        title: `${translateUi('undo_this_change_c1497e90')} (${short(head)})`,
      });
    },
    onSuccess: () => {
      revert.reset();
      refresh();
    },
  });
  const retry = () => {
    revert.reset();
    propose.reset();
    refresh();
  };
  return (
    <div className="flex basis-full flex-col gap-1 pl-6">
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => revert.mutate()}
        disabled={revert.isPending}
      >
        {translateUi('undo_this_change_c1497e90')}
      </Button>
      {revert.error && !propose.isSuccess ? (
        <Refusal
          scope={{ brandId, assetId }}
          error={revert.error}
          onRefresh={retry}
          onPropose={() => {
            if (!propose.isPending) propose.mutate();
          }}
          onRetry={() => revert.mutate()}
        />
      ) : null}
      {propose.error ? (
        <Refusal
          scope={{ brandId, assetId }}
          error={propose.error}
          onRefresh={retry}
          onRetry={() => propose.mutate()}
        />
      ) : null}
      {propose.isSuccess ? (
        <p className="text-muted-foreground text-sm">
          {translateUi('proposed_the_brand_s_owner_can_appr_597998da')}
        </p>
      ) : null}
    </div>
  );
}
