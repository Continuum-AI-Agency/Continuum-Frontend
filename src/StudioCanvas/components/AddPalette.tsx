'use client';

// The ONE way to add anything to the canvas. Tab, /, a double-click on empty canvas, the
// canvas menu's "Add Node" and a wire dropped on empty canvas all open this palette at the
// point they happened, and everything placeable lives in it: registry nodes, the brand's
// Elements and Templates in one searchable list, and the Library, Unsplash and Instagram
// browsers one chip away.
//
// cmdk (not Base UI Combobox) on purpose: its command-score MATCHES subsequences, so
// "vidgen" and "hyp" land on the right row — see Continuum-Frontend/AGENTS.md §4. What cmdk
// does not do is ORDER: it scores a subsequence across a row's whole searchable text, so the
// exact name `Export` used to rank below `Text Block` and Enter added the wrong node (D-07).
// An exact, case-insensitive label match is therefore rendered first, in its own group.
//
// Two keystrokes from Tab: the palette opens with the search box focused and the first node
// row highlighted, so Tab, Enter adds it and Tab, ↓, Enter adds the second. After a wire
// drop the first rows are the nodes that connect to it, so the same two keys wire one in.
//
// The palette never touches the store: lists come in as props and every pick goes out as a
// callback, which keeps it renderable in a test with no canvas around it. The three source
// browsers own their own fetches, and only mount when their chip is chosen.

import {
  type ActionModality,
  type CuratedPipelineTemplate,
  type ElementRecord,
  type MediaAsset,
  parsePipelineMetadata,
  STUDIO_NODE_TASK,
  type UnfurlMediaItem,
  type UnsplashPhoto,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useMemo, useRef, useState } from 'react';
import { elementCategoryLabel } from '@/components/ai-studio/elements/elementPresentation';
import { StudioMediaLibraryPanel } from '@/components/creative-assets/StudioMediaLibraryPanel';
import {
  Aperture,
  ArrowDownToLine,
  AtSign,
  Blocks,
  Braces,
  CalendarPlus,
  Camera,
  ChartGantt,
  Clapperboard,
  FastForward,
  FileImage,
  FilePlay,
  FileText,
  Film,
  FolderOpen,
  Gem,
  Image,
  Layers2 as Layers,
  Layers2,
  ListVideo,
  Megaphone,
  Plug,
  Scissors,
  Send,
  Settings2,
  Share2,
  SquareSplitHorizontal,
  StickyNote,
  Table,
  Type,
  Video,
  Volume2,
  WandSparkles,
  Workflow,
} from '@/components/icons';
import type { IconComponent } from '@/components/shared/icons';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { TechniqueItem } from '@/lib/ai-studio/techniques';
import type { AiStudioWorkflow } from '@/lib/schemas/aiStudio';
import { useStudioMetadata } from '../hooks/useStudioMetadata';
import {
  ACTION_FAMILY_LABELS,
  type AddNodeGroupSection,
  type AddNodeRow,
  addNodeRowKey,
  addNodeSearchValue,
  creativeGroups,
  type StudioCanvasNodeType,
} from './addNodeCatalog';
import { InstagramMediaBrowser } from './InstagramMediaBrowser';
import { PalettePreview } from './ToolPreview';
import { UnsplashBrowser } from './UnsplashBrowser';

