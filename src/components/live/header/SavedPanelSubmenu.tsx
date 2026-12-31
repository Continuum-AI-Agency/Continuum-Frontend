'use client';

// "Más de este panel ›" at the end of the "…" menu's Este panel, for a saved panel: the same
// actions its tab's right-click menu holds (LiveTabs), so they are found without knowing about
// the right-click — rename, use as a template, the read-only link and who sees it (disabled, with
// one line why, for whoever may not switch it). Archivar and Bloquear stay rows of Este panel, as
// the mockup draws them.

import type { LiveCanvas } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { Copy, Ellipsis, Pencil, Share2 } from '@/components/icons';
import { BoardPrivacyMenuItems, useCanSetBoardPrivacy } from '../canvases/BoardPrivacy';
import { useShareCopy } from '../share/copy';
import {
  TopbarMenuItem,
  TopbarMenuSeparator,
  TopbarSubmenu,
  TopbarSubmenuContent,
  TopbarSubmenuTrigger,
} from './TopbarMenu';

export function SavedPanelSubmenu({
  brandId,
  canvas,
  onRename,
  onTemplate,
  onShareLink,
}: {
  brandId: string;
  canvas: LiveCanvas;
  onRename: () => void;
  onTemplate: () => void;
  onShareLink: () => void;
}) {
  const t = useTranslations('dashboard');
  const shareCopy = useShareCopy();
  const canSetPrivacy = useCanSetBoardPrivacy(brandId, canvas);
  return (
    <TopbarSubmenu>
      <TopbarSubmenuTrigger icon={<Ellipsis />} data-testid="live-menu-panel-more">
        {t('live_topbar_panel_more')}
      </TopbarSubmenuTrigger>
      <TopbarSubmenuContent className="w-[240px]" data-testid="live-menu-panel-more-menu">
        <TopbarMenuItem icon={<Pencil />} onClick={onRename} data-testid="live-menu-rename">
          {t('live_canvases_rename')}
        </TopbarMenuItem>
        <TopbarMenuItem icon={<Copy />} onClick={onTemplate} data-testid="live-menu-template">
          {t('live_canvases_use_as_template')}
        </TopbarMenuItem>
        <TopbarMenuItem icon={<Share2 />} onClick={onShareLink} data-testid="live-menu-share-link">
          {shareCopy.share}
        </TopbarMenuItem>
        <TopbarMenuSeparator />
        <BoardPrivacyMenuItems brandId={brandId} canvas={canvas} canSet={canSetPrivacy} />
      </TopbarSubmenuContent>
    </TopbarSubmenu>
  );
}
