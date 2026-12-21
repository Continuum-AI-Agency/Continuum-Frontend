'use client';

// The Library's download affordance, once. Airtable #299 (and #253, #288 before it)
// is the same missing control filed against a different screen each time, so this is
// deliberately a shared component and not a per-screen handler: a new asset surface
// renders THIS and cannot ship without the control.
//
// It downloads STORED bytes through signed reads — the original via
// `downloadLibraryAsset`, a playback proxy by its own signed URL. Nothing here
// re-renders or re-generates. Video stills encode the frame on stage; PSD PNG/JPEG
// exports save the exact source version's composite as a new Library image. A raster
// image also offers an opt-in clean copy (re-encoded without AI metadata); the default
// download stays the byte-identical original.

import {
  type MediaAsset,
  PSD_STATIC_EXPORT_ROUTE,
  type PsdStaticExportResponse,
  type PsdStaticFormat,
  PUBLISH_PROVENANCE_RELEASED,
  psdStaticExportRequestSchema,
  psdStaticExportResponseSchema,
} from '@continuum/contracts';
import { Download, Loader2 } from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { DownloadAsItems } from '@/components/delivery/DownloadAsMenu';
import type { DeliveryExports } from '@/components/delivery/useDeliveryExports';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { http } from '@/lib/api/http';
import {
  downloadCleanCopy,
  downloadLibraryAsset,
  saveSignedUrl,
} from '@/lib/library/assetDownload';
import { useLibraryPlayback } from '@/lib/library/libraryPlayback';
import { activeStageVideo, downloadVideoStill } from '@/lib/library/videoPoster';
import { cn } from '@/lib/utils';

type Props = {
  brandId: string;
  asset: MediaAsset;
  /**
   * Pin an exact version. Omitted downloads the head — the grid card's only option,
   * and the right default in the detail view until a reviewer picks an older cut.
   */
  versionId?: string;
  /** `icon` for the grid card's hover chrome (the original, one click), `labelled` for a
   *  toolbar (a menu: original, playback proxies, a still of the frame on stage). */
  variant?: 'icon' | 'labelled';
  className?: string;
  /**
   * Whether the clean copy is offered: the contract's PUBLISH_PROVENANCE_RELEASED, which also
   * gates the Backend route (409 while false). Callers never pass it; tests override it to
   * cover the released menu.
   */
  cleanCopyReleased?: boolean;
  /**
   * The version's delivery exports: offers "Download as…" (any preset, or a custom spec) when
   * given. The detail view owns them, since it also shows their rows.
   */
  exports?: DeliveryExports;
};

// Only raster images decode to pixels a clean copy can be re-encoded from. An SVG is
// markup, and a PSD has its own PNG/JPEG exports.
function isRasterImage(asset: MediaAsset, fileName: string): boolean {
  return (
    asset.kind === 'image' &&
    !/svg/i.test(asset.mimeType) &&
    !/\.(?:svg|psd)$/i.test(fileName) &&
    !/photoshop|x-psd/i.test(asset.mimeType)
  );
}

