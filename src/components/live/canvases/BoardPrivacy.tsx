'use client';

// Who sees a saved board (owner decision 2026-12-13): `private` — only the person who made it (every
// new board starts here) — or `account` — everyone on the brand. The maker, or an admin / the
// owner, switches it from the board's tab menu ("Privado / Toda la cuenta") or from the chip that
// opens the Live header's second bar; anyone else's switch is refused by the Backend, whose own
// sentence is what the person reads. Every member, the brand's client too, sees the control (one
// Live, owner 2026-12-30); whoever may not switch it sees it disabled, with one line saying why.
// The role is read for presentation only: the Backend decides.

import {
  type LiveBoardVisibility,
  type LiveCanvas,
  liveBoardVisibilityOf,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import {
  Check,
  ChevronDown,
  type IconComponent,
  Lock,
  LockKeyhole,
  Users,
} from '@/components/icons';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useBrandRole } from '@/lib/library/useBrandRole';
import { useSetLiveBoardVisibility } from '@/lib/live/api';
import { cn } from '@/lib/utils';
import { useLiveErrorText } from '../errorCopy';
import {
  TopbarMenu,
  TopbarMenuContent,
  TopbarMenuRadioGroup,
  TopbarMenuRadioItem,
  TopbarMenuTrigger,
} from '../header/TopbarMenu';
import { topbarChip } from '../header/topbarStyles';
import { FatigueAction } from '../usecases/FatigueAction';

const BOARD_VISIBILITIES: readonly LiveBoardVisibility[] = ['private', 'account'];

/**
 * Whether the reader may switch this board's privacy: its maker, or an admin / the owner. Waits
 * for the role (undefined) so the switch never flashes on for someone who may not use it.
 */
