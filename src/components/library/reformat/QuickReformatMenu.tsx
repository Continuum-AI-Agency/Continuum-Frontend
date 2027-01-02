'use client';

import {
  IMAGE_REFORMAT_ASPECT_RATIOS,
  IMAGE_REFORMAT_PRESETS,
  type ImageReformatCompletedData,
  type ImageReformatMode,
  type ImageReformatPreset,
  type MediaAsset,
  type TransformOutputMode,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import type { ReactElement } from 'react';
import { useCallback, useState } from 'react';
import { Crop, Expand, Scaling, Spinner } from '@/components/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/toast-imperative';
import {
  REFORMAT_CLIENT_CODES,
  ReformatRequestError,
  runImageReformat,
} from '@/lib/library/reformatImage';

const LABEL_KEYS = {
  square: 'square_c11092bc',
  portrait: 'reformatPresetPortrait',
  vertical: 'reformatPresetVertical',
  landscape: 'landscape_e658d3ae',
} as const satisfies Record<ImageReformatPreset, string>;

/** The refusals this browser composed itself, in the UI language; a server sentence stays. */
function reformatClientErrorText(
  error: unknown,
  translateUi: ReturnType<typeof useUiTranslations<'library'>>,
): string | null {
  if (!(error instanceof ReformatRequestError)) return null;
  switch (error.code) {
    case REFORMAT_CLIENT_CODES.requestRefused:
      if (error.status === 401) return translateUi('reformatSignInAgain');
      if (error.status === 403) return translateUi('reformatNoAccess');
      return translateUi('reformatRequestFailed', { status: String(error.status ?? '') });
    case REFORMAT_CLIENT_CODES.streamNotStarted:
      return translateUi('reformatStreamNotStarted');
    case REFORMAT_CLIENT_CODES.noImage:
      return translateUi('reformatNoImage');
    default:
      return null;
  }
}

type ReformatSourceAsset = Pick<MediaAsset, 'id' | 'kind'> & Partial<Pick<MediaAsset, 'signedUrl'>>;

// The backend resolves the authoritative private object from the asset id. A
// signed URL is only a preview convenience and may expire or arrive after the
// card itself, so it must never gate a durable transform.
export function canQuickReformat(
  asset: ReformatSourceAsset | null,
  brandId: string | null | undefined,
): boolean {
  return Boolean(asset && brandId && asset.kind === 'image');
}

export function useQuickReformat({
  asset,
  brandId,
  onCompleted,
}: {
  asset: ReformatSourceAsset | null;
  brandId: string | null | undefined;
  onCompleted?(data: ImageReformatCompletedData, preset: ImageReformatPreset): void;
}) {
  const translateUi = useUiTranslations('library');

  const [running, setRunning] = useState<string | null>(null);
  const unavailable = !canQuickReformat(asset, brandId);

  const reformat = useCallback(
    async (
      mode: ImageReformatMode,
      preset: ImageReformatPreset,
      outputMode: TransformOutputMode = 'derivative',
    ) => {
      if (unavailable || running || !asset || !brandId) return;
      const label = `${translateUi(LABEL_KEYS[preset])} · ${IMAGE_REFORMAT_ASPECT_RATIOS[preset]}`;
      setRunning(`${mode}:${preset}`);
      try {
        const result = await runImageReformat({
          request: {
            brandId,
            sourceAssetId: asset.id,
            requestId: crypto.randomUUID(),
            mode,
            preset,
            outputMode,
            ...(mode === 'crop' ? { focalPoint: { x: 0.5, y: 0.5 } } : {}),
          },
        });
        onCompleted?.(result.data, preset);
        toast.success(
          outputMode === 'new_version'
            ? translateUi('value0_saved_as_a_new_version_b24d64bc', { value0: String(label) })
            : translateUi('value0_saved_to_library_31a785b6', { value0: String(label) }),
        );
      } catch (error) {
        toast.error(
          reformatClientErrorText(error, translateUi) ??
            (error instanceof Error
              ? error.message
              : translateUi('could_not_create_value0_67dabdaf', { value0: String(label) })),
        );
      } finally {
        setRunning(null);
      }
    },
    [asset, brandId, onCompleted, running, unavailable, translateUi],
  );

  return { reformat, running, unavailable };
}

export function QuickReformatMenu({
  asset,
  brandId,
  trigger,
  onCompleted,
}: {
  asset: ReformatSourceAsset;
  brandId: string;
  trigger: ReactElement;
  onCompleted?(data: ImageReformatCompletedData, preset: ImageReformatPreset): void;
}) {
  const translateUi = useUiTranslations('library');

  const { reformat, running, unavailable } = useQuickReformat({ asset, brandId, onCompleted });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex items-center gap-2">
          {running ? (
            <Spinner className="size-3.5 animate-spin" />
          ) : (
            <Scaling className="size-3.5" />
          )}{' '}
          {translateUi('reformat_for_placement_eecace7c')}
        </DropdownMenuLabel>
        <p className="px-2 pb-2 text-xs text-muted-foreground">
          {translateUi('the_original_stays_unchanged_each_s_fc4e703d')}
        </p>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={unavailable || Boolean(running)}>
            <Crop className="mr-2 size-3.5" /> {translateUi('fast_crop_6fae1d28')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-52">
            {IMAGE_REFORMAT_PRESETS.map((preset) => (
              <DropdownMenuItem key={preset} onSelect={() => void reformat('crop', preset)}>
                <span>{translateUi(LABEL_KEYS[preset])}</span>
                <span className="ml-auto font-mono text-xs text-muted-foreground">
                  {IMAGE_REFORMAT_ASPECT_RATIOS[preset]}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={unavailable || Boolean(running)}>
            <Expand className="mr-2 size-3.5" /> {translateUi('smart_expand_7ac343b0')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-52">
            {IMAGE_REFORMAT_PRESETS.map((preset) => (
              <DropdownMenuItem key={preset} onSelect={() => void reformat('smart_expand', preset)}>
                <span>{translateUi(LABEL_KEYS[preset])}</span>
                <span className="ml-auto font-mono text-xs text-muted-foreground">
                  {IMAGE_REFORMAT_ASPECT_RATIOS[preset]}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={unavailable || Boolean(running)}>
            {translateUi('save_crop_as_new_version_0adbf18f')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-52">
            {IMAGE_REFORMAT_PRESETS.map((preset) => (
              <DropdownMenuItem
                key={preset}
                onSelect={() => void reformat('crop', preset, 'new_version')}
              >
                <span>{translateUi(LABEL_KEYS[preset])}</span>
                <span className="ml-auto font-mono text-xs text-muted-foreground">
                  {IMAGE_REFORMAT_ASPECT_RATIOS[preset]}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
