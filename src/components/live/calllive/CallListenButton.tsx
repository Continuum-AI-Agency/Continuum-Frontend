'use client';

// «Escuchar llamada» on the board's top bar, beside Chat (screen 1a), for the roles that start a
// call (operator and above; the Backend checks again). Its tooltip says what it does and that
// nothing changes without an approval. It opens the start dialog (1b / 11); once the call runs on
// this computer the banner takes over and the button steps aside. A viewer sees the same chip
// disabled, with the one line that says who can (owner 2026-12-30: one Live, roles are
// permissions); the brand's client never sees it (a call never reaches the client, 2026-12-17).

import { useState } from 'react';
import { Radio } from '@/components/icons';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useBrandRole } from '@/lib/library/useBrandRole';
import { cn } from '@/lib/utils';
import { topbarChip } from '../header/topbarStyles';
import { CallStartDialog } from './CallStartDialog';
import { callLiveCopy, useCallLiveLocale } from './copy';
import { useCallBoard, useCallBoards, useCallLiveSession } from './hooks';
import { useCallLiveSnapshot } from './session';
import { recognitionLang } from './speech';

export type CallListenButtonProps = {
  brandId: string;
  /** The saved board open on the page, offered as «El tablero abierto». */
  openBoard: { canvasId: string; name: string } | null;
  onOpenCanvas(canvasId: string): void;
  /** Live started listening on this computer: the page closes the chat so the board shows big. */
  onListening?: () => void;
  className?: string;
};

const STARTERS = new Set(['owner', 'admin', 'operator']);

/** The chip itself, with its tooltip (the dev harness draws it with the tooltip open). */
export function CallListenChip({
  copy,
  onClick,
  className,
  tipOpen,
  locked = false,
}: {
  copy: ReturnType<typeof callLiveCopy>;
  onClick(): void;
  className?: string;
  tipOpen?: boolean;
  /** The reader's role starts no call: the chip shows disabled, its tooltip the one line why. */
  locked?: boolean;
}) {
  return (
    <Tooltip {...(tipOpen ? { defaultOpen: true } : {})}>
      <TooltipTrigger
        render={
          <button
            type="button"
            className={cn(
              topbarChip('outline'),
              'border-[color-mix(in_oklab,var(--live-bad)_45%,transparent)] text-[var(--live-chrome-ink)]',
              locked && 'cursor-not-allowed opacity-60 hover:bg-transparent',
              className,
            )}
            onClick={locked ? undefined : onClick}
            aria-disabled={locked ? 'true' : undefined}
            data-editable={locked ? 'false' : undefined}
            data-testid="call-listen"
          />
        }
      >
        <Radio className="text-[var(--live-bad)]" aria-hidden="true" />
        <span className="max-sm:sr-only">{copy.listen}</span>
        {locked ? (
          <span className="sr-only" data-testid="call-listen-why">
            {copy.listenRole}
          </span>
        ) : null}
      </TooltipTrigger>
      <TooltipContent className="max-w-[280px]">
        {locked ? copy.listenRole : copy.listenTip}
      </TooltipContent>
    </Tooltip>
  );
}

export function CallListenButton(props: CallListenButtonProps) {
  // Widened as BoardPrivacy reads it: brand_role also answers `client`.
  const role: string | null | undefined = useBrandRole(props.brandId);
  if (!role || role === 'client') return null;
  if (!STARTERS.has(role)) return <CallListenLocked className={props.className} />;
  return <CallListen {...props} />;
}

/** A viewer's chip: the same place and words, disabled under the one line that says who can. */
function CallListenLocked({ className }: { className?: string }) {
  const copy = callLiveCopy(useCallLiveLocale());
  return <CallListenChip copy={copy} onClick={() => {}} className={className} locked />;
}

function CallListen({ brandId, openBoard, onOpenCanvas, onListening, className }: CallListenButtonProps) {
  const locale = useCallLiveLocale();
  const copy = callLiveCopy(locale);
  const session = useCallLiveSession();
  const snapshot = useCallLiveSnapshot(session, brandId);
  const [open, setOpen] = useState(false);
  const boards = useCallBoards(brandId, open);
  const [chosenKept, setChosenKept] = useState<string | null>(null);
  const leftover = useCallBoard(brandId, open ? chosenKept : null);
  const running = snapshot.phase === 'listening' || snapshot.phase === 'ending';
  if (running) return null;
  const support = session.support();
  const problem = snapshot.problem ? copy.problem[snapshot.problem] : null;

  return (
    <>
      <CallListenChip copy={copy} onClick={() => setOpen(true)} className={className} />
      <CallStartDialog
        copy={copy}
        open={open}
        onOpenChange={setOpen}
        boards={boards.data?.boards ?? []}
        openBoard={openBoard}
        leftoverOf={(canvasId) => (canvasId === chosenKept ? (leftover.data?.leftover ?? null) : null)}
        onKeptChosen={setChosenKept}
        transcribes={support.transcribes}
        problem={open ? problem : null}
        starting={snapshot.phase === 'starting'}
        onStart={(input) =>
          void session
            .start({
              brandId,
              locale,
              lang: recognitionLang(locale, typeof navigator === 'undefined' ? undefined : navigator.language),
              ...input,
            })
            .then((ok) => {
              const stream = session.get().stream;
              if (!ok || !stream) return;
              setOpen(false);
              onOpenCanvas(stream.canvasId);
              onListening?.();
            })
        }
      />
    </>
  );
}
