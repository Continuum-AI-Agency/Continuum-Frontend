'use client';

// Family "merge-revert" (L10, L11): the side picker a conflicting merge waits on.
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { type ForgeConflict, type ForgeResolution, shown } from './shared';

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
            <code className="text-xs">{c.target}</code>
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
