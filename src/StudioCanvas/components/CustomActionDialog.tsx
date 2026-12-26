'use client';

import {
  ACTION_DEFS,
  buildCustomActionTechnique,
  CUSTOM_ACTION_DRAFT_ROUTE,
  CUSTOM_ACTION_IDS,
  CUSTOM_ACTION_STEP_LIMIT,
  type CustomActionDraftResponse,
  type CustomActionRecipe,
  type CustomActionStep,
  customActionDraftRequestSchema,
  customActionDraftResponseSchema,
  customActionRecipeSchema,
} from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ArrowRight, Plus, Sparkles, X } from '@/components/icons';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { useUiErrorSentence } from '@/i18n/errors';
import { brandTechniquesQueryKey, useTechniques } from '@/lib/ai-studio/techniques';
import { createAiStudioWorkflowAction } from '@/lib/ai-studio/workflowActions';
import { request } from '@/lib/api/http';
import { useApplyWorkflow } from '../hooks/useApplyWorkflow';
import { useStudioMetadata } from '../hooks/useStudioMetadata';
import { ScalarActionFields } from '../nodes/action/ActionConfigFields';
import { useStudioStore } from '../stores/useStudioStore';
import { configFieldsFor, parseActionConfig } from '../utils/actions/actionConfig';
import { TECHNIQUE_SAVE_TIMEOUT_MS, withTechniqueSaveDeadline } from './techniqueDeadline';

type DraftStep = {
  id: string;
  actionId: CustomActionStep['actionId'];
  config: Record<string, unknown>;
};

function editableStep(step: CustomActionStep): DraftStep {
  return {
    id: crypto.randomUUID(),
    actionId: step.actionId,
    config: parseActionConfig(step.actionId, step.config),
  };
}

function compatibleSteps(steps: DraftStep[]) {
  const last = steps.at(-1);
  return CUSTOM_ACTION_IDS.filter(
    (id) => !last || ACTION_DEFS[last.actionId].output === ACTION_DEFS[id].inputs[0]?.modality,
  );
}