export function useCanSetBoardPrivacy(brandId: string, canvas: LiveCanvas): boolean {
  const role = useBrandRole(brandId);
  if (role === undefined) return false;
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

/**
 * The one way a board's privacy is switched, shared by the row menu and the header: a no-op on the
 * current value, and a refusal read out in the Backend's own words.
 */
function useSwitchBoardPrivacy(brandId: string, canvas: LiveCanvas) {
  const t = useTranslations('dashboard');
  const errorText = useLiveErrorText();
  const toast = useToastContext();
  const setVisibility = useSetLiveBoardVisibility(brandId);
  const current = liveBoardVisibilityOf(canvas);
  const choose = (visibility: LiveBoardVisibility) => {
    if (visibility === current) return;
    setVisibility.mutate(
      { canvasId: canvas.id, boardVisibility: visibility },
      {
        onError: (error) =>
          toast?.show({
            title: errorText(error, t('live_board_privacy_failed'), {
              read_only: t('live_board_privacy_read_only'),
            }),
            variant: 'error',
          }),
      },
    );
  };
  return { current, choose };
}

function VisibilityGlyph({
  visibility,
  className,
}: {
  visibility: LiveBoardVisibility;
  className?: string;
}) {
  return visibility === 'private' ? (
    <LockKeyhole className={className} aria-hidden="true" />
  ) : (
    <Users className={className} aria-hidden="true" />
  );
}

/**
 * "Privado / Toda la cuenta" inside a board's row menu. Whoever may not switch it reads the two
 * choices disabled, under the one line that says who can.
 */
export function BoardPrivacyMenuItems({
  brandId,
  canvas,
  canSet = true,
}: {
  brandId: string;
  canvas: LiveCanvas;
  canSet?: boolean;
}) {
  const t = useTranslations('dashboard');
  const { current, choose } = useSwitchBoardPrivacy(brandId, canvas);
  return (
    <DropdownMenuGroup data-testid="live-board-privacy" data-editable={canSet ? 'true' : 'false'}>
      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
        {t('live_board_privacy_label')}
      </DropdownMenuLabel>
      {canSet ? null : (
        <p
          className="px-2 pb-1 text-xs leading-snug text-muted-foreground"
          data-testid="live-board-privacy-why"
        >
          {t('live_board_privacy_read_only')}
        </p>
      )}
      {BOARD_VISIBILITIES.map((visibility) => (
        <DropdownMenuItem
          key={visibility}
          aria-checked={visibility === current}
          role="menuitemradio"
          data-testid={`live-board-privacy-${visibility}`}
          disabled={!canSet}
          onClick={() => {
            if (canSet) choose(visibility);
          }}
        >
          <VisibilityGlyph visibility={visibility} />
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

/**
 * Who sees the open panel, first in the Live header's second bar (owner-approved mockup,
 * 2026-12-14): a quiet chip, "Privado" or "Equipo", that opens the choice for whoever may switch
 * it (the tab menu's rule) and, for anyone else, is the same chip disabled with one line saying who
 * can. Now is always the team's: its base is shared and each reader's own questions stay theirs.
 * Every member reads it, the brand's client too (one Live, owner 2026-12-30).
 */
export function BoardPrivacyChip({
  brandId,
  canvas,
  className,
}: {
  brandId: string;
  canvas: LiveCanvas | null;
  className?: string;
}) {
  if (!canvas || canvas.kind !== 'saved') return <NowPrivacyChip className={className} />;
  return (
    <>
      <SavedPrivacyChip brandId={brandId} canvas={canvas} className={className} />
      {/* A use-case panel's own action ("Fatiga creativa" → a new creative). */}
      <FatigueAction brandId={brandId} canvas={canvas} />
    </>
  );
}

const PRIVACY_ICON: Record<LiveBoardVisibility, IconComponent> = { private: Lock, account: Users };

function NowPrivacyChip({ className }: { className?: string }) {
  const t = useTranslations('dashboard');
  return (
    <span
      className={topbarChip('ghost', cn('cursor-default hover:bg-transparent', className))}
      title={t('live_topbar_privacy_now_hint')}
      data-testid="live-header-privacy"
      data-editable="false"
      data-visibility="account"
    >
      <Users aria-hidden="true" />
      <span className="max-sm:sr-only">{t('live_topbar_privacy_account')}</span>
    </span>
  );
}

function SavedPrivacyChip({
  brandId,
  canvas,
  className,
}: {
  brandId: string;
  canvas: LiveCanvas;
  className?: string;
}) {
  const t = useTranslations('dashboard');
  const canSet = useCanSetBoardPrivacy(brandId, canvas);
  const { current, choose } = useSwitchBoardPrivacy(brandId, canvas);
  const label = (visibility: LiveBoardVisibility) =>
    visibility === 'private' ? t('live_topbar_privacy_private') : t('live_topbar_privacy_account');
  const Icon = PRIVACY_ICON[current];
  if (!canSet) {
    return (
      <span
        className={topbarChip('ghost', cn('cursor-default hover:bg-transparent', className))}
        title={t('live_board_privacy_read_only')}
        aria-disabled="true"
        data-testid="live-header-privacy"
        data-editable="false"
        data-visibility={current}
      >
        <Icon aria-hidden="true" />
        <span className="max-sm:sr-only">{label(current)}</span>
        <span className="sr-only">{t('live_board_privacy_read_only')}</span>
      </span>
    );
  }
  return (
    <TopbarMenu>
      <TopbarMenuTrigger
        className={topbarChip('ghost', className)}
        aria-label={`${t('live_board_privacy_label')}: ${label(current)}`}
        data-testid="live-header-privacy"
        data-editable="true"
        data-visibility={current}
      >
        <Icon aria-hidden="true" />
        <span className="max-sm:sr-only">{label(current)}</span>
        <ChevronDown aria-hidden="true" />
      </TopbarMenuTrigger>
      <TopbarMenuContent align="start" className="w-[260px]" data-testid="live-header-privacy-menu">
        <TopbarMenuRadioGroup
          value={current}
          onValueChange={(value) => choose(value as LiveBoardVisibility)}
        >
          {BOARD_VISIBILITIES.map((visibility) => {
            const Glyph = PRIVACY_ICON[visibility];
            return (
              <TopbarMenuRadioItem
                key={visibility}
                value={visibility}
                data-testid={`live-header-privacy-${visibility}`}
              >
                <span className="flex items-center gap-[9px]">
                  <Glyph className="text-[var(--live-chrome-ink-muted)]" aria-hidden="true" />
                  <span className="flex flex-col">
                    <span>{label(visibility)}</span>
                    <span className="text-[11px] text-[var(--live-chrome-ink-muted)]">
                      {visibility === 'private'
                        ? t('live_board_privacy_private_hint')
                        : t('live_board_privacy_account_hint')}
                    </span>
                  </span>
                </span>
              </TopbarMenuRadioItem>
            );
          })}
        </TopbarMenuRadioGroup>
      </TopbarMenuContent>
    </TopbarMenu>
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
              <VisibilityGlyph visibility={visibility} className="size-3.5" />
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
