import { useTranslations as useUiTranslations } from 'next-intl';
import {
  ArrowUpFromLine,
  FolderOpen,
  ImagePlus,
  Maximize2,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Video,
  Wrench,
  ZoomIn,
  ZoomOut,
} from '@/components/icons';
import {
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
} from '@/components/ui/context-menu';
import { PipelinePortSubmenu } from '../nodes/pipeline/PipelinePortMenu';
import { VideoEditMenuItem } from '../nodes/timeline/VideoEditMenuItem';
import { type InteractionMode, useStudioStore } from '../stores/useStudioStore';
import { STUDIO_FIT_VIEW_OPTIONS } from '../utils/fitViewOptions';
import { openPublishPanel } from './publish/publishPanelStore';
import { GeneratorPreview } from './ToolPreview';

// The canvas menu's CONTENT only. The ContextMenu root stays in the canvas shell:
// Base UI's trigger has no disabled prop of its own — it reads the root's
// `disabled` off the store — so the modal stand-down cannot move here.
export function CanvasContextMenuContent({
  openAddPalette,
  addGenerator,
  openLoadWorkflow,
  openSave,
  enforceBrandBookOnSelection,
  clearCanvas,
  hasSelection,
  contextNodeId,
  interactionMode,
  setInteractionMode,
  zoomIn,
  zoomOut,
  fitView,
}: {
  addGenerator: (type: 'nanoGen' | 'videoGen') => void;
  openAddPalette: (filter?: 'tools') => void;
  openLoadWorkflow: () => void;
  /** Opens the one save panel. Selection-scoped when something is selected. */
  openSave: () => void;
  enforceBrandBookOnSelection: () => void;
  clearCanvas: () => void;
  hasSelection: boolean;
  /** The node right-clicked, when the click landed on one: its pipeline ports are offered. */
  contextNodeId?: string | null;
  interactionMode: InteractionMode;
  setInteractionMode: (mode: InteractionMode) => void;
  zoomIn: (options?: { duration?: number }) => void;
  zoomOut: (options?: { duration?: number }) => void;
  fitView: (options?: Record<string, unknown>) => void;
}) {
  const translateUi = useUiTranslations('studio');

  return (
    <ContextMenuContent className="max-h-[min(90dvh,var(--available-height))] w-[min(19rem,92vw)] overflow-y-auto">
      <ContextMenuLabel>{translateUi('canvas_actions_82b3ca00')}</ContextMenuLabel>
      <ContextMenuItem onSelect={() => openAddPalette()} data-testid="canvas-menu-add">
        <Plus aria-hidden /> {translateUi('add_node_a70aa008')}
        <ContextMenuShortcut>Tab</ContextMenuShortcut>
      </ContextMenuItem>

      <GeneratorPreview type="nanoGen">
        <ContextMenuItem onSelect={() => addGenerator('nanoGen')}>
          <ImagePlus aria-hidden />
          {translateUi('image_generator_bd309b57')}
        </ContextMenuItem>
      </GeneratorPreview>
      <GeneratorPreview type="videoGen">
        <ContextMenuItem onSelect={() => addGenerator('videoGen')}>
          <Video aria-hidden />
          {translateUi('video_generator_a67b2a8e')}
        </ContextMenuItem>
      </GeneratorPreview>
      <VideoEditMenuItem nodeId={contextNodeId ?? undefined} />
      <ContextMenuItem onSelect={() => openAddPalette('tools')}>
        <Wrench aria-hidden />
        {translateUi('tools_ea93d6a2')}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={openLoadWorkflow}>
        <FolderOpen aria-hidden /> {translateUi('load_workflow_15bb7725')}
      </ContextMenuItem>

      {/* Never disabled: with nothing selected this saves the whole canvas, which is the
          same act the header's Save button performs. */}
      <ContextMenuItem onSelect={openSave}>
        <ArrowUpFromLine aria-hidden />
        {hasSelection ? translateUi('save_selection_dd183ea6') : translateUi('save_1509f561')}
      </ContextMenuItem>

      <ContextMenuItem
        data-testid="canvas-menu-publish"
        onSelect={() =>
          openPublishPanel(
            useStudioStore
              .getState()
              .nodes.filter((node) => node.selected)
              .map((node) => node.id),
          )
        }
      >
        <Send aria-hidden />
        {hasSelection ? translateUi('publishSelection') : translateUi('publish_pipeline_a760fceb')}
      </ContextMenuItem>

      {contextNodeId ? <PipelinePortSubmenu nodeId={contextNodeId} /> : null}

      <ContextMenuItem disabled={!hasSelection} onSelect={enforceBrandBookOnSelection}>
        <ShieldCheck aria-hidden /> {translateUi('enforce_brand_book_on_selection_21b4b2fb')}
      </ContextMenuItem>

      <ContextMenuSeparator />
      <ContextMenuLabel>{translateUi('view_and_interaction_09718797')}</ContextMenuLabel>
      <ContextMenuGroup className="grid grid-cols-2">
        <ContextMenuCheckboxItem
          checked={interactionMode === 'pan'}
          onClick={() => setInteractionMode('pan')}
        >
          {' '}
          {translateUi('pan_mode_34a65903')} <ContextMenuShortcut>H</ContextMenuShortcut>
        </ContextMenuCheckboxItem>
        <ContextMenuCheckboxItem
          checked={interactionMode === 'select'}
          onClick={() => setInteractionMode('select')}
        >
          {' '}
          {translateUi('select_mode_0c9b843c')} <ContextMenuShortcut>V</ContextMenuShortcut>
        </ContextMenuCheckboxItem>
      </ContextMenuGroup>
      <ContextMenuGroup className="grid grid-cols-3">
        <ContextMenuItem
          className="justify-center"
          aria-label={translateUi('zoom_out_24649ee0')}
          title={translateUi('zoom_out_24649ee0')}
          onClick={() => zoomOut({ duration: 250 })}
        >
          <ZoomOut aria-hidden />
        </ContextMenuItem>
        <ContextMenuItem
          className="justify-center"
          aria-label={translateUi('fit_view_91a2a9f3')}
          title={translateUi('fit_view_91a2a9f3')}
          onClick={() => fitView({ ...STUDIO_FIT_VIEW_OPTIONS, duration: 300 })}
        >
          <Maximize2 aria-hidden />
          <ContextMenuShortcut>Shift+F</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          className="justify-center"
          aria-label={translateUi('zoom_in_5a982cf9')}
          title={translateUi('zoom_in_5a982cf9')}
          onClick={() => zoomIn({ duration: 250 })}
        >
          <ZoomIn aria-hidden />
        </ContextMenuItem>
      </ContextMenuGroup>

      <ContextMenuSeparator />

      <ContextMenuItem
        className="text-destructive focus:bg-destructive/10 focus:text-destructive"
        onClick={clearCanvas}
      >
        <Trash2 aria-hidden /> {translateUi('clear_canvas_8c3f944e')}
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