export function CustomActionDialog({
  open,
  onOpenChange,
  brandProfileId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  brandProfileId?: string;
}) {
  const t = useTranslations('studio');
  const metadata = useStudioMetadata();
  const errorText = useUiErrorSentence();
  const currentBrand = useStudioStore((state) => state.brandId);
  const brand = brandProfileId ?? currentBrand;
  const { items } = useTechniques(brand);
  const apply = useApplyWorkflow();
  const queryClient = useQueryClient();
  const saved = useMemo(
    () =>
      items.flatMap((item) => {
        if (item.tier !== 'brand') return [];
        const parsed = customActionRecipeSchema.safeParse(item.workflow.metadata?.customAction);
        return parsed.success ? [{ id: item.id, recipe: parsed.data }] : [];
      }),
    [items],
  );
  const [name, setName] = useState('');
  const [steps, setSteps] = useState<DraftStep[]>([]);
  const [instruction, setInstruction] = useState('');
  const [expanded, setExpanded] = useState('');
  const [copy, setCopy] = useState(false);
  const [busy, setBusy] = useState<'draft' | 'save' | null>(null);
  const [error, setError] = useState('');
  const parsed = customActionRecipeSchema.safeParse({
    name,
    steps: steps.map(({ actionId, config }) => ({ actionId, config })),
  });
  const first = steps[0];
  const last = steps.at(-1);
  const choices = compatibleSteps(steps);
  const typeLabel = (type: string) => metadata(type === 'image' ? 'Image' : 'Video');

  function openRecipe(recipe: CustomActionRecipe) {
    const editable = recipe.steps.map(editableStep);
    setName(recipe.name);
    setSteps(editable);
    setExpanded(editable[0]?.id ?? '');
    setInstruction('');
    setError('');
  }

  async function draft() {
    if (!brand || busy) return;
    setBusy('draft');
    setError('');
    try {
      const response = await request<CustomActionDraftResponse>({
        path: CUSTOM_ACTION_DRAFT_ROUTE,
        method: 'POST',
        cache: 'no-store',
        schema: customActionDraftResponseSchema,
        body: customActionDraftRequestSchema.parse({
          brandProfileId: brand,
          instruction,
          current: parsed.data,
        }),
      });
      if (response.status === 'unsupported') {
        setError(t('custom_action_failed'));
        return;
      }
      openRecipe(response.recipe);
    } catch {
      setError(t('custom_action_failed'));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!brand || !parsed.success || busy) return;
    const room = useStudioStore.getState().activeRoomId;
    setBusy('save');
    setError('');
    let persisted = false;
    try {
      const workflow = await withTechniqueSaveDeadline(
        createAiStudioWorkflowAction({
          brandProfileId: brand,
          ...buildCustomActionTechnique(parsed.data),
        }),
        TECHNIQUE_SAVE_TIMEOUT_MS,
        t('the_save_never_came_back_it_may_still_have_go_cd29edc'),
      );
      persisted = true;
      void queryClient.invalidateQueries({ queryKey: brandTechniquesQueryKey(brand) });
      const now = useStudioStore.getState();
      if (now.brandId !== brand || now.activeRoomId !== room) {
        setError(t('custom_action_partial'));
        return;
      }
      await apply(workflow, { collapsed: steps.length > 1 });
      onOpenChange(false);
    } catch (cause) {
      setError(persisted ? t('custom_action_partial') : errorText(cause, t('custom_action_error')));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy !== 'save') onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[88dvh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('custom_action_title')}</DialogTitle>
          <DialogDescription>{t('custom_action_description')}</DialogDescription>
        </DialogHeader>
        <fieldset
          disabled={Boolean(busy)}
          className="flex min-h-0 flex-col gap-4 overflow-y-auto px-1 py-1"
        >
          {saved.length > 0 && (
            <Select<string>
              value={null}
              onValueChange={(id) => {
                const item = saved.find((s) => s.id === id);
                if (item) {
                  openRecipe(item.recipe);
                  setCopy(true);
                }
              }}
            >
              <SelectTrigger aria-label={t('custom_action_saved')} className="w-full">
                {t('custom_action_saved')}
              </SelectTrigger>
              <SelectContent>
                {saved.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.recipe.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <div className="grid gap-2">
            <Label htmlFor="action-instruction">{t('custom_action_prompt')}</Label>
            <Textarea
              id="action-instruction"
              rows={2}
              maxLength={1600}
              value={instruction}
              placeholder={t('custom_action_example')}
              onChange={(event) => {
                setInstruction(event.target.value);
                setError('');
              }}
            />
            <Button
              className="justify-self-end"
              variant="outline"
              size="sm"
              disabled={
                !brand ||
                !instruction.trim() ||
                (steps.length > 0 && !parsed.success) ||
                Boolean(busy)
              }
              onClick={draft}
            >
              {busy === 'draft' ? <Spinner /> : <Sparkles />}
              {steps.length ? t('custom_action_revise') : t('custom_action_draft')}
            </Button>
          </div>
          {first && last && (
            <>
              <div className="grid gap-2">
                <Label htmlFor="action-name">{t('custom_action_name')}</Label>
                <Input
                  id="action-name"
                  maxLength={80}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {t('custom_action_input')} · {typeLabel(ACTION_DEFS[first.actionId].family)}{' '}
                  <ArrowRight aria-hidden className="size-3.5" /> {t('custom_action_output')} ·{' '}
                  {typeLabel(ACTION_DEFS[last.actionId].output)}
                </div>
              </div>
              <Accordion type="single" collapsible value={expanded} onValueChange={setExpanded}>
                {steps.map((step, index) => {
                  const def = ACTION_DEFS[step.actionId];
                  const fields = configFieldsFor(step.actionId);
                  const settings = fields
                    .filter(
                      (field) =>
                        step.config[field.key] !== field.defaultValue &&
                        step.config[field.key] != null,
                    )
                    .map((field) => {
                      const value = step.config[field.key];
                      const shown =
                        typeof value === 'boolean'
                          ? value
                            ? '✓'
                            : '×'
                          : field.kind === 'enum'
                            ? metadata(String(value))
                            : String(value);
                      return metadata(field.label) + ' ' + shown;
                    })
                    .join(' · ');
                  const next = steps[index + 1];
                  const previous = steps[index - 1];
                  const breaksLink =
                    previous &&
                    next &&
                    ACTION_DEFS[previous.actionId].output !==
                      ACTION_DEFS[next.actionId].inputs[0]?.modality;
                  return (
                    <AccordionItem key={step.id} value={step.id}>
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                        <AccordionTrigger>
                          <span className="min-w-0">
                            {index + 1}. {metadata(def.label)}
                            {settings && (
                              <span
                                className="block truncate text-xs font-normal text-muted-foreground"
                                title={settings}
                              >
                                {settings}
                              </span>
                            )}
                          </span>
                        </AccordionTrigger>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t('custom_action_remove')}
                          disabled={Boolean(breaksLink)}
                          onClick={() => {
                            setSteps(steps.filter((s) => s.id !== step.id));
                            if (step.id === expanded) setExpanded(next?.id ?? previous?.id ?? '');
                            setError('');
                          }}
                        >
                          <X />
                        </Button>
                      </div>
                      {step.actionId === 'video.speed' && (
                        <p className="mb-2 text-xs text-muted-foreground">
                          {t('speeds_the_clip_up_or_slows_it_down_66eff852')}
                        </p>
                      )}
                      <AccordionContent>
                        {fields.length === 0 ? (
                          <p className="text-muted-foreground">{t('custom_action_empty')}</p>
                        ) : (
                          <ScalarActionFields
                            nodeId={step.id}
                            actionId={step.actionId}
                            current={step.config}
                            write={(key, value) => {
                              setSteps((current) =>
                                current.map((s) =>
                                  s.id === step.id
                                    ? { ...s, config: { ...s.config, [key]: value } }
                                    : s,
                                ),
                              );
                              setError('');
                            }}
                          />
                        )}
                      </AccordionContent>
                    </AccordionItem>
                  );
                })}
              </Accordion>
            </>
          )}
          {steps.length < CUSTOM_ACTION_STEP_LIMIT && (
            <Select<CustomActionStep['actionId']>
              value={null}
              onValueChange={(actionId) => {
                const step = editableStep({ actionId, config: {} });
                if (!name) setName(metadata(ACTION_DEFS[actionId].label));
                setSteps([...steps, step]);
                setExpanded(step.id);
                setError('');
              }}
            >
              <SelectTrigger aria-label={t('custom_action_step')} className="w-full">
                <span className="flex items-center gap-2">
                  <Plus className="size-4" />
                  {t('custom_action_step')}
                </span>
              </SelectTrigger>
              <SelectContent>
                {choices.map((id) => (
                  <SelectItem key={id} value={id}>
                    {typeLabel(ACTION_DEFS[id].family)} · {metadata(ACTION_DEFS[id].label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </fieldset>
        {(error || (first && !parsed.success)) && (
          <p role="alert" className="text-sm text-destructive">
            {error || t('custom_action_invalid')}
          </p>
        )}
        <DialogFooter>
          <Button disabled={!brand || !parsed.success || Boolean(busy)} onClick={save}>
            {busy === 'save' && <Spinner />}
            {copy ? t('custom_action_copy') : t('custom_action_save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
