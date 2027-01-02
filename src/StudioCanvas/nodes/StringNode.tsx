import {
  type NodeProps,
  NodeResizer,
  Position,
  type Node as ReactFlowNode,
  useNodeConnections,
} from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStoreWithEqualityFn } from 'zustand/traditional';
import {
  Node as CanvasNode,
  NodeContent,
  NodeHeader,
  NodeTitle,
} from '@/components/ai-elements/node';
import { SlashMenu, useSkillSlashOptions, useSlashTextarea } from '@/components/chat/slash-menu';
import { Copy, Sparkles, Trash2, Unlink, WandSparkles } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { useBrandSkills } from '@/lib/organic/skills';
import { cn } from '@/lib/utils';
import { GroundingChip } from '../components/GroundingChip';
import { ReferenceTextarea } from '../components/ReferenceTextarea';
import { useNodeSelection } from '../contexts/PresenceContext';
import { useDebouncedSave } from '../hooks/useDebouncedSave';
import { useNodeTitler } from '../hooks/useNodeTitler';
import { selectNodeNeighborhood, useNodeHasEdges } from '../stores/studioSelectors';
import { useStudioStore } from '../stores/useStudioStore';
import type { StringNodeData } from '../types';
import { buildEnrichPayload, resolveInheritedGrounding } from '../utils/buildNodePayload';
import { enrichPrompt } from '../utils/nodeAssist';
import { workflowNodeError } from '../utils/workflowUiFailure';
import { PortHandle } from './PortHandle';