export function AssetDownloadButton({
  brandId,
  asset,
  versionId,
  variant = 'labelled',
  className,
  cleanCopyReleased = PUBLISH_PROVENANCE_RELEASED,
  exports,
}: Props) {
  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('library');

  // Nullable on purpose: a card rendered outside the app shell (tests, a future
  // embed) must still offer the control rather than throw on a missing provider.
  const toast = useToastContext();
  const [busy, setBusy] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [menuOpened, setMenuOpened] = useState(false);
  const [stillReady, setStillReady] = useState(false);
  // Looked up the first time the menu opens, never for a card that is only rendered. Any
  // kind: a delivery master can hang off an image or file as well as a video.
  const playback = useLibraryPlayback({
    brandId,
    assetId: asset.id,
    versionId,
    enabled: menuOpened,
  });

  const fileName = asset.fileName || asset.title || `asset-${asset.id}`;
  const stem = fileName.replace(/\.[^.]+$/, '') || fileName;
  const label = cleaning
    ? translateUi('preparing_clean_copy_d5f809c2')
    : versionId
      ? translateUi('download_this_version_2e7c5e73')
      : translateUi('download_d6eafe82');

  const run = useCallback(
    async (save: () => Promise<void> | void, failureTitle?: string) => {
      if (busy) return;
      setBusy(true);
      try {
        await save();
      } catch (error) {
        const description = uiErrorText(error);
        console.error('[AssetDownloadButton] download failed', error);
        toast?.show({
          title: failureTitle ?? translateUi('download_failed_eae34ccb'),
          description,
          variant: 'error',
        });
      } finally {
        setBusy(false);
      }
    },
    [busy, toast, translateUi, uiErrorText],
  );

  const downloadOriginal = () =>
    run(() => downloadLibraryAsset({ brandId, assetId: asset.id, fileName, versionId }));

  const downloadPsd = (format: PsdStaticFormat) =>
    run(async () => {
      const exported = await http.request<PsdStaticExportResponse>({
        path: PSD_STATIC_EXPORT_ROUTE,
        method: 'POST',
        schema: psdStaticExportResponseSchema,
        body: psdStaticExportRequestSchema.parse({ brandId, assetId: asset.id, versionId, format }),
      });
      saveSignedUrl(exported.signedUrl, exported.fileName);
      toast?.show({
        title: translateUi('saved_to_library_7ffd8133'),
        description: exported.fileName,
        variant: 'success',
      });
    });

  const downloadClean = () =>
    run(async () => {
      setCleaning(true);
      try {
        await downloadCleanCopy({ brandId, assetId: asset.id, versionId });
      } finally {
        setCleaning(false);
      }
    }, translateUi('could_not_make_a_clean_copy_524e7d1e'));
  const icon = busy ? (
    <Loader2 className="size-3.5 animate-spin" />
  ) : (
    <Download className="size-3.5" />
  );

  if (variant === 'icon') {
    return (
      <Button
        type="button"
        variant="secondary"
        size="icon"
        // The grid card opens the asset on click; a download must not also open it.
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          void downloadOriginal();
        }}
        disabled={busy}
        title={label}
        aria-label={label}
        className={className}
      >
        {icon}
      </Button>
    );
  }

  const stageVideo = stillReady ? activeStageVideo() : null;
  const rungs = playback?.rungs ?? [];
  const audioProxy = playback?.audioProxy ?? null;
  const masters = playback?.masters ?? [];

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (!open) return;
        setMenuOpened(true);
        exports?.load();
        setStillReady(Boolean(activeStageVideo()));
      }}
    >
      <DropdownMenuTrigger
        data-testid="download-menu"
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            title={label}
            aria-label={label}
            className={cn('gap-1.5', className)}
          >
            {icon}{' '}
            {cleaning
              ? translateUi('preparing_clean_copy_d5f809c2')
              : translateUi('download_d6eafe82')}
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem data-testid="download-original" onClick={() => void downloadOriginal()}>
          {' '}
          {translateUi('original_88d759ea')}
        </DropdownMenuItem>
        {cleanCopyReleased && isRasterImage(asset, fileName) ? (
          <DropdownMenuItem
            data-testid="download-clean-copy"
            disabled={busy}
            title={translateUi('re_encoded_without_exif_xmp_iptc_or_0f53ecc0')}
            onClick={() => void downloadClean()}
            className="flex-col items-start gap-0.5"
          >
            <span>{translateUi('download_clean_copy_no_ai_metadata_eba5ff74')}</span>
            <span className="text-xs text-muted-foreground">
              {translateUi('re_encoded_without_exif_xmp_iptc_or_0f53ecc0')}
            </span>
          </DropdownMenuItem>
        ) : null}
        {/\.psd$/i.test(fileName) ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              data-testid="download-psd-png"
              disabled={busy}
              onClick={() => void downloadPsd('png')}
            >
              {' '}
              {translateUi('png_preserves_transparency_275a8ae4')}
            </DropdownMenuItem>
            <DropdownMenuItem
              data-testid="download-psd-jpeg"
              disabled={busy}
              onClick={() => void downloadPsd('jpeg')}
            >
              {' '}
              {translateUi('jpeg_white_background_5cb4496a')}
            </DropdownMenuItem>
          </>
        ) : null}
        {rungs.length > 0 || audioProxy ? (
          <>
            <DropdownMenuSeparator />
            {rungs.map((rung) => (
              <DropdownMenuItem
                key={rung.role}
                data-testid={`download-proxy-${rung.role}`}
                onClick={() =>
                  saveSignedUrl(rung.signedUrl, `${stem}-${rung.label.toLowerCase()}.mp4`)
                }
              >
                {rung.label} proxy
              </DropdownMenuItem>
            ))}
            {audioProxy ? (
              <DropdownMenuItem
                data-testid="download-proxy-audio_proxy"
                onClick={() => saveSignedUrl(audioProxy.signedUrl, `${stem}-proxy.m4a`)}
              >
                {' '}
                {translateUi('audio_proxy_aac_f4ea2d20')}
              </DropdownMenuItem>
            ) : null}
          </>
        ) : null}
        {masters.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            {masters.map((master) => (
              <DropdownMenuItem
                key={master.role}
                data-testid={`download-${master.role}`}
                title={
                  master.qcPassed
                    ? master.loudnessLufs === null
                      ? translateUi('masters_qc_passed_6513a159')
                      : translateUi('masters_qc_loudness_3814b634', {
                          lufs: master.loudnessLufs.toFixed(1),
                        })
                    : undefined
                }
                onClick={() =>
                  saveSignedUrl(master.signedUrl, `${stem}.${master.profileId}.${master.extension}`)
                }
              >
                {translateUi('masters_profile_ee30d7f7', { profile: master.label })}
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        {exports ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger data-testid="download-as">
                {translateUi('deliveryDownloadAs')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-96 w-72 overflow-y-auto">
                <DownloadAsItems exports={exports} />
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </>
        ) : null}
        {asset.kind === 'video' ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              data-testid="download-still"
              disabled={!stageVideo}
              onClick={() => {
                if (stageVideo) void run(() => downloadVideoStill(stageVideo, stem));
              }}
            >
              {' '}
              {translateUi('download_still_c4247cf2')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
