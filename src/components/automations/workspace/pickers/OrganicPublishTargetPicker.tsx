'use client';
import { useTranslations } from 'next-intl';

// The single connected account a planner draft posts to.
//
// `platform` and `accountId` are ONE choice here, not two fields. Independently
// editable, they let a draft store `platform: 'instagram'` with a LinkedIn
// account id — a pairing nothing on the client rejects and the publisher fails
// on at run time. Every entry in this list is a real (platform, account) pair
// derived from the brand's assigned integration accounts, so the invalid
// pairing is simply not expressible.

import { Check, ChevronsUpDown } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { OrganicPublishAccountOption } from '@/lib/organic/platformAccountOptions';
import { organicPlatformLabel } from '@/lib/organic/platforms';
import { ORGANIC_POST_PLATFORM_KEYS } from '@/lib/organic/postPlatforms';
import { cn } from '@/lib/utils';
import { useOrganicPublishAccountSource } from './defaultPickerSources';
import { isUnsetId, type PickerSource, RawIdFallbackField } from './pickerSource';

// The connected-account platforms a draft's publisher can address (no X yet), kept in the
// planner's display order.
const TARGET_PLATFORMS = ['instagram', 'facebook', 'linkedin', 'tiktok', 'youtube'] as const;
type OrganicPublishTargetPlatform = (typeof TARGET_PLATFORMS)[number];
const isTargetPlatform = (platform: string): platform is OrganicPublishTargetPlatform =>
  (TARGET_PLATFORMS as readonly string[]).includes(platform);
const TARGET_PLATFORM_KEYS = ORGANIC_POST_PLATFORM_KEYS.filter(isTargetPlatform);

export type OrganicPublishTarget = {
  platform: OrganicPublishTargetPlatform;
  accountId: string;
};

export function OrganicPublishTargetPicker({
  brandId,
  value,
  disabled,
  onChange,
  useSource = useOrganicPublishAccountSource,
}: {
  brandId?: string;
  value: OrganicPublishTarget;
  disabled: boolean;
  onChange: (next: OrganicPublishTarget) => void;
  useSource?: PickerSource<OrganicPublishAccountOption>;
}) {
  const uiText = useTranslations('automations');
  const [open, setOpen] = useState(false);
  const platformFieldId = useId();
  const { items, isLoading, isError } = useSource(brandId);
  const accountId = isUnsetId(value.accountId) ? null : value.accountId;
  const optionLabel = (option: OrganicPublishAccountOption) =>
    option.personalProfile
      ? uiText('linkedin_personal_profile', { name: option.label })
      : option.label;

  const groups = useMemo(() => {
    return TARGET_PLATFORM_KEYS.map((platform) => ({
      platform,
      label: organicPlatformLabel(platform),
      options: items.filter((item) => item.platform === platform),
    })).filter((group) => group.options.length > 0);
  }, [items]);

  const selected = accountId
    ? items.find((item) => item.accountId === accountId && item.platform === value.platform)
    : undefined;

  // An outage must never make a stored target uneditable, and it must never
  // silently rewrite it either — so both halves of the pair stay editable, as
  // the plain fields they were before this picker existed.
  if (isError || !brandId) {
    return (
      <>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={platformFieldId}>{uiText('publish_platform_369af58')}</Label>
          <Select
            value={value.platform}
            disabled={disabled}
            onValueChange={(platform) =>
              onChange({
                platform: platform as OrganicPublishTargetPlatform,
                accountId: value.accountId,
              })
            }
          >
            <SelectTrigger id={platformFieldId} aria-label={uiText('publish_platform_369af58')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TARGET_PLATFORM_KEYS.map((platform) => (
                <SelectItem key={platform} value={platform}>
                  {organicPlatformLabel(platform)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <RawIdFallbackField
          label={uiText('connected_account_id_032e336')}
          value={accountId}
          disabled={disabled}
          placeholder={uiText('connected_account_id_45a838d')}
          reason={brandId ? uiText('m_1298860b3f') : uiText('m_498bd9fe65')}
          onChange={(raw) => onChange({ platform: value.platform, accountId: raw })}
        />
      </>
    );
  }

  const triggerLabel = isLoading
    ? uiText('loading_accounts_2494bdb')
    : selected
      ? `${selected.platformLabel} · ${optionLabel(selected)}`
      : accountId
        ? uiText('m_152924f460', { id: accountId })
        : uiText('m_1d3b2a2fce');

  return (
    <div className="flex flex-col gap-1.5">
      <Label>{uiText('publish_target_f3781a4')}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              role="combobox"
              aria-label={uiText('publish_target_f3781a4')}
              aria-expanded={open}
              disabled={disabled || isLoading || items.length === 0}
              className="w-full justify-between font-normal"
            >
              <span className="truncate">{triggerLabel}</span>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
            </Button>
          }
        />
        <PopoverContent className="w-[320px] p-0" align="start">
          <Command>
            <CommandInput
              placeholder={uiText('search_connected_accounts_016016a')}
              className="h-9 text-xs"
            />
            <CommandList>
              <CommandEmpty>{uiText('no_connected_accounts_found_e01ec9e')}</CommandEmpty>
              {groups.map((group) => (
                <CommandGroup key={group.platform} heading={group.label}>
                  {group.options.map((option) => {
                    const isSelected =
                      option.accountId === accountId && option.platform === value.platform;
                    return (
                      <CommandItem
                        key={`${option.platform}:${option.accountId}`}
                        value={`${group.label} ${optionLabel(option)} ${option.accountId}`}
                        keywords={[option.accountId]}
                        className="cursor-pointer"
                        // Platform AND account move together — that is the point.
                        onSelect={() => {
                          onChange({ platform: group.platform, accountId: option.accountId });
                          setOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            'mr-1.5 h-3.5 w-3.5',
                            isSelected ? 'opacity-100' : 'opacity-0',
                          )}
                        />
                        <span className="truncate text-xs">{optionLabel(option)}</span>
                        <span className="ml-auto truncate text-2xs text-muted-foreground">
                          {option.accountId}
                        </span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {!isLoading && items.length === 0 ? (
        <p className="text-xs leading-4 text-muted-foreground">
          {uiText('this_brand_has_no_connected_instagram_faceboo_f13c061')}
        </p>
      ) : (
        <p className="text-xs leading-4 text-muted-foreground">
          {uiText('choosing_an_account_sets_the_platform_with_it_5d88825')}
        </p>
      )}
    </div>
  );
}