export function StringNode({ id, data, selected }: NodeProps<ReactFlowNode<StringNodeData>>) {
  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('studio');

  const updateNodeData = useStudioStore((state) => state.updateNodeData);
  const duplicateNode = useStudioStore((state) => state.duplicateNode);
  const deleteNode = useStudioStore((state) => state.deleteNode);
  const detachNodeConnections = useStudioStore((state) => state.detachNodeConnections);
  const hasEdges = useNodeHasEdges(id);
  const brandId = useStudioStore((state) => state.brandId);
  const { show } = useToast();
  const { isSelectedByOther, selectingUser } = useNodeSelection(id);
  const debouncedSave = useDebouncedSave();
  const { isTitling } = useNodeTitler({ id, value: data.value, isExecuting: !!data.isExecuting });

  const [connectedEdge] = useNodeConnections({ id, handleType: 'source' });
  const hasInputs = useNodeConnections({ id, handleType: 'target' }).length > 0;

  // Grounding the Enrich button will apply, inherited from the downstream
  // generator (fallback: default-ON brand book). Surfaces that "tele-fill" is
  // brand-guarded + skill-aware right next to the button. Two hops of the store graph
  // reach the generator and the design references wired into it; compared by value, so
  // the generator's own progress writes do not re-render this text box.
  const inheritedGrounding = useStoreWithEqualityFn(
    useStudioStore,
    (state) => {
      const local = selectNodeNeighborhood(state, id, 2);
      return resolveInheritedGrounding(id, local.nodes, local.edges);
    },
    (left, right) => JSON.stringify(left) === JSON.stringify(right),
  );

  const context = useMemo(() => {
    if (!connectedEdge) {
      return { edgeColor: 'var(--edge-text)', border: 'border-border/60' };
    }

    if (connectedEdge.targetHandle === 'prompt' || connectedEdge.targetHandle === 'prompt-in') {
      return { edgeColor: 'var(--edge-text)', border: 'border-brand-primary/40' };
    }

    if (connectedEdge.targetHandle === 'negative') {
      return { edgeColor: 'var(--edge-text)', border: 'border-red-500/40' };
    }

    return { edgeColor: 'var(--edge-text)', border: 'border-border/60' };
  }, [connectedEdge]);

  // The textarea owns its text while the user is in it. `data` reaches this node
  // through React Flow's internal store, which the `nodes` prop only refreshes in
  // a passive effect — one tick AFTER the keystroke that produced it. Binding the
  // textarea straight to `data.value` therefore re-rendered it with the previous
  // string while the DOM already held the new one, so React rewrote the DOM value
  // and the browser collapsed the caret to the end on every single keypress.
  // External writes (enrichment stream, realtime merge, canvas load) mirror in
  // only while the box is not being typed into.
  const [draft, setDraft] = useState(data.value);
  const isEditingRef = useRef(false);

  useEffect(() => {
    if (isEditingRef.current) return;
    setDraft(data.value);
  }, [data.value]);

  const commitDraft = useCallback(
    (value: string) => {
      setDraft(value);
      updateNodeData(id, { value });
      debouncedSave();
    },
    [id, updateNodeData, debouncedSave],
  );
  const { all: brandSkills } = useBrandSkills(brandId);
  const slashOptions = useSkillSlashOptions(brandId ? brandSkills : undefined);
  const slash = useSlashTextarea(slashOptions, commitDraft);

  const handleFocus = useCallback(() => {
    isEditingRef.current = true;
  }, []);

  const handleBlur = useCallback(() => {
    isEditingRef.current = false;
    // A remote merge that landed mid-edit left the store holding the peer's text.
    // What the user just typed is the newer intent, so re-assert it on the way out.
    if (draft !== data.value) {
      updateNodeData(id, { value: draft });
      debouncedSave();
    }
  }, [draft, data.value, id, updateNodeData, debouncedSave]);

  // A node-local assist, not a run: it rewrites this box's own text from what is wired into
  // it now. Upstream nodes are read as they stand; nothing executes.
  const handleEnrich = useCallback(
    async (e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }

      if (data.isExecuting || !brandId) return;
      const { nodes, edges } = useStudioStore.getState();
      const node = nodes.find((candidate) => candidate.id === id);
      if (!node) return;

      // Clear the previous attempt's message so a retry does not look like it
      // failed again with a stale error.
      updateNodeData(id, { error: undefined, isExecuting: true, isComplete: false });
      const fail = (message: string, billingRefused = false) => {
        updateNodeData(id, { isExecuting: false, error: message });
        if (billingRefused) return;
        show({
          title: translateUi('enrich_prompt_failed_7c9fc9b4'),
          description: message,
          variant: 'error',
        });
      };

      try {
        const payload = await buildEnrichPayload(node, new Map(), nodes, edges, brandId, {
          ignoreLiteralMode: true,
        });
        if (!payload) return fail(translateUi('enrich_prompt_failed_7c9fc9b4'));
        const result = await enrichPrompt(
          payload,
          (text) => updateNodeData(id, { value: text }),
          translateUi,
        );
        if (!result.ok) return fail(result.error, result.billingRefused);
        updateNodeData(id, { isExecuting: false, isComplete: true });
        debouncedSave();
      } catch (err) {
        fail(uiErrorText(err));
      }
    },
    [id, data.isExecuting, brandId, updateNodeData, debouncedSave, show, uiErrorText, translateUi],
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <div
            data-tour-id={data.isTourSeed ? 'studio-node-prompt' : undefined}
            className={cn(
              'relative min-w-[280px] min-h-[180px] w-full h-full max-w-[400px] rounded-lg transition-shadow',
              isSelectedByOther && 'selected-by-other',
            )}
            style={{ '--other-user-color': selectingUser?.color } as React.CSSProperties}
          >
            <NodeResizer
              minWidth={280}
              minHeight={180}
              maxWidth={600}
              isVisible={selected}
              lineClassName="border-brand-primary/60"
              handleClassName="h-3 w-3 bg-brand-primary border-2 border-background rounded-full"
            />

            {slash.menuProps ? (
              <SlashMenu {...slash.menuProps} className="nodrag nopan nowheel" />
            ) : null}

            <CanvasNode
              handles={{ target: false, source: false }}
              selected={selected}
              className={cn(
                'border bg-background rounded-lg overflow-hidden transition-all duration-300 h-full w-full flex flex-col min-h-[inherit] shadow-sm hover:shadow-md',
                context.border,
                hasInputs && 'ring-1 ring-brand-primary/30',
              )}
            >
              <NodeHeader className="flex items-center gap-1.5 border-b border-border/60 bg-muted/30 px-2.5! py-1.5!">
                <Sparkles
                  className={cn(
                    'h-3 w-3 shrink-0 text-brand-primary/70',
                    isTitling && 'animate-pulse',
                  )}
                />
                <NodeTitle className="min-w-0 flex-1 truncate text-2xs font-medium text-muted-foreground">
                  {data.label ||
                    (isTitling
                      ? translateUi('naming_6570061e')
                      : translateUi('untitled_prompt_5e9072a8'))}
                </NodeTitle>
              </NodeHeader>

              <NodeContent className="relative flex-1 flex flex-col min-h-0 overflow-hidden p-0 bg-muted/20">
                <ReferenceTextarea
                  nodeId={id}
                  ref={slash.ref}
                  data-testid="studio-string-node-textarea"
                  value={draft}
                  onValueChange={commitDraft}
                  onSelect={slash.onSelect}
                  onFocus={handleFocus}
                  onBlur={() => {
                    slash.close();
                    handleBlur();
                  }}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    slash.onKeyDown(event);
                  }}
                  className="nodrag text-xs text-foreground placeholder:text-muted-foreground/70 flex-1 w-full resize-none border-0 focus-visible:ring-0 focus-visible:ring-offset-0 rounded-none bg-transparent p-3 pr-8 overflow-y-auto whitespace-pre-wrap break-words block h-full min-h-[100px]"
                  placeholder={
                    translateUi('enter_prompt_or_instructions_type_f_06731f71') +
                    ' · ' +
                    translateUi('wireMentionHint')
                  }
                />

                {data.error ? (
                  <p
                    data-testid="studio-string-node-error"
                    className="border-t border-destructive/30 bg-destructive/10 px-2 py-1 text-2xs text-destructive shrink-0"
                  >
                    {workflowNodeError(data, translateUi)}
                  </p>
                ) : null}

                <div className="p-2 border-t border-border/60 bg-background/70 flex items-center justify-between gap-2 relative z-20 shrink-0">
                  <GroundingChip
                    inherited
                    brandId={brandId}
                    skillIds={inheritedGrounding.skillIds}
                    brandBookPieces={inheritedGrounding.brandBookPieces}
                    designSystemSections={inheritedGrounding.designSystemSections}
                  />
                  <Button
                    size="sm"
                    variant="default"
                    className="h-6 px-3 text-2xs shadow-sm nodrag cursor-pointer"
                    onClick={handleEnrich}
                    disabled={data.isExecuting}
                  >
                    {data.isExecuting ? (
                      <div className="flex items-center gap-1.5">
                        <div className="animate-spin h-3 w-3 border-2 border-white/30 border-t-white rounded-full" />
                        <span>{translateUi('enriching_c27aafef')}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <WandSparkles className="w-3.5 h-3.5 fill-white" />
                        <span className="font-semibold tracking-wide">
                          {translateUi('enrich_prompt_6cde81df')}
                        </span>
                      </div>
                    )}
                  </Button>
                </div>
              </NodeContent>
            </CanvasNode>

            <div className="absolute -left-2 top-8 flex flex-col gap-3 z-10">
              <div className="relative group/handle">
                <PortHandle
                  type="target"
                  position={Position.Left}
                  id="image"
                  style={{ ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-image)' }}
                  className="!w-3 !h-3 !border-2 shadow-sm transition-transform hover:scale-125"
                />
              </div>
              <div className="relative group/handle">
                <PortHandle
                  type="target"
                  position={Position.Left}
                  id="audio"
                  style={{
                    ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-audio, #10b981)',
                  }}
                  className="!w-3 !h-3 !border-2 shadow-sm transition-transform hover:scale-125"
                />
              </div>
              <div className="relative group/handle">
                <PortHandle
                  type="target"
                  position={Position.Left}
                  id="video"
                  style={{ ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-video)' }}
                  className="!w-3 !h-3 !border-2 shadow-sm transition-transform hover:scale-125"
                />
              </div>
              <div className="relative group/handle">
                <PortHandle
                  type="target"
                  position={Position.Left}
                  id="document"
                  style={{
                    ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-document, #f59e0b)',
                  }}
                  className="!w-3 !h-3 !border-2 shadow-sm transition-transform hover:scale-125"
                />
              </div>
            </div>

            <div
              className="absolute -right-2 top-1/2 -translate-y-1/2 flex flex-col items-center group/handle pointer-events-none"
              style={{ ['--edge-color' as keyof React.CSSProperties]: context.edgeColor }}
            >
              <PortHandle
                type="source"
                position={Position.Right}
                id="text"
                className={cn(
                  '!w-4 !h-4 !border-2 shadow-sm transition-all duration-300 hover:scale-125 pointer-events-auto',
                )}
              />
            </div>
          </div>
        }
      />
      <ContextMenuContent className="w-52">
        <ContextMenuLabel>{translateUi('text_block_43c57c1f')}</ContextMenuLabel>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => void handleEnrich()}>
          <WandSparkles className="mr-2 h-4 w-4" /> {translateUi('enrich_prompt_6cde81df')}{' '}
          <ContextMenuShortcut>R</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onClick={() => duplicateNode(id)}>
          <Copy className="mr-2 h-4 w-4" /> {translateUi('duplicate_02cdaabf')}{' '}
          <ContextMenuShortcut>⌘D</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem disabled={!hasEdges} onClick={() => detachNodeConnections(id)}>
          <Unlink className="mr-2 h-4 w-4" /> {translateUi('detach_connections_ea1e2b08')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          className="text-destructive focus:text-destructive"
          onClick={() => deleteNode(id)}
        >
          <Trash2 className="mr-2 h-4 w-4" /> {translateUi('delete_e2d0a549')}{' '}
          <ContextMenuShortcut>⌫</ContextMenuShortcut>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
