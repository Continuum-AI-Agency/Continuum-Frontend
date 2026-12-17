import { Bookmark, X } from '@/components/icons';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { MAX_RULE_LENGTH } from './preferenceMemory';

/** What the agent is told about this brand's taste: visible, editable and off until chosen. */
export function BrandMemory({
  enabled,
  rules,
  onEnabled,
  onEdit,
  onForget,
}: {
  enabled: boolean;
  rules: readonly string[];
  onEnabled: (enabled: boolean) => void;
  onEdit: (index: number, rule: string) => void;
  onForget: (index: number) => void;
}) {
  const t = useTranslations('organic');
  const id = useId();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="mb-2 h-auto max-w-full whitespace-normal"
          />
        }
      >
        <Bookmark aria-hidden className={enabled ? 'fill-current text-primary' : undefined} />
        {enabled ? t('directionUxMemoryOn', { count: rules.length }) : t('directionUxMemoryOff')}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        className="flex max-h-(--available-height) w-80 max-w-(--available-width) flex-col gap-3 overflow-y-auto p-3 text-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={id} className="font-medium">
            {t('directionUxMemoryUse')}
          </label>
          <Switch id={id} size="sm" checked={enabled} onCheckedChange={onEnabled} />
        </div>
        <p className="text-xs text-muted-foreground">{t('directionUxStorage')}</p>
        {rules.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('directionUxMemoryEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {rules.map((rule, index) => (
              <li key={rule} className="flex min-w-0 items-center gap-1">
                <Input
                  inputSize="sm"
                  defaultValue={rule}
                  maxLength={MAX_RULE_LENGTH}
                  aria-label={t('directionUxEditRule', { rule })}
                  onBlur={(event) => {
                    onEdit(index, event.target.value);
                    // A blank or repeated edit is refused, so show what is still saved.
                    if (!event.target.value.trim()) event.target.value = rule;
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    event.currentTarget.blur();
                  }}
                />
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label={t('directionUxForget', { rule })}
                  title={t('directionUxForget', { rule })}
                  onClick={() => onForget(index)}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