// Node glyphs reuse the icon each block already renders for itself (Film on
// HyperframesAgentBlock, Camera on FrameExtractBlock, Share2 on RouterNode, …).
const NODE_TYPE_ICONS: Record<StudioCanvasNodeType, IconComponent> = {
  nanoGen: Image,
  videoGen: Video,
  veoDirector: Video,
  veoFast: Video,
  omniGen: WandSparkles,
  lipSync: Volume2,
  extendVideo: FastForward,
  hyperframesAgent: Film,
  timelineEditor: ListVideo,
  fastCut: Scissors,
  layerEditor: Layers2,
  plannerDraft: CalendarPlus,
  organicPublish: Send,
  paidPublisher: Megaphone,
  apiRender: Braces,
  string: Type,
  note: StickyNote,
  image: FileImage,
  audio: Volume2,
  document: FileText,
  video: FilePlay,
  videoDecode: Clapperboard,
  frameExtract: Camera,
  action: WandSparkles,
  router: Share2,
  export: ArrowDownToLine,
  batch: Table,
  element: Layers,
  designRef: Gem,
  unsplashSearch: Aperture,
  instagramPull: AtSign,
  pipeline: Plug,
  direction: ChartGantt,
  sequence: SquareSplitHorizontal,
};

const FAMILY_ICONS: Record<ActionModality, IconComponent> = {
  image: Image,
  video: Video,
  text: Type,
};

/** An op row wears its family's glyph; every other row wears its node type's. */
const rowIcon = (row: AddNodeRow): IconComponent =>
  row.family ? FAMILY_ICONS[row.family] : NODE_TYPE_ICONS[row.type];

type Entry = { section: AddNodeGroupSection; row: AddNodeRow };

const ALL_ENTRIES = creativeGroups.flatMap((group) => group.entries);

/**
 * The palette's sections. Nodes, Elements and Templates share one searchable list (`all`
 * shows the three together); the three sources are browsers of their own.
 */
export const ADD_PALETTE_SECTIONS = [
  'nodes',
  'elements',
  'templates',
  'library',
  'unsplash',
  'instagram',
] as const;
export type AddPaletteSection = (typeof ADD_PALETTE_SECTIONS)[number];

const BROWSER_SECTIONS = new Set<AddPaletteSection>(['library', 'unsplash', 'instagram']);

/** A template is anything saved that lands on the canvas: a technique or a whole saved
 *  workflow (as a sub-graph), or a pipeline (as ONE pinned pipeline node) — the brand's own
 *  published one, or a curated one adopted on pick. */
export type AddPaletteTemplate =
  | { kind: 'technique'; technique: TechniqueItem }
  | { kind: 'workflow' | 'pipeline'; workflow: AiStudioWorkflow }
  | { kind: 'curated'; template: CuratedPipelineTemplate };

const templateId = (item: AddPaletteTemplate): string =>
  item.kind === 'technique'
    ? item.technique.id
    : item.kind === 'curated'
      ? item.template.id
      : item.workflow.id;

const templateName = (item: AddPaletteTemplate): string =>
  item.kind === 'technique'
    ? item.technique.name
    : item.kind === 'curated'
      ? item.template.name
      : item.workflow.name;

/** The ports a template exposes, when it declares them. */
const templatePorts = (item: AddPaletteTemplate): { inputs: number; outputs: number } | null => {
  if (item.kind === 'technique') {
    return { inputs: item.technique.inputPorts.length, outputs: item.technique.outputPorts.length };
  }
  if (item.kind === 'curated') {
    return { inputs: item.template.inputs.length, outputs: item.template.outputs.length };
  }
  const pipeline = item.kind === 'pipeline' ? parsePipelineMetadata(item.workflow.metadata) : null;
  return pipeline
    ? { inputs: pipeline.inputPorts.length, outputs: pipeline.outputPorts.length }
    : null;
};

/** Set when a dropped wire opened the palette. */
export type AddPaletteWire = {
  /** Alt was held on release: list only the nodes that connect. */
  compatibleOnly: boolean;
  /** Whether a node made from this row can take the wire. */
  accepts: (row: AddNodeRow) => boolean;
};

