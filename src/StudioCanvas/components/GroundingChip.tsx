'use client';

// The single grounding indicator on a canvas node. Replaces the old brand badge +
// ring + hidden-skills-in-a-submenu with ONE compact chip that says, at a glance,
// what will be forced into the generation ("Brand · Light · Skills 2"). On a generation
// node, hovering (or clicking, for touch and keyboard) expands the Style menu out
// of the chip; hovering a section expands its checkbox rows as a submenu. On the
// enrich (string) node it is read-only — a plain tooltip surfaces the grounding
// inherited from the downstream generator so "tele-fill" visibly shows it is
// brand-guarded + skill-aware.

import type { BrandBookPieceKind, BrandDirectionPiece, DesignSection } from '@continuum/contracts';
import {
  canvasVisualSections,
  SECTION_AUTO_APPLY,
  suppressedDesignSections,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import React from 'react';
import {
  BrandBookPiecePreview,
  SkillConfigPreview,
} from '@/components/brand/GenerationConfigPreview';
import { ChevronDown, Gem } from '@/components/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { describeSkillForGeneration } from '@/lib/brands/generationConfigPresentation';
import { useBrandBook } from '@/lib/brands/useBrandBook.client';
import { useBrandSkills } from '@/lib/organic/skills';
import { cn } from '@/lib/utils';
import { selectNodeNeighborhood } from '../stores/studioSelectors';
import { useStudioStore } from '../stores/useStudioStore';
import {
  brandBookModeDetail,
  enforcedConcretePieces,
  groundingChipLabel,
  isBrandEnforced,
  isEntireBookEnforced,
  localizedBrandBookPiece,
} from '../utils/brandEnforcement';
import {
  type DesignGroundingContext,
  effectiveDesignSections,
  GroundingMenuSections,
} from './GroundingPopover';

type Props = {
  brandId?: string;
  skillIds?: string[];
  brandBookPieces: BrandBookPieceKind[] | undefined;
  // Editable → hovering or clicking opens the grounding menu (generation nodes).
  editable?: boolean;
  onToggleSkill?: (skillId: string) => void;
  onTogglePiece?: (kind: BrandBookPieceKind) => void;
  /** Tri-state: undefined = everything the plan admits, [] = none, a list narrows. */
  brandDirectionPieces?: BrandDirectionPiece[];
  onToggleDirectionPiece?: (piece: BrandDirectionPiece) => void;
  /** Tri-state: undefined = the Backend resolves it from the rigor tier, [] = off. */
  designSystemSections?: DesignSection[] | undefined;
  onToggleDesignSection?: (section: DesignSection) => void;
  /**
   * This chip's own node, so it can say WHERE its design-system sections came from.
   *
   * With both set the chip derives the node type's ambient row and the sections a
   * connected Design Reference supplies. Without them it keeps the pre-contextual
   * reading, which is what the read-only enrich chip wants: the string node is handed
   * its generator's already-resolved list and has nothing of its own to derive.
   */
  nodeId?: string;
  nodeType?: string;
  // Read-only → the chip surfaces grounding inherited by the enrich node.
  inherited?: boolean;
  className?: string;
};

export function GroundingChip({
  brandId,
  skillIds,
  brandBookPieces,
  brandDirectionPieces,
  designSystemSections,
  editable,
  onToggleSkill,
  onTogglePiece,
  onToggleDirectionPiece,
  onToggleDesignSection,
  nodeId,
  nodeType,
  inherited,
  className,
}: Props) {
  const translateUi = useUiTranslations('studio');

  const ids = skillIds ?? [];
  /*
   * Derived through a STRING, not an array.
   *
   * A canvas holds dozens of chips and `state.nodes` gets a new identity on every drag
   * frame, so selecting the array would re-render all of them continuously. Selecting the
   * joined section list means Zustand compares by value and a chip only re-renders when
   * its own wired set actually changes. Read off the node's own neighbourhood, so each
   * chip costs its own degree per store update rather than the whole graph.
   */
  const wiredKey = useStudioStore((state) => {
    if (!nodeId) return '';
    const local = selectNodeNeighborhood(state, nodeId);
    return suppressedDesignSections(nodeId, local.nodes, local.edges).sort().join(',');
  });
  const contextual: DesignGroundingContext | undefined = React.useMemo(() => {
    const autoApplied =
      nodeType === 'hyperframesAgent' || nodeType === 'string'
        ? SECTION_AUTO_APPLY[nodeType]
        : canvasVisualSections(nodeType, brandBookPieces);
    if (!autoApplied) return undefined;
    return {
      autoApplied,
      wired: wiredKey ? (wiredKey.split(',') as DesignSection[]) : [],
    };
  }, [nodeType, wiredKey, brandBookPieces]);
  const effectiveSections = effectiveDesignSections(designSystemSections, contextual);
  const { brandTokens } = useBrandBook(brandId);
  const { all } = useBrandSkills(brandId);
  const selectedSkills = all.filter((skill) => ids.includes(skill.id));
  const label = groundingChipLabel(
    brandBookPieces,
    ids.length,
    brandDirectionPieces?.length ?? null,
    translateUi,
  );
  const enforced = isBrandEnforced(brandBookPieces);
  const pieces = enforcedConcretePieces(brandBookPieces);
  const brandPresentations = (isEntireBookEnforced(brandBookPieces) ? ['full' as const] : pieces)
    .map((piece) => localizedBrandBookPiece(brandTokens, piece, translateUi))
    .filter((piece) => piece !== null);

  const tooltip = (
    <div className="flex max-w-xs flex-col gap-2 text-xs">
      {inherited ? (
        <p className="font-medium">{translateUi('applied_when_enriching_this_prompt_f43ce19d')}</p>
      ) : null}
      <div>
        <p className="font-medium">{translateUi('brand_book_11141eb1')}</p>
        {!enforced ? (
          <p className="opacity-70">{translateUi('off_ca7981b4')}</p>
        ) : (
          <ul className="mt-1 flex flex-col gap-1.5">
            {brandPresentations.map((piece) => (
              <li key={piece.kind} className="flex items-center gap-2">
                <BrandBookPiecePreview presentation={piece} />
                <span className="min-w-0">
                  <span className="block font-medium">{piece.label}</span>
                  <span className="line-clamp-2 block opacity-70">{piece.description}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="font-medium">{translateUi('creative_direction_955fe28d')}</p>
        <p className="opacity-70">
          {brandDirectionPieces === undefined
            ? translateUi('everything_this_brand_has_authored_51e6f919')
            : brandDirectionPieces.length === 0
              ? translateUi('off_ca7981b4')
              : translateUi('value0_selected_975acbfe', {
                  count: Number(brandDirectionPieces.length),
                })}
        </p>
      </div>
      <div>
        <p className="font-medium">{translateUi('design_system_4a866105')}</p>
        <p className="opacity-70">
          {effectiveSections === null
            ? translateUi('everything_this_brand_has_approved_128db47f')
            : effectiveSections.length === 0
              ? translateUi('off_ca7981b4')
              : `${effectiveSections
                  .map((section) => translateUi('groundingDesignSection', { section }))
                  .join(', ')}${
                  designSystemSections === undefined
                    ? translateUi('automatic_for_this_node_91354caf')
                    : ''
                }`}
        </p>
        {contextual && contextual.wired.length > 0 ? (
          <p className="opacity-70">
            {translateUi('wired_6f076d29')}{' '}
            {contextual.wired
              .map((section) => translateUi('groundingDesignSection', { section }))
              .join(', ')}{' '}
            {translateUi('from_a_design_reference_3a0f601f')}
          </p>
        ) : null}
      </div>
      <div>
        <p className="font-medium">{translateUi('creative_skills_49562c60')}</p>
        {selectedSkills.length === 0 ? (
          <p className="opacity-70">{translateUi('none_dc937b59')}</p>
        ) : (
          <ul className="mt-1 flex flex-col gap-1.5">
            {selectedSkills.map((skill) => (
              <li key={skill.id} className="flex items-center gap-2">
                <SkillConfigPreview skill={skill} />
                <span className="min-w-0">
                  <span className="block font-medium">{skill.name}</span>
                  <span className="line-clamp-2 block opacity-70">
                    {describeSkillForGeneration(skill)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  const chipInner = (
    <span
      className={cn(
        'flex h-6 items-center gap-1 rounded-full border border-brand-primary/30 bg-brand-primary/10 px-2 text-[0.65rem] font-medium text-brand-primary',
        className,
      )}
    >
      <Gem className="h-3 w-3" />
      <span>{label}</span>
      {editable ? <ChevronDown className="h-3 w-3 opacity-70" /> : null}
    </span>
  );

  if (!editable) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger render={<span className="cursor-default">{chipInner}</span>} />
          <TooltipContent side="top">{tooltip}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        openOnHover
        render={
          <button
            type="button"
            className="nodrag nopan cursor-pointer"
            title={translateUi('brand_book_value0_3c963218', {
              value0: String(brandBookModeDetail(brandBookPieces, translateUi)),
            })}
          >
            {chipInner}
          </button>
        }
      />
      <DropdownMenuContent
        align="start"
        side="top"
        className="nodrag nopan nowheel z-[1100] w-64 max-h-[min(32rem,var(--available-height))]"
      >
        <GroundingMenuSections
          brandId={brandId}
          skillIds={ids}
          brandBookPieces={brandBookPieces}
          brandDirectionPieces={brandDirectionPieces}
          designSystemSections={designSystemSections}
          {...(contextual ? { contextual } : {})}
          onToggleSkill={(id) => onToggleSkill?.(id)}
          onTogglePiece={(kind) => onTogglePiece?.(kind)}
          {...(onToggleDirectionPiece ? { onToggleDirectionPiece } : {})}
          {...(onToggleDesignSection ? { onToggleDesignSection } : {})}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
