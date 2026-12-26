import { ThumbsDown, ThumbsUp } from '@/components/icons';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  cleanRule,
  FEEDBACK_REASONS,
  type FeedbackReason,
  MAX_RULE_LENGTH,
  type OutputFeedbackValue,
} from './preferenceMemory';

const REASON_LABEL = {
  tone: 'directionUxReasonTone',
  length: 'directionUxReasonLength',
  brand: 'directionUxReasonBrand',
  relevance: 'directionUxReasonRelevance',
  accuracy: 'directionUxReasonAccuracy',
  visual: 'directionUxReasonVisual',
  other: 'directionUxReasonOther',
} as const satisfies Record<FeedbackReason, string>;
const REASON_RULE = {
  tone: 'directionUxRuleTone',
  length: 'directionUxRuleLength',
  brand: 'directionUxRuleBrand',
  relevance: 'directionUxRuleRelevance',
  accuracy: 'directionUxRuleAccuracy',
  visual: 'directionUxRuleVisual',
} as const satisfies Record<Exclude<FeedbackReason, 'other'>, string>;

type OutputFeedbackProps = {
  value: OutputFeedbackValue | undefined;
  rules: readonly string[];
  dismissed: readonly FeedbackReason[];
  /** No room for another rule until one is forgotten. */
  full: boolean;
  disabled: boolean;
  onChange: (value: OutputFeedbackValue | null) => void;
  onRemember: (rule: string) => void;
  onDismiss: (reason: FeedbackReason) => void;
  onRevise: (reason: string) => void;
};

/** One reply's rating. A reason suggests a preference, which is kept only if the person says so. */
export function OutputFeedback(props: OutputFeedbackProps) {
  const { value, rules, dismissed, full, disabled, onChange, onRemember, onDismiss } = props;
  const t = useTranslations('organic');
  const [open, setOpen] = useState(false);
  // Only a reason picked now suggests a rule; a rating restored from memory does not ask again.
  const [suggested, setSuggested] = useState<FeedbackReason | null>(null);

  const vote = (next: 'up' | 'down') => {
    const cleared = value?.vote === next;
    onChange(cleared ? null : { vote: next });
    setOpen(next === 'down' && !cleared);
    setSuggested(null);
  };
  const pick = (reason: FeedbackReason) => {
    onChange({ vote: 'down', reason });
    setSuggested(dismissed.includes(reason) ? null : reason);
  };

  return (
    <div
      data-direction-feedback=""
      className="flex min-w-0 max-w-full select-none flex-col items-start gap-1.5 pt-1 text-xs text-muted-foreground"
    >
      <div className="flex gap-0.5">
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-pressed={value?.vote === 'up'}
          aria-label={t('directionUxHelpful')}
          title={t('directionUxHelpful')}
          onClick={() => vote('up')}
        >
          <ThumbsUp aria-hidden className={value?.vote === 'up' ? 'fill-current' : undefined} />
        </Button>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-pressed={value?.vote === 'down'}
          aria-label={t('directionUxUnhelpful')}
          title={t('directionUxUnhelpful')}
          onClick={() => vote('down')}
        >
          <ThumbsDown aria-hidden className={value?.vote === 'down' ? 'fill-current' : undefined} />
        </Button>
      </div>
      {open && (
        <fieldset className="flex min-w-0 max-w-full flex-wrap gap-1">
          <legend className="mb-1">{t('directionUxReasonTitle')}</legend>
          {FEEDBACK_REASONS.map((reason) => (
            <Button
              key={reason}
              type="button"
              size="xs"
              variant={value?.reason === reason ? 'secondary' : 'outline'}
              aria-pressed={value?.reason === reason}
              onClick={() => pick(reason)}
            >
              {t(REASON_LABEL[reason])}
            </Button>
          ))}
        </fieldset>
      )}
      {open && value?.reason && value.reason !== 'other' && (
        <Button
          type="button"
          size="xs"
          variant="link"
          className="h-auto max-w-full whitespace-normal px-0 text-left"
          disabled={disabled}
          onClick={() => value.reason && props.onRevise(t(REASON_LABEL[value.reason]))}
        >
          {t('directionUxRevise')}
        </Button>
      )}
      {suggested && (
        <RuleSuggestion
          key={suggested}
          rules={rules}
          initial={suggested === 'other' ? '' : t(REASON_RULE[suggested])}
          full={full}
          onRemember={(rule) => {
            onRemember(rule);
            setSuggested(null);
            setOpen(false);
          }}
          onDismiss={() => {
            onDismiss(suggested);
            setSuggested(null);
          }}
        />
      )}
    </div>
  );
}

function RuleSuggestion({
  rules,
  initial,
  full,
  onRemember,
  onDismiss,
}: {
  rules: readonly string[];
  initial: string;
  full: boolean;
  onRemember: (rule: string) => void;
  onDismiss: () => void;
}) {
  const t = useTranslations('organic');
  const id = useId();
  const [rule, setRule] = useState(initial);
  if (initial && rules.includes(initial)) return null;
  const canSave = !full && Boolean(cleanRule(rule)) && !rules.includes(cleanRule(rule));
  return (
    <div className="flex w-full min-w-0 max-w-md flex-col gap-1.5 rounded-lg border bg-muted/40 p-2">
      <label htmlFor={id} className="font-medium text-foreground">
        {t('directionUxSuggestion')}
      </label>
      <Input
        id={id}
        inputSize="sm"
        value={rule}
        maxLength={MAX_RULE_LENGTH}
        placeholder={t('directionUxRulePlaceholder')}
        onChange={(event) => setRule(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (canSave) onRemember(rule);
        }}
      />
      <p>{t(full ? 'directionUxFull' : 'directionUxStorage')}</p>
      <div className="flex flex-wrap gap-1">
        <Button type="button" size="xs" disabled={!canSave} onClick={() => onRemember(rule)}>
          {t('directionUxRemember')}
        </Button>
        <Button type="button" size="xs" variant="ghost" onClick={onDismiss}>
          {t('directionUxDismiss')}
        </Button>
      </div>
    </div>
  );
}