export type AddPaletteProps = {
  /** Screen point the palette opens at, and where a pick lands. */
  anchor: { x: number; y: number };
  onClose: () => void;
  brandProfileId?: string;
  wire?: AddPaletteWire;
  onAddNode: (row: AddNodeRow) => void;
  elements: { items: ElementRecord[]; isLoading: boolean };
  onPlaceElement: (element: ElementRecord) => void;
  /** Opens the Elements panel, where Elements are created and edited. */
  onManageElements: () => void;
  templates: { items: AddPaletteTemplate[]; isLoading: boolean };
  onApplyTemplate: (item: AddPaletteTemplate, options: { collapsed: boolean }) => void;
  onPlaceAsset: (asset: MediaAsset) => void;
  onPlaceUnsplash: (photo: UnsplashPhoto) => void;
  onPlaceInstagram: (items: UnfurlMediaItem[]) => void;
  /** Which section is chosen on open. Defaults to everything searchable. */
  initialSection?: AddPaletteSection;
  initialFilter?: 'tools';
};

const SECTION_ICONS: Record<AddPaletteSection, IconComponent> = {
  nodes: Blocks,
  elements: Layers,
  templates: Workflow,
  library: FolderOpen,
  unsplash: Camera,
  instagram: AtSign,
};

export function AddPalette({
  anchor,
  onClose,
  brandProfileId,
  wire,
  onAddNode,
  elements,
  onPlaceElement,
  onManageElements,
  templates,
  onApplyTemplate,
  onPlaceAsset,
  onPlaceUnsplash,
  onPlaceInstagram,
  initialSection,
  initialFilter,
}: AddPaletteProps) {
  const translateUi = useUiTranslations('studio');
  const metadata = useStudioMetadata();
  const [query, setQuery] = useState('');
  // null = Nodes, Elements and Templates together. A wire only ever wants a node.
  const [section, setSection] = useState<AddPaletteSection | null>(
    initialSection ?? (wire ? 'nodes' : null),
  );
  const [filter, setFilter] = useState<string>(initialFilter ?? '');
  const [dropCollapsed, setDropCollapsed] = useState(false);

  const sectionLabels: Record<AddPaletteSection, string> = {
    nodes: translateUi('nodes_7ac36206'),
    elements: translateUi('elements_e1ff7a90'),
    templates: translateUi('templates_56b564b7'),
    library: translateUi('library_dc20b3d5'),
    unsplash: 'Unsplash',
    instagram: 'Instagram',
  };

  const shows = (candidate: AddPaletteSection) =>
    (section === null || section === candidate) && (!filter || candidate === 'nodes');
  const browsing = section !== null && BROWSER_SECTIONS.has(section);

  // Wire mode splits the catalog: rows that take the wire lead, in their own group; with
  // Alt the rest are not offered at all.
  const accepted = useMemo(
    () => (wire ? new Set(ALL_ENTRIES.filter((e) => wire.accepts(e.row)).map((e) => e.row)) : null),
    [wire],
  );
  const matchesFilter = useCallback(
    ({ row }: Entry) => {
      if (filter === 'tools') return Boolean(row.actionId);
      return !filter || filter === STUDIO_NODE_TASK[row.type];
    },
    [filter],
  );
  const pinned = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return ALL_ENTRIES.filter(
      (entry) =>
        matchesFilter(entry) &&
        metadata(entry.row.label).toLowerCase() === needle &&
        (!wire?.compatibleOnly || accepted?.has(entry.row)),
    );
  }, [query, metadata, wire, accepted, matchesFilter]);
  const pinnedRows = useMemo(() => new Set(pinned.map((entry) => entry.row)), [pinned]);
  const taskLabels = {
    sources: translateUi('taskSources'),
    generate: translateUi('taskGenerate'),
    edit: translateUi('taskEdit'),
    assemble: translateUi('taskAssemble'),
    automate: translateUi('taskAutomate'),
    deliver: translateUi('taskDeliver'),
  };
  const exactTask = creativeGroups.find(
    ({ task }) => taskLabels[task].toLowerCase() === query.trim().toLowerCase(),
  )?.task;
  const connecting = accepted
    ? ALL_ENTRIES.filter(
        (entry) =>
          accepted.has(entry.row) &&
          !pinnedRows.has(entry.row) &&
          (!exactTask || STUDIO_NODE_TASK[entry.row.type] === exactTask),
      )
    : [];
  const remaining = (entries: readonly Entry[]) =>
    entries.filter(
      (entry) =>
        matchesFilter(entry) &&
        (!exactTask || STUDIO_NODE_TASK[entry.row.type] === exactTask) &&
        !pinnedRows.has(entry.row) &&
        !accepted?.has(entry.row) &&
        !wire?.compatibleOnly,
    );

  const pick = (action: () => void) => {
    action();
    onClose();
  };

  const previewAnchor = useRef<HTMLDivElement>(null);
  const previewRows = new Map<string, AddNodeRow>();
  const renderNodeRow = ({ section: rowSection, row }: Entry) => {
    const searchValue =
      `${taskLabels[STUDIO_NODE_TASK[row.type]]} ${addNodeSearchValue(rowSection, row)} ${metadata(rowSection.label)} ${metadata(row.label)} ${row.desc ? metadata(row.desc) : ''}`.trim();
    previewRows.set(searchValue, row);
    return (
      <CommandItem
        key={addNodeRowKey(row)}
        // A row's value is what cmdk matches AND keys by, so it carries the op id: two ops
        // contracts gave the same label and blurb would otherwise collapse into one row.
        value={searchValue}
        // studio-node-palette-bench reads these off the real bundle's rows.
        data-action-id={row.actionId}
        data-action-family={row.family}
        data-coming-soon={row.comingSoon ? '' : undefined}
        data-node-type={row.type}
        disabled={Boolean(row.comingSoon)}
        onSelect={() => pick(() => onAddNode(row))}
      >
        <RowIcon icon={rowIcon(row)} />
        <RowText
          title={metadata(row.label)}
          detail={row.comingSoon ? metadata(row.comingSoon) : row.desc ? metadata(row.desc) : null}
        />
        {row.tag === 'Continuum' && !row.family && !row.comingSoon ? null : (
          <CommandShortcut className="shrink-0 tracking-normal">
            {row.comingSoon
              ? metadata('Coming soon')
              : row.family
                ? row.tag === 'Continuum'
                  ? metadata(ACTION_FAMILY_LABELS[row.family])
                  : `${metadata(ACTION_FAMILY_LABELS[row.family])} · ${metadata(row.tag)}`
                : metadata(row.tag)}
          </CommandShortcut>
        )}
      </CommandItem>
    );
  };

  const renderTemplateRow = (item: AddPaletteTemplate) => {
    const id = templateId(item);
    const technique = item.kind === 'technique' ? item.technique : null;
    const ports = templatePorts(item);
    return (
      <CommandItem
        key={`${item.kind}:${id}`}
        // The id keeps two same-named templates apart: cmdk keys an item by its value.
        value={`${templateName(item)} ${item.kind} template ${id}`}
        data-template-id={id}
        data-template-kind={item.kind}
        onSelect={() => pick(() => onApplyTemplate(item, { collapsed: dropCollapsed }))}
      >
        <RowIcon
          icon={
            item.kind === 'pipeline' || item.kind === 'curated'
              ? Plug
              : item.kind === 'workflow'
                ? Workflow
                : Blocks
          }
        />
        <RowText
          title={templateName(item)}
          detail={
            technique
              ? metadata(technique.kind.charAt(0).toUpperCase() + technique.kind.slice(1))
              : item.kind === 'curated'
                ? translateUi('curatedPipeline')
                : item.kind === 'pipeline'
                  ? translateUi('pipeline_37e1c775')
                  : translateUi('workflow_2e2d5c56')
          }
        />
        {ports ? <CommandShortcut>{translateUi('techniquePorts', ports)}</CommandShortcut> : null}
      </CommandItem>
    );
  };

  const hasTechniques = templates.items.some((item) => item.kind === 'technique');

  return (
    <Popover
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/* A zero-size marker at the opening point: the palette is anchored to where the
          key, click or wire happened, not to a trigger. */}
      <PopoverAnchor
        className="pointer-events-none fixed size-0"
        style={{ left: anchor.x, top: anchor.y }}
      />
      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={6}
        collisionPadding={12}
        // `nowheel` keeps a scroll inside the palette from zooming the React Flow pane.
        className="nowheel flex max-h-[min(32rem,calc(100vh-2rem))] w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-0 overflow-hidden rounded-xl p-0 shadow-lg"
        data-testid="add-palette"
        aria-label={translateUi('add_node_a70aa008')}
      >
        <ToggleGroup
          size="sm"
          spacing={1}
          value={section ?? ''}
          onValueChange={(next) => {
            setFilter('');
            setSection(ADD_PALETTE_SECTIONS.find((key) => key === next) ?? null);
          }}
          className="grid w-full grid-cols-3 gap-1 rounded-none border-b p-2"
          aria-label={translateUi('add_node_a70aa008')}
        >
          {ADD_PALETTE_SECTIONS.map((candidate) => {
            const Icon = SECTION_ICONS[candidate];
            return (
              <ToggleGroupItem
                key={candidate}
                value={candidate}
                data-section={candidate}
                className="justify-start gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground aria-pressed:bg-primary/10 aria-pressed:text-foreground"
              >
                <Icon className="size-3.5" aria-hidden />
                <span className="truncate">{sectionLabels[candidate]}</span>
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>

        {browsing ? (
          <div className="min-h-0 flex-1 overflow-y-auto" data-testid={`add-palette-${section}`}>
            {section === 'library' ? (
              <StudioMediaLibraryPanel
                brandProfileId={brandProfileId ?? ''}
                onPick={(asset) => pick(() => onPlaceAsset(asset))}
              />
            ) : section === 'unsplash' ? (
              <UnsplashBrowser
                brandProfileId={brandProfileId}
                initialQuery={query}
                onPick={(photo) => pick(() => onPlaceUnsplash(photo))}
              />
            ) : (
              <InstagramMediaBrowser
                brandProfileId={brandProfileId}
                onPlace={(items) => pick(() => onPlaceInstagram(items))}
              />
            )}
          </div>
        ) : (
          <Command ref={previewAnchor} className="min-h-0 flex-1 rounded-none">
            <CommandInput
              autoFocus
              placeholder={
                filter === 'tools'
                  ? translateUi('search_actions_d16d1db0')
                  : filter
                    ? translateUi('search_nodes_0b5b745a')
                    : translateUi('addPaletteSearch')
              }
              data-testid="add-palette-input"
              value={query}
              onValueChange={setQuery}
            />
            {shows('nodes') && !wire && (
              <ToggleGroup
                className="grid w-full grid-cols-3 border-b p-1"
                size="sm"
                spacing={1}
                value={filter}
                onValueChange={(value) => setFilter(value ?? '')}
                aria-label={sectionLabels.nodes}
              >
                <ToggleGroupItem value="generate">{taskLabels.generate}</ToggleGroupItem>
                <ToggleGroupItem value="tools">{translateUi('tools_ea93d6a2')}</ToggleGroupItem>
                <ToggleGroupItem value="assemble">{taskLabels.assemble}</ToggleGroupItem>
              </ToggleGroup>
            )}
            {wire ? (
              <p
                className="border-b px-3 py-1.5 text-xs text-muted-foreground"
                data-testid="add-palette-wire-hint"
              >
                {wire.compatibleOnly
                  ? translateUi('addPaletteWireCompatibleOnly')
                  : translateUi('addPaletteWireHint')}
              </p>
            ) : null}
            <CommandList className="max-h-none min-h-0 flex-1 **:data-[slot=command-item]:rounded-lg **:data-[slot=command-item]:py-2">
              <CommandEmpty>{translateUi('addPaletteNoMatch')}</CommandEmpty>
              {shows('nodes') && pinned.length > 0 ? (
                <CommandGroup heading={metadata('Best match')} data-testid="add-palette-pinned">
                  {pinned.map(renderNodeRow)}
                </CommandGroup>
              ) : null}
              {shows('nodes') && connecting.length > 0 ? (
                <CommandGroup
                  heading={translateUi('addPaletteConnects')}
                  data-testid="add-palette-connects"
                >
                  {connecting.map(renderNodeRow)}
                </CommandGroup>
              ) : null}
              {shows('nodes')
                ? creativeGroups.map(({ task, entries }) => {
                    const rows = remaining(entries);
                    if (rows.length === 0) return null;
                    return (
                      <CommandGroup key={task} heading={taskLabels[task]}>
                        {rows.map(renderNodeRow)}
                      </CommandGroup>
                    );
                  })
                : null}
              {shows('elements') && !wire ? (
                <CommandGroup heading={sectionLabels.elements} data-testid="add-palette-elements">
                  {elements.items.map((element) => (
                    <CommandItem
                      key={element.id}
                      value={`${element.name} ${element.category} element ${element.id}`}
                      data-element-id={element.id}
                      onSelect={() => pick(() => onPlaceElement(element))}
                    >
                      <RowIcon icon={Layers} />
                      <RowText
                        title={element.name}
                        detail={elementCategoryLabel(element.category, translateUi)}
                      />
                    </CommandItem>
                  ))}
                  {elements.isLoading ? (
                    <LoadingRow label={translateUi('loading_ba3bbbe1')} />
                  ) : null}
                  <CommandItem
                    value="manage elements create new element"
                    onSelect={() => pick(onManageElements)}
                  >
                    <RowIcon icon={Settings2} />
                    <RowText title={translateUi('addPaletteManageElements')} />
                  </CommandItem>
                </CommandGroup>
              ) : null}
              {shows('templates') && !wire ? (
                <CommandGroup heading={sectionLabels.templates} data-testid="add-palette-templates">
                  {templates.items.map(renderTemplateRow)}
                  {templates.isLoading ? (
                    <LoadingRow label={translateUi('loading_ba3bbbe1')} />
                  ) : null}
                  {hasTechniques ? (
                    <CommandItem
                      value="drop techniques collapsed"
                      data-checked={dropCollapsed}
                      data-testid="add-palette-drop-collapsed"
                      onSelect={() => setDropCollapsed((value) => !value)}
                    >
                      <RowIcon icon={Blocks} />
                      <RowText title={translateUi('drop_collapsed_7258b51e')} />
                    </CommandItem>
                  ) : null}
                </CommandGroup>
              ) : null}
            </CommandList>
            <PalettePreview rows={previewRows} anchor={previewAnchor} />
          </Command>
        )}

        <div className="flex items-center gap-3 border-t px-3 py-1.5 text-[11px] text-muted-foreground">
          <span>
            <Kbd>↵</Kbd> {translateUi('add_9fd728c6')}
          </span>
          <span>
            <Kbd>↑↓</Kbd> {translateUi('addPaletteMove')}
          </span>
          <span className="ml-auto">
            <Kbd>Esc</Kbd> {translateUi('addPaletteClose')}
          </span>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function RowIcon({ icon: Icon }: { icon: IconComponent }) {
  return <Icon className="text-muted-foreground" aria-hidden />;
}

function RowText({ title, detail }: { title: string; detail?: string | null }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="truncate">{title}</span>
      {detail ? (
        <span className="line-clamp-2 text-xs text-muted-foreground" title={detail}>
          {detail}
        </span>
      ) : null}
    </div>
  );
}

function LoadingRow({ label }: { label: string }) {
  return (
    <div className="px-2 py-1.5 text-xs text-muted-foreground" role="status">
      {label}
    </div>
  );
}
