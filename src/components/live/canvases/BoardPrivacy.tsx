'use client';

// Who sees a saved board (owner decision 2026-12-13): `private` — only the person who made it (every
// new board starts here) — or `account` — everyone on the brand. The maker, or an admin / the
// owner, switches it from the board's tab menu ("Privado / Toda la cuenta") or from the chip that
// opens the Live header's second bar; anyone else's switch is refused by the Backend, whose own
// sentence is what the person reads. A client-role reader only ever sees the account's boards, so the control never shows for them. The role is read for
// presentation only: the Backend decides.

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
import { useOptionalLiveContext } from '../shell/LiveContext';
import { FatigueAction } from '../usecases/FatigueAction';

const BOARD_VISIBILITIES: readonly LiveBoardVisibility[] = ['private', 'account'];

/** The reader's role on the brand, widened: the brand_role read also answers `client`. */
function useReaderRole(brandId: string): string | null | undefined {
  return useBrandRole(brandId);
}

/**
 * A client-role reader, or an owner or admin previewing the client view (the Live shell's audience):
 * sees Now's base and the account's boards, and never the privacy control.
 */
export function useIsClientReader(brandId: string): boolean {
  const previewed = useOptionalLiveContext()?.audience === 'client';
  return useReaderRole(brandId) === 'client' || previewed;
}

/**
 * Whether the reader may be offered the switch on this board: its maker, or an admin / the owner.
 * Waits for the role (undefined) so a client never sees it flash.
 */
export function useCanSetBoardPrivacy(brandId: string, canvas: LiveCanvas): boolean {
  const role = useReaderRole(brandId);
  const clientView = useOptionalLiveContext()?.audience === 'client';
  if (role === undefined || role === 'client' || clientView) return false;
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

/** "Privado / Toda la cuenta" inside a board's row menu. */
export function BoardPrivacyMenuItems({
  brandId,
  canvas,
}: {
  brandId: string;
  canvas: LiveCanvas;
}) {
  const t = useTranslations('dashboard');
  const { current, choose } = useSwitchBoardPrivacy(brandId, canvas);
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
          onClick={() => choose(visibility)}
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
 * it (the tab menu's rule) and is plain text for anyone else. Now is always the team's: its base is
 * shared and each reader's own questions stay theirs. A client-role reader sees nothing here.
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
  const isClient = useIsClientReader(brandId);
  if (isClient) return null;
  if (!canvas || canvas.kind !== 'saved') return <NowPrivacyChip className={className} />;
  return (
    <>
      <SavedPrivacyChip brandId={brandId} canvas={canvas} className={className} />
      {/* A use-case panel's own action ("Fatiga creativa" → a new creative), team readers only. */}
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
        title={t('live_board_privacy_label')}
        data-testid="live-header-privacy"
        data-editable="false"
        data-visibility={current}
      >
        <Icon aria-hidden="true" />
        <span className="max-sm:sr-only">{label(current)}</span>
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
