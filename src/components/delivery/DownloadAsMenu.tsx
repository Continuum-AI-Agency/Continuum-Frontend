'use client';

import type { DeliveryPreset } from '@continuum/contracts';
import { Download, Loader2 } from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { DeliveryExports } from './useDeliveryExports';

// "Download as…": the renderer's presets grouped as it groups them (web, social, broadcast,
// post, archive, audio, stills), then Custom…. The items stand alone in Forge's render detail
// and sit in a submenu of the Library's version download menu.

/** Presets by group, groups and presets in the renderer's menu order. */
export function groupPresets(presets: readonly DeliveryPreset[]): [string, DeliveryPreset[]][] {
  const groups = new Map<string, DeliveryPreset[]>();
  for (const preset of presets)
    groups.set(preset.group, [...(groups.get(preset.group) ?? []), preset]);
  return [...groups];
}

export function DownloadAsItems({ exports }: { exports: DeliveryExports }) {
  const translateUi = useUiTranslations('library');
  const { data, isError } = exports.capabilities;

  return (
    <>
      {data ? (
        groupPresets(data.presets).map(([group, presets]) => (
          <DropdownMenuGroup key={group}>
            <DropdownMenuLabel>{translateUi('deliveryGroup', { group })}</DropdownMenuLabel>
            {presets.map((preset) => (
              <DropdownMenuItem
                key={preset.id}
                data-testid={`download-as-${preset.id}`}
                disabled={exports.requesting}
                onClick={() => void exports.request({ presetId: preset.id })}
              >
                {preset.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ))
      ) : (
        <DropdownMenuItem disabled>
          {isError
            ? translateUi('deliveryFormatsUnavailable')
            : translateUi('deliveryLoadingFormats')}
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-testid="download-as-custom"
        disabled={!data || exports.requesting}
        onClick={() => exports.setCustomOpen(true)}
      >
        {translateUi('deliveryCustom')}
      </DropdownMenuItem>
    </>
  );
}

/** The standalone menu: a trigger that says when an export is on its way. */
export function DownloadAsMenu({
  exports,
  className,
}: {
  exports: DeliveryExports;
  className?: string;
}) {
  const translateUi = useUiTranslations('library');
  const busy = exports.requesting || exports.rows.some((row) => row.state === 'processing');

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) exports.load();
      }}
    >
      <DropdownMenuTrigger
        data-testid="download-as-menu"
        render={
          <Button type="button" variant="ghost" size="sm" className={cn('gap-1', className)}>
            {busy ? (
              <Loader2 className="size-3 animate-spin" aria-hidden />
            ) : (
              <Download className="size-3" aria-hidden />
            )}
            {translateUi('deliveryDownloadAs')}
          </Button>
        }
      />
      <DropdownMenuContent align="start" className="max-h-96 w-72 overflow-y-auto">
        <DownloadAsItems exports={exports} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
