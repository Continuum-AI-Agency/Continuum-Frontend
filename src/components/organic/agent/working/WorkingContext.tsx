'use client';

import { ChevronDown, Crop, Lock, LockOpen, Pin, X } from '@/components/icons';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { AgentMentionReference } from '@/lib/agent-references';
import { ReferenceInspector } from './ReferenceInspector';
import { usePinnedReferences } from './usePinnedReferences';
import {
  canLock,
  canPin,
  isLocked,
  readRegion,
  referenceKey,
  withMetadata,
} from './workingContextModel';

const ACTIONS = [
  { label: 'workingCompare', brief: 'workingCompareBrief', needs: 2 },
  { label: 'workingCombine', brief: 'workingCombineBrief', needs: 2 },
  { label: 'workingRank', brief: 'workingRankBrief', needs: 2 },
  { label: 'workingVariations', brief: 'workingVariationsBrief', needs: 1 },
  { label: 'workingCampaign', brief: 'workingCampaignBrief', needs: 1 },
] as const;

const CREATIVE_TYPES = new Set<AgentMentionReference['type']>([
  'canvas_node',
  'draft',
  'media_asset',
]);

type WorkingContextProps = {
  brandId: string;
  sessionId: string;
  userId: string;
  /** The chips attached to the current composer. */
  references: AgentMentionReference[];
  /** Always receives the whole next list, pins the composer lost included. */
  onChange: (next: AgentMentionReference[]) => void;
  /** Puts a brief in the composer. Never sends it. */
  onPrepare: (text: string) => void;
  disabled: boolean;
};

export function WorkingContext({
  brandId,
  sessionId,
  userId,
  references,
  onChange,
  onPrepare,
  disabled,
}: WorkingContextProps) {
  const t = useTranslations('organic');
  const locale = useLocale();
  const { pins, savePins } = usePinnedReferences({
    userId,
    brandId,
    sessionId,
    references,
    onChange,
  });
  const [inspectedKey, setInspectedKey] = useState<string | null>(null);

  if (references.length === 0) return null;

  const pinnedKeys = new Set(pins.map(referenceKey));
  const inspected = references.find((reference) => referenceKey(reference) === inspectedKey);
  const creative = references.filter((reference) => CREATIVE_TYPES.has(reference.type));

  const kindOf = (reference: AgentMentionReference) => {
    if (reference.type === 'canvas_node') return t('workingKindNode');
    if (reference.type === 'draft') return t('workingKindDraft');
    if (reference.type === 'media_asset') return t('workingKindMedia');
    return t('workingKindOther');
  };

  const update = (next: AgentMentionReference) => {
    const key = referenceKey(next);
    const swap = (item: AgentMentionReference) => (referenceKey(item) === key ? next : item);
    if (pinnedKeys.has(key)) savePins(pins.map(swap));
    onChange(references.map(swap));
  };

  const unpin = (key: string) => savePins(pins.filter((pin) => referenceKey(pin) !== key));

  const remove = (key: string) => {
    if (pinnedKeys.has(key)) unpin(key);
    onChange(references.filter((reference) => referenceKey(reference) !== key));
  };

  const listNames = (items: AgentMentionReference[]) =>
    new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      items.map((item) => `“${item.label}”`),
    );

  const prepare = (brief: (typeof ACTIONS)[number]['brief']) => {
    const locked = creative.filter(isLocked);
    const regions = creative.flatMap((reference) => {
      const region = readRegion(reference);
      if (!region) return [];
      const percent = (value: number) => Math.round(value * 100);
      return t('workingRegionBrief', {
        name: reference.label,
        left: percent(region.x),
        top: percent(region.y),
        width: percent(region.width),
        height: percent(region.height),
      });
    });
    onPrepare(
      [
        t(brief, { names: listNames(creative) }),
        ...regions,
        ...(locked.length ? [t('workingLockedBrief', { names: listNames(locked) })] : []),
      ].join(' '),
    );
  };

  return (
    <section aria-label={t('workingContext')} className="mb-2 flex min-w-0 flex-col gap-1.5">
      <ul className="flex max-h-28 min-w-0 flex-wrap gap-1.5 overflow-y-auto">
        {references.map((reference) => {
          const key = referenceKey(reference);
          const name = reference.label;
          const pinned = pinnedKeys.has(key);
          const locked = isLocked(reference);
          return (
            <li
              key={key}
              className="flex min-w-0 max-w-full items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5"
            >
              <Button
                type="button"
                size="xs"
                variant="ghost"
                className="min-w-0 shrink justify-start"
                title={name}
                aria-label={t('workingInspect', { name })}
                onClick={() => setInspectedKey(key)}
              >
                {readRegion(reference) && <Crop aria-hidden className="text-primary" />}
                <span className="truncate">{name}</span>
              </Button>
              {canPin(reference) && (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  disabled={disabled}
                  aria-pressed={pinned}
                  aria-label={t('workingPin', { name })}
                  title={t('workingPin', { name })}
                  onClick={() => (pinned ? unpin(key) : savePins([...pins, reference]))}
                >
                  <Pin aria-hidden className={pinned ? 'fill-current text-primary' : undefined} />
                </Button>
              )}
              {canLock(reference) && (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  disabled={disabled}
                  aria-pressed={locked}
                  aria-label={t('workingLock', { name })}
                  title={t('workingLock', { name })}
                  onClick={() =>
                    update(withMetadata(reference, 'locked', locked ? undefined : true))
                  }
                >
                  {locked ? (
                    <Lock aria-hidden className="text-primary" />
                  ) : (
                    <LockOpen aria-hidden />
                  )}
                </Button>
              )}
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                disabled={disabled}
                aria-label={t('workingRemove', { name })}
                title={t('workingRemove', { name })}
                onClick={() => remove(key)}
              >
                <X aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>
      {creative.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={disabled}
            render={<Button size="xs" variant="outline" className="max-w-full self-start" />}
          >
            <span className="truncate">{t('workingActions', { count: creative.length })}</span>
            <ChevronDown aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-56">
            {ACTIONS.map(({ label, brief, needs }) => (
              <DropdownMenuItem
                key={label}
                disabled={creative.length < needs}
                onSelect={() => prepare(brief)}
              >
                {t(label)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {inspected && (
        <ReferenceInspector
          key={inspectedKey}
          brandId={brandId}
          reference={inspected}
          kind={kindOf(inspected)}
          disabled={disabled}
          onRegionChange={(region) => update(withMetadata(inspected, 'region', region))}
          onClose={() => setInspectedKey(null)}
        />
      )}
    </section>
  );
}
