'use client';

// Family "merge-revert" (L10, L11): the side picker a conflicting merge waits on, and the notice
// every refused History write shows with its way through.
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  type ForgeConflict,
  type ForgeResolution,
  partOf,
  type Refusal,
  refusalOf,
  shown,
} from './shared';

/** A side for each conflicting part: the target's current value, or the proposal's. */
export function ConflictPicker({
  conflicts,
  busy,
  onMerge,
  onCancel,
}: {
  conflicts: ForgeConflict[];
  busy: boolean;
  onMerge: (resolutions: ForgeResolution[]) => void;
  onCancel: () => void;
}) {
  const translateUi = useUiTranslations('forge');
  const layerLabel = (index: string) => translateUi('layer_index_b4092444', { index });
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
        checked={choices[c.target] === choice}
        onChange={() => setChoices((now) => ({ ...now, [c.target]: choice }))}
      />
      {label} <code className="text-xs">{shown(choice === 'ours' ? c.ours : c.theirs)}</code>
    </label>
  );
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3 text-sm">
      <p>{translateUi('this_proposal_conflicts_pick_a_side_830e825e')}</p>
      <ul className="flex flex-col gap-2">
        {conflicts.map((c) => (
          <li key={c.target} className="flex flex-col gap-1">
            <span className="font-medium">{partOf(c, layerLabel)}</span>
            {side(c, 'ours', translateUi('keep_current_1c215e3e'))}
            {side(c, 'theirs', translateUi('use_the_proposal_s_d4ba14fc'))}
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

export type WayThrough = { label: string; run: () => void };

const LEAD = {
  guard: 'the_template_s_rules_refused_this_006d9f4b',
  conflict: 'the_template_changed_since_this_was_34e221c6',
  other: 'this_could_not_be_done_89e08ab6',
} as const;

/**
 * A refused History action: why (its kind, the forge's message and its code) and what to do next.
 * `ways` is the family's way through this refusal; Refresh, which rereads the template, is always
 * offered.
 */
export function RefusalNotice({
  error,
  onRefresh,
  ways = () => [],
}: {
  error: unknown;
  onRefresh: () => void;
  ways?: (refusal: Refusal) => WayThrough[];
}) {
  const translateUi = useUiTranslations('forge');
  const refusal = refusalOf(error);
  return (
    <div role="alert" className="flex w-full flex-col gap-2 text-destructive text-sm">
      <p>
        {translateUi(LEAD[refusal.kind])}
        {refusal.message === refusal.code ? '' : ` ${refusal.message}`}
        {/* In parentheses: the code stays one word wherever this text runs into the next. */}
        {refusal.code ? (
          <>
            {' ('}
            <code className="text-xs">{refusal.code}</code>)
          </>
        ) : null}
      </p>
      <div className="flex flex-wrap gap-2">
        {ways(refusal).map((way) => (
          <Button key={way.label} size="sm" variant="outline" onClick={way.run}>
            {way.label}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={onRefresh}>
          {translateUi('refresh_0e916101')}
        </Button>
      </div>
    </div>
  );
}
