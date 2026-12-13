'use client';

// Who sees a saved board (owner decision 2026-12-13): `private` — only the person who made it (every
// new board starts here) — or `account` — everyone on the brand. The maker, or an admin / the
// owner, switches it from the board's row menu ("Privado / Toda la cuenta"); anyone else's switch
// is refused by the Backend, whose own sentence is what the person reads. A client-role reader
// only ever sees the account's boards, so the control never shows for them. The role is read for
// presentation only: the Backend decides.

import {
  type LiveBoardVisibility,
  type LiveCanvas,
  liveBoardVisibilityOf,
} from '@continuum/contracts';
import { Check, LockKeyhole, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import { useToastContext } from '@/components/ui/ToastProvider';
import { ApiError } from '@/lib/api/errors';
import { useBrandRole } from '@/lib/library/useBrandRole';
import { useSetLiveBoardVisibility } from '@/lib/live/api';
import { cn } from '@/lib/utils';

const BOARD_VISIBILITIES: readonly LiveBoardVisibility[] = ['private', 'account'];

/** The reader's role on the brand, widened: the brand_role read also answers `client`. */
function useReaderRole(brandId: string): string | null | undefined {
  return useBrandRole(brandId);
}

/** A client-role reader: sees Now's base and the account's boards, and never the privacy control. */
export function useIsClientReader(brandId: string): boolean {
  return useReaderRole(brandId) === 'client';
}

/**
 * Whether the reader may be offered the switch on this board: its maker, or an admin / the owner.
 * Waits for the role (undefined) so a client never sees it flash.
 */
export function useCanSetBoardPrivacy(brandId: string, canvas: LiveCanvas): boolean {
  const role = useReaderRole(brandId);
  if (role === undefined || role === 'client') return false;
  return canvas.mine === true || role === 'owner' || role === 'admin';
}

/** The quiet glyph a private board carries in the rail. */
export function PrivateBoardGlyph({ className }: { className?: string }) {
  const t = useTranslations('dashboard');
  return (
    <LockKeyhole
      className={cn('size-3 shrink-0 text-[var(--live-primary)]', className)}
      aria-label={t('live_board_privacy_private')}
      data-testid="live-canvas-private"
      role="img"
    />
  );
}

/** "Privado / Toda la cuenta" inside a board's row menu. */
export function BoardPrivacyMenuItems({
  brandId,
  canvas,
}: {
  brandId: string;
  canvas: LiveCanvas;
}) {
  const t = useTranslations('dashboard');
  const toast = useToastContext();
  const setVisibility = useSetLiveBoardVisibility(brandId);
  const current = liveBoardVisibilityOf(canvas);
  return (
    <DropdownMenuGroup data-testid="live-board-privacy">
      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
        {t('live_board_privacy_label')}
      </DropdownMenuLabel>
      {BOARD_VISIBILITIES.map((visibility) => (
        <DropdownMenuItem
          key={visibility}
          aria-checked={visibility === current}
          role="menuitemradio"
          data-testid={`live-board-privacy-${visibility}`}
          onClick={() => {
            if (visibility === current) return;
            setVisibility.mutate(
              { canvasId: canvas.id, boardVisibility: visibility },
              {
                onError: (error) =>
                  toast?.show({
                    title:
                      error instanceof ApiError && error.payload?.message
                        ? error.payload.message
                        : t('live_board_privacy_failed'),
                    variant: 'error',
                  }),
              },
            );
          }}
        >
          {visibility === 'private' ? <LockKeyhole /> : <Users />}
          {visibility === 'private'
            ? t('live_board_privacy_private')
            : t('live_board_privacy_account')}
          {visibility === current ? (
            <Check className="ml-auto text-[var(--live-primary)]" aria-hidden="true" />
          ) : null}
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  );
}

/** The same choice in the save dialog, as two quiet words; `private` is where it starts. */
export function BoardPrivacyChoice({
  value,
  onChange,
}: {
  value: LiveBoardVisibility;
  onChange: (value: LiveBoardVisibility) => void;
}) {
  const t = useTranslations('dashboard');
  return (
    <fieldset className="flex flex-col gap-1.5" data-testid="live-board-privacy-choice">
      <legend className="text-sm font-medium">{t('live_board_privacy_label')}</legend>
      <div className="flex items-center gap-4 text-sm">
        {BOARD_VISIBILITIES.map((visibility) => {
          const on = visibility === value;
          return (
            <button
              key={visibility}
              type="button"
              aria-pressed={on}
              data-testid={`live-board-privacy-choice-${visibility}`}
              onClick={() => onChange(visibility)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md py-1 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                on
                  ? 'font-medium text-[var(--live-primary)]'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {visibility === 'private' ? (
                <LockKeyhole className="size-3.5" aria-hidden="true" />
              ) : (
                <Users className="size-3.5" aria-hidden="true" />
              )}
              {visibility === 'private'
                ? t('live_board_privacy_private')
                : t('live_board_privacy_account')}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {value === 'private'
          ? t('live_board_privacy_private_hint')
          : t('live_board_privacy_account_hint')}
      </p>
    </fieldset>
  );
}
