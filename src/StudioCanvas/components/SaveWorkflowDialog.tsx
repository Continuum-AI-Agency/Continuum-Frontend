import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations as useUiTranslations } from 'next-intl';
import React from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ArrowUpFromLine, X } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { coerceToastOptions, throwToastError, useToast } from '@/components/ui/ToastProvider';
import { Textarea } from '@/components/ui/textarea';
import { useUiErrorMessage } from '@/i18n/errors';
import { useValidationErrorMap } from '@/i18n/validation';
import { formatMiB } from '@/lib/ai-studio/referenceDrop';
import { createAiStudioWorkflowAction } from '@/lib/ai-studio/workflowActions';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { serializeWorkflowSnapshot } from '../utils/workflowSerialization';

const WORKFLOW_PAYLOAD_MAX_BYTES = 200 * 1024 * 1024;

const saveWorkflowSchema = (translateUi: ReturnType<typeof useUiTranslations<'studio'>>) =>
  z.object({
    name: z.string().min(1, translateUi('validationWorkflowNameRequired')),
    description: z.string().optional(),
  });

type SaveWorkflowFormValues = z.infer<ReturnType<typeof saveWorkflowSchema>>;

/**
 * Saves a workflow: a canvas (or the selection) you load again, wire up and change. Publishing
 * a pipeline, a contract an unattended caller may run, is its own view (publish/).
 */
type SaveWorkflowDialogProps = {
  brandProfileId?: string;
  roomId?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  showTrigger?: boolean;
  /**
   * Save these nodes instead of the whole canvas.
   *
   * The canvas menu passes the current selection so right-click → Save means "save what I
   * picked"; the header passes nothing and saves everything. One dialog either way — two
   * doors onto the same act is how "Save as starter" became a fourth save flavour nobody
   * could tell apart from the other three.
   */
  selection?: StudioNode[];
};

