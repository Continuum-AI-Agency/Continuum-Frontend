import {
  FolderOpen,
  Plus,
  ScanLine,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import {
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from '@/components/ui/context-menu';
import { PipelinePortSubmenu } from '../nodes/pipeline/PipelinePortMenu';
import { type InteractionMode, useStudioStore } from '../stores/useStudioStore';
import { STUDIO_FIT_VIEW_OPTIONS } from '../utils/fitViewOptions';
import { openPublishPanel } from './publish/publishPanelStore';

// The canvas menu's CONTENT only. The ContextMenu root stays in the canvas shell:
// Base UI's trigger has no disabled prop of its own — it reads the root's
// `disabled` off the store — so the modal stand-down cannot move here.
export function CanvasContextMenuContent({
  openAddPalette,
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
  /** Opens the Add palette at the right-click point — the one way to add anything. */
  openAddPalette: () => void;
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
    <ContextMenuContent className="w-[clamp(14rem,18vw,18rem)]">
      <ContextMenuLabel>{translateUi('canvas_actions_82b3ca00')}</ContextMenuLabel>
      <ContextMenuItem inset onSelect={openAddPalette} data-testid="canvas-menu-add">
        <Plus className="mr-2 h-4 w-4" /> {translateUi('add_node_a70aa008')}
        <ContextMenuShortcut>Tab</ContextMenuShortcut>
      </ContextMenuItem>

      <ContextMenuItem inset onSelect={openLoadWorkflow}>
        <FolderOpen className="mr-2 h-4 w-4" /> {translateUi('load_workflow_15bb7725')}
      </ContextMenuItem>

      {/* Never disabled: with nothing selected this saves the whole canvas, which is the
          same act the header's Save button performs. */}
      <ContextMenuItem inset onSelect={openSave}>
        <Upload className="mr-2 h-4 w-4" />
        {hasSelection ? translateUi('save_selection_dd183ea6') : translateUi('save_1509f561')}
      </ContextMenuItem>

      <ContextMenuItem
        inset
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
        <Send className="mr-2 h-4 w-4" />
        {hasSelection ? translateUi('publishSelection') : translateUi('publish_pipeline_a760fceb')}
      </ContextMenuItem>

      {contextNodeId ? <PipelinePortSubmenu nodeId={contextNodeId} /> : null}

      <ContextMenuItem inset disabled={!hasSelection} onSelect={enforceBrandBookOnSelection}>
        <ShieldCheck className="mr-2 h-4 w-4" />{' '}
        {translateUi('enforce_brand_book_on_selection_21b4b2fb')}
      </ContextMenuItem>

      <ContextMenuSub>
        <ContextMenuSubTrigger inset>
          <ScanLine className="mr-2 h-4 w-4" /> {translateUi('view_and_interaction_09718797')}
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="w-64">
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
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => zoomIn({ duration: 250 })}>
            <ZoomIn className="mr-2 h-4 w-4" /> {translateUi('zoom_in_5a982cf9')}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => zoomOut({ duration: 250 })}>
            <ZoomOut className="mr-2 h-4 w-4" /> {translateUi('zoom_out_24649ee0')}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => fitView({ ...STUDIO_FIT_VIEW_OPTIONS, duration: 350 })}>
            {' '}
            {translateUi('fit_view_91a2a9f3')} <ContextMenuShortcut>Shift+F</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuSubContent>
      </ContextMenuSub>

      <ContextMenuSeparator />

      <ContextMenuItem
        className="text-destructive focus:bg-destructive/10 focus:text-destructive"
        onClick={clearCanvas}
      >
        <Trash2 className="mr-2 h-4 w-4" /> {translateUi('clear_canvas_8c3f944e')}
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
