'use client';

import { useTranslations } from 'next-intl';
import { DocumentIngestProgress } from '@/components/documents/DocumentIngestProgress';
import type { DocumentView } from '@/components/documents/types';
import { CircleAlert } from '@/components/icons';
import { DocumentSourceIcon } from '@/components/onboarding/PlatformIcons';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import { Progress } from '@/components/ui/progress';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Spinner } from '@/components/ui/spinner';
import type { DriveFailure } from '@/lib/api/googleDrive';
import { DRIVE_FAILURE_KEYS, DRIVE_STATUS_BADGES, DRIVE_STATUS_KEYS } from './driveImportCopy';
import {
  type DriveDocumentLookup,
  type DriveQueueItem,
  queueDocument,
  queueProgress,
} from './driveImportQueue';
import type { DriveImportPhase } from './useGoogleDriveImport';

export type DriveImportDialogProps = {
  open: boolean;
  phase: DriveImportPhase;
  items: readonly DriveQueueItem[];
  failure: DriveFailure | null;
  /** The brand's documents by id, live from realtime: each imported file's parse progress. */
  documents?: DriveDocumentLookup;
  onRetry: () => void;
  onClose: () => void;
};

export function DriveImportDialog({
  open,
  phase,
  items,
  failure,
  documents,
  onRetry,
  onClose,
}: DriveImportDialogProps) {
  const uiText = useTranslations('common');
  const progress = queueProgress(items, documents);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <DocumentSourceIcon source="google-drive" size={18} />
            {uiText('driveImportDialogTitle')}
          </DialogTitle>
          {items.length > 0 ? (
            <DialogDescription>
              {uiText('driveImportDialogProgress', {
                settled: progress.settled,
                total: progress.total,
              })}
            </DialogDescription>
          ) : null}
        </DialogHeader>

        {phase === 'failed' && failure ? (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>{uiText('driveImportFailedTitle')}</AlertTitle>
            <AlertDescription>{uiText(DRIVE_FAILURE_KEYS[failure])}</AlertDescription>
          </Alert>
        ) : null}

        {items.length > 0 ? (
          <div className="space-y-3">
            <Progress
              value={progress.percent}
              aria-label={uiText('driveImportDialogProgress', {
                settled: progress.settled,
                total: progress.total,
              })}
            />
            {/* The cap sits on the viewport: the root's height is auto, and its viewport fills it. */}
            <ScrollArea viewportClassName="max-h-80 pr-2.5">
              <ItemGroup className="gap-1">
                {items.map((item) => (
                  <DriveQueueRow
                    key={item.file.id}
                    item={item}
                    document={queueDocument(item, documents)}
                  />
                ))}
              </ItemGroup>
            </ScrollArea>
            <p className="text-xs text-muted-foreground">{uiText('driveImportDialogHint')}</p>
          </div>
        ) : null}

        <DialogFooter>
          {phase === 'failed' ? (
            <Button type="button" onClick={onRetry}>
              {uiText('driveImportRetry')}
            </Button>
          ) : null}
          {phase === 'done' ? (
            <Button type="button" variant="outline" onClick={onRetry}>
              {uiText('driveImportMore')}
            </Button>
          ) : null}
          <DialogClose render={<Button type="button" variant="outline" />}>
            {uiText('close_7d9eb7a')}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DriveQueueRow({ item, document }: { item: DriveQueueItem; document?: DocumentView }) {
  const uiText = useTranslations('common');
  return (
    <Item size="xs" variant="muted" data-status={item.status}>
      <ItemMedia variant="icon">
        <DocumentSourceIcon source="google-drive" size={16} />
      </ItemMedia>
      <ItemContent className="min-w-0 flex-1">
        <ItemTitle className="w-full truncate">{item.file.name}</ItemTitle>
        {item.status === 'failed' ? (
          <ItemDescription className="text-destructive">
            {uiText(DRIVE_FAILURE_KEYS[item.failure ?? 'unknown'])}
          </ItemDescription>
        ) : null}
      </ItemContent>
      <ItemActions>
        {item.status === 'importing' ? <Spinner className="size-3.5" /> : null}
        <Badge variant={DRIVE_STATUS_BADGES[item.status]}>
          {uiText(DRIVE_STATUS_KEYS[item.status])}
        </Badge>
      </ItemActions>
      {/* Its own full-width line under the title row (Item wraps), so every bar is the same
          length whatever the badge beside the title says. Indented to the title. */}
      {document ? <DocumentIngestProgress doc={document} className="basis-full ps-6" /> : null}
    </Item>
  );
}
