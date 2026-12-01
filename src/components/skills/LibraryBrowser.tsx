'use client';

// The pieces Settings → Skills shares between its skill and prompt browsers: a search
// box, one bordered list of rows, a row that opens in place, the opened row's body,
// and an archive button that asks first.

import { Archive, ChevronRight, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { Pill } from '@/components/kibo-ui/pill';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { ItemGroup } from '@/components/ui/item';
import { useToast } from '@/components/ui/ToastProvider';

export function LibrarySearch({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <InputGroup className="min-w-48 flex-1">
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onChange('');
        }}
        placeholder={label}
        aria-label={label}
      />
    </InputGroup>
  );
}

export function LibraryRows({ children }: { children: ReactNode }) {
  return (
    <ItemGroup className="gap-0 divide-y divide-border overflow-hidden rounded-lg border">
      {children}
    </ItemGroup>
  );
}

export function LibraryRow({
  title,
  badge,
  summary,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  badge?: string | null;
  summary?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className="data-[open]:bg-muted/20">
      <CollapsibleTrigger className="group/row flex w-full min-w-0 items-center gap-2 px-3 py-2 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <ChevronRight
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]/row:rotate-90"
        />
        <span className="truncate text-sm font-medium">{title}</span>
        {badge && <Pill className="shrink-0 px-1.5 text-muted-foreground">{badge}</Pill>}
        {summary && (
          <span className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground group-data-[panel-open]/row:invisible sm:block">
            {summary}
          </span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent className="px-3 pb-3 pl-8.5">{children}</CollapsibleContent>
    </Collapsible>
  );
}

export function LibraryPreview({
  description,
  body,
  tags,
  children,
}: {
  description?: string | null;
  body: string;
  tags: string[];
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-muted/50 px-3 py-2 font-sans text-sm leading-relaxed">
        {body}
      </pre>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((tag) => (
            <Pill key={tag} variant="outline" className="text-muted-foreground">
              {tag}
            </Pill>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">{children}</div>
    </div>
  );
}

// Archiving has no undo here, so it asks first; a failure keeps the dialog open and says so.
export function ArchiveButton({
  name,
  description,
  failure,
  onArchiveAction,
}: {
  name: string;
  description: string;
  failure: string;
  onArchiveAction: () => Promise<void> | void;
}) {
  const uiText = useTranslations('common');
  const { show } = useToast();
  const [archiving, setArchiving] = useState(false);
  const [open, setOpen] = useState(false);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="mr-auto text-muted-foreground hover:text-destructive"
          >
            <Archive aria-hidden />
            {uiText('archive')}
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{uiText('m_d1d13bc9f9', { v0: name })}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{uiText('cancel_19766ed')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={archiving}
            onClick={async () => {
              setArchiving(true);
              try {
                await onArchiveAction();
                setOpen(false);
              } catch {
                show({ title: failure, variant: 'error' });
              } finally {
                setArchiving(false);
              }
            }}
          >
            {uiText('archive')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
