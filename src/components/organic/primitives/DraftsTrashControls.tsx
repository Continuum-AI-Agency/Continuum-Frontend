'use client';

// The toolbar's entry to Trash and "Clear drafts". Both act on the server: Clear moves drafts to
// Trash (restorable for 30 days), unlike "Clear view", which only hides cards.
import type { TrashDraftsResponse } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import { ChevronDown, Trash2 } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ClearDraftsDialog } from './ClearDraftsDialog';
import { PlannerTrashSheet } from './PlannerTrashSheet';

type DraftsTrashControlsProps = {
  brandId: string;
  /** Drafts were moved to Trash by Clear drafts. */
  onCleared: (result: TrashDraftsResponse) => void;
  /** Drafts came back from Trash. */
  onRestored: (draftIds: string[]) => void;
  disabled?: boolean;
};

export function DraftsTrashControls({
  brandId,
  onCleared,
  onRestored,
  disabled = false,
}: DraftsTrashControlsProps) {
  const t = useTranslations('organic');
  const [clearOpen, setClearOpen] = React.useState(false);
  const [trashOpen, setTrashOpen] = React.useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={disabled}
          render={
            <Button type="button" size="sm" variant="outline">
              <Trash2 className="mr-1 h-3.5 w-3.5 @max-[68rem]/planner-toolbar:mr-0" />
              <span className="@max-[68rem]/planner-toolbar:sr-only">
                {t('draftsTrash.menuLabel')}
              </span>
              <ChevronDown className="ml-1 size-3 opacity-60" aria-hidden="true" />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onClick={() => setClearOpen(true)}>
            {t('draftsTrash.clearMenuItem')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setTrashOpen(true)}>
            {t('draftsTrash.openTrash')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ClearDraftsDialog
        brandId={brandId}
        open={clearOpen}
        onOpenChange={setClearOpen}
        onCleared={onCleared}
      />
      <PlannerTrashSheet
        brandId={brandId}
        open={trashOpen}
        onOpenChange={setTrashOpen}
        onRestored={onRestored}
      />
    </>
  );
}
