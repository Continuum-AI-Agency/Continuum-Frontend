import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

type SettingsSectionProps = {
  /** Anchor for links that land on this card, as in `?section=skills#prompts`. */
  id?: string;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Secondary settings start folded: the title row opens them. */
  collapsible?: boolean;
  children: ReactNode;
};

export function SettingsSection({
  id,
  title,
  description,
  action,
  className,
  collapsible = false,
  children,
}: SettingsSectionProps) {
  // A folded card follows the WAI accordion pattern: the button sits inside the heading, so the
  // heading outline survives and the button's name is the title.
  const heading = (
    <CardTitle className="text-sm tracking-tight">
      <h2>
        {collapsible ? (
          <CollapsibleTrigger className="group/section flex items-center gap-1.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronRight
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]/section:rotate-90"
            />
            {title}
          </CollapsibleTrigger>
        ) : (
          title
        )}
      </h2>
    </CardTitle>
  );
  const header = (
    <CardHeader>
      {heading}
      {description ? <CardDescription>{description}</CardDescription> : null}
      {action ? <CardAction>{action}</CardAction> : null}
    </CardHeader>
  );
  const content = <CardContent className="flex flex-col gap-3">{children}</CardContent>;

  if (!collapsible) {
    return (
      <Card id={id} className={cn('@container/settings-section scroll-mt-4', className)}>
        {header}
        {content}
      </Card>
    );
  }
  return (
    <Collapsible
      render={<Card id={id} className={cn('@container/settings-section scroll-mt-4', className)} />}
    >
      {header}
      <CollapsibleContent>{content}</CollapsibleContent>
    </Collapsible>
  );
}
