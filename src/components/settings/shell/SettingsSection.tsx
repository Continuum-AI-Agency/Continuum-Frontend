import type { ReactNode } from 'react';
import { Lock } from '@/components/icons';
import { cn } from '@/lib/utils';

// One Settings card. Forms put their Save in `footer` (help on the left, actions on the right);
// toggles apply on change and need none. `readOnly` says why a member cannot change the card,
// once, instead of a tooltip on every disabled control. `variant="danger"` is for irreversible
// actions and is always the last card of its section.

type SettingsSectionProps = {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  readOnly?: string | null;
  variant?: 'default' | 'danger';
  id?: string;
  className?: string;
  children: ReactNode;
};

export function SettingsSection({
  title,
  description,
  action,
  footer,
  readOnly,
  variant = 'default',
  id,
  className,
  children,
}: SettingsSectionProps) {
  return (
    <section
      id={id}
      className={cn(
        '@container/settings-section scroll-mt-4 overflow-hidden rounded-lg border bg-card text-card-foreground',
        variant === 'danger' ? 'border-destructive/40' : 'border-border/70',
        className,
      )}
    >
      <div className="p-[var(--card-pad)] @[32rem]/settings-section:p-4">
        <header className="mb-3 flex flex-col items-stretch justify-between gap-3 @[32rem]/settings-section:flex-row @[32rem]/settings-section:items-start">
          <div className="min-w-0 space-y-1">
            <h2
              className={cn(
                'text-sm font-semibold tracking-tight',
                variant === 'danger' ? 'text-destructive' : 'text-foreground',
              )}
            >
              {title}
            </h2>
            {description ? (
              <p className="text-pretty text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </header>
        {readOnly ? (
          <p className="mb-3 flex items-center gap-2 rounded-md bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground">
            <Lock className="size-3.5 shrink-0" />
            {readOnly}
          </p>
        ) : null}
        <div className="space-y-3">{children}</div>
      </div>
      {footer ? (
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-3 border-t px-[var(--card-pad)] py-2.5 text-xs text-muted-foreground @[32rem]/settings-section:px-4',
            variant === 'danger'
              ? 'border-destructive/30 bg-destructive/5'
              : 'border-border/60 bg-muted/30',
          )}
        >
          {footer}
        </div>
      ) : null}
    </section>
  );
}