export function SaveWorkflowDialog({
  brandProfileId,
  roomId,
  open,
  onOpenChange,
  showTrigger = true,
  selection,
}: SaveWorkflowDialogProps) {
  const validationErrorMap = useValidationErrorMap();

  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('studio');

  const { nodes, edges, defaultEdgeType } = useStudioStore();
  const { show } = useToast();
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  const isOpen = open ?? internalOpen;
  const setOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (open === undefined) setInternalOpen(nextOpen);
      onOpenChange?.(nextOpen);
    },
    [onOpenChange, open],
  );

  const scopedNodes = selection?.length ? selection : nodes;
  const isSelectionScoped = Boolean(selection?.length);

  // Only the edges wholly inside the selection are PERSISTED, so a captured subgraph
  // re-applies without dangling connections to nodes that were left behind.
  const scopedEdges = React.useMemo(() => {
    if (!isSelectionScoped) return edges;
    const ids = new Set(scopedNodes.map((node) => node.id));
    return edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target));
  }, [isSelectionScoped, scopedNodes, edges]);

  const form = useForm<SaveWorkflowFormValues>({
    resolver: zodResolver(saveWorkflowSchema(translateUi), { error: validationErrorMap }),
    defaultValues: {
      name: '',
      description: '',
    },
    mode: 'onSubmit',
  });

  const closePanel = React.useCallback(() => {
    setOpen(false);
    form.reset();
    setError(null);
  }, [form, setOpen]);

  const onSubmit = form.handleSubmit(async (values) => {
    if (!brandProfileId) {
      setError(translateUi('select_a_brand_profile_to_save_work_0b42fdd4'));
      return;
    }
    const description = values.description?.trim() ?? '';

    setIsSaving(true);
    setError(null);
    try {
      const snapshot = serializeWorkflowSnapshot(scopedNodes, scopedEdges, defaultEdgeType);
      const payloadBytes = new TextEncoder().encode(JSON.stringify(snapshot)).length;
      if (payloadBytes > WORKFLOW_PAYLOAD_MAX_BYTES) {
        throwToastError({
          title: translateUi('workflow_too_large_to_save_143e70d8'),
          description: translateUi('value0_max_value1_remove_large_medi_bd0ca6a0', {
            value0: String(formatMiB(payloadBytes)),
            value1: String(formatMiB(WORKFLOW_PAYLOAD_MAX_BYTES)),
          }),
          variant: 'error',
        });
      }
      await createAiStudioWorkflowAction({
        brandProfileId,
        name: values.name.trim(),
        description: description || undefined,
        nodes: snapshot.nodes,
        edges: snapshot.edges,
        metadata: {
          created_via: 'canvas_ui',
          ...(roomId ? { source_room_id: roomId } : {}),
        },
      });
      show({
        title: translateUi('workflow_saved_077e94fd'),
        description: values.name,
        variant: 'success',
      });
      closePanel();
    } catch (err) {
      const message = uiErrorText(err);
      const toastOptions = coerceToastOptions(err, {
        title: translateUi('save_failed_53ad6f99'),
        description: message,
        variant: 'error',
      });
      setError(toastOptions.description ?? toastOptions.title);
      show(toastOptions);
    } finally {
      setIsSaving(false);
    }
  });

  const panel = (
    <form onSubmit={onSubmit} className="grid gap-3 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">
            {isSelectionScoped
              ? translateUi('save_selection_dd183ea6')
              : translateUi('save_workflow_e77921c8')}
          </p>
          <p className="text-xs text-muted-foreground">
            {translateUi('store_value0_as_a_reusable_template_fe6bbc78', {
              value0: String(
                isSelectionScoped
                  ? translateUi('the_selected_nodes_e7eacff5')
                  : translateUi('this_canvas_83f0df16'),
              ),
            })}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={closePanel}
          aria-label={translateUi('close_workflow_saver_d0726d9e')}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="workflow-name">{translateUi('name_dcd1d522')}</Label>
        <Input
          id="workflow-name"
          placeholder={translateUi('launch_creative_flow_65b989d4')}
          {...form.register('name')}
        />
        {form.formState.errors.name?.message && (
          <p className="text-xs text-danger">{form.formState.errors.name.message}</p>
        )}
      </div>

      <div className="grid gap-2">
        <Label htmlFor="workflow-description">{translateUi('description_526e0087')}</Label>
        <Textarea
          id="workflow-description"
          placeholder={translateUi('optional_notes_for_your_team_8f687a50')}
          rows={3}
          {...form.register('description')}
        />
      </div>

      <p className="text-xs text-muted-foreground">
        {translateUi('ready_to_save_255249e7')} {scopedNodes.length} {translateUi('node_545ea538')}
        {scopedNodes.length === 1 ? '' : 's'} {translateUi('and_6201111b')} {scopedEdges.length}{' '}
        {translateUi('connection_b38d9d16')}
        {scopedEdges.length === 1 ? '' : 's'}
        {isSelectionScoped ? translateUi('from_your_selection_3beaf146') : '.'}
      </p>
      {error && <p className="text-xs text-danger">{error}</p>}
      {!brandProfileId && (
        <p className="text-xs text-muted-foreground">
          {translateUi('select_a_brand_before_saving_a_work_b22b9186')}
        </p>
      )}

      <div className="flex justify-end">
        <Button
          type="submit"
          size="sm"
          disabled={!brandProfileId || isSaving}
          title={
            brandProfileId ? undefined : translateUi('select_a_brand_before_saving_a_work_b22b9186')
          }
        >
          {isSaving
            ? translateUi('saving_dc85af8f')
            : isSelectionScoped
              ? translateUi('save_selection_dd183ea6')
              : translateUi('save_workflow_e77921c8')}
        </Button>
      </div>
    </form>
  );

  // A Base UI Popover positions against its TRIGGER. Opened from the canvas context menu
  // there is no trigger to anchor to, and the panel never became visible — the menu item
  // fired, the state flipped, and nothing was on screen. (It is still in the DOM, which is
  // why a jsdom query finds it and a person does not; assert what is SHOWN, not what
  // mounted.) LoadWorkflowDialog carries the same branch for the same reason, which is why
  // Load Workflow opens from that menu and Save did not.
  if (!showTrigger) {
    if (!isOpen) return null;
    return (
      <div
        className="fixed right-4 top-20 z-[120] w-[clamp(320px,80vw,460px)] rounded-md border bg-popover text-popover-foreground shadow-lg"
        data-testid="save-workflow-panel"
      >
        {panel}
      </div>
    );
  }

  return (
    <Popover open={isOpen} onOpenChange={(nextOpen) => (nextOpen ? setOpen(true) : closePanel())}>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm">
            <ArrowUpFromLine className="mr-2 h-4 w-4" /> {translateUi('save_1509f561')}
          </Button>
        }
      />
      <PopoverContent align="end" className="w-[clamp(320px,80vw,460px)] p-0">
        {panel}
      </PopoverContent>
    </Popover>
  );
}
