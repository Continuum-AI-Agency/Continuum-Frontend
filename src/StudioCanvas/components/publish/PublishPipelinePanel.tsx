'use client';

import {
  type CanvasPipelinePort,
  type CanvasTechniquePort,
  declaredPipelinePorts,
  editorProjectSourceSlots,
  isElementPersonCategory,
  type PipelineAgentGuide,
  type PipelineCheckResponse,
  type PipelinePortBinding,
  type PipelinePublishCheck,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PipelineInvocationForm } from '@/components/ai-studio/PipelineInvocationForm';
import { Check, Plus, Spinner, X } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { coerceToastOptions, useToast } from '@/components/ui/ToastProvider';
import { Textarea } from '@/components/ui/textarea';
import { useUiErrorMessage } from '@/i18n/errors';
import { checkPipeline, draftPipelineGuide, publishPipeline } from '@/lib/ai-studio/pipelines';
import { getVideoProject } from '@/lib/api/videoProjects.client';
import { cn } from '@/lib/utils';
import { selectCanvasNode, useNodeTitles } from '../../hooks/useNodeTitles';
import { useStudioStore } from '../../stores/useStudioStore';
import {
  draftPipelinePorts,
  markForPort,
  markPipelinePort,
  relabelPipelinePort,
  setPipelineInputElement,
  unmarkPipelinePort,
} from '../../utils/pipelinePortMarks';
import { inferTechniquePorts } from '../../utils/techniqueFragment';
import { serializeWorkflowSnapshot } from '../../utils/workflowSerialization';
import {
  type EditorPortConfiguration,
  type PipelineBindings,
  PipelinePortBindingEditor,
} from './PortBindingEditor';
import { declaredPipeline } from './pipelineCandidate';
import { closePublishPanel, usePublishPanelStore } from './publishPanelStore';
import { QuoteBreakdown } from './QuoteBreakdown';
import { useGraphSettled } from './useGraphSettled';

/** The checks re-run this long after the canvas, the ports or the name last changed. */
export const PUBLISH_CHECK_SETTLE_MS = 600;

const CHECK_TITLE = {
  runnable: 'publishCheckRunnable',
  inputs_unwired: 'publishCheckInputsUnwired',
  declares_output: 'publishCheckDeclaresOutput',
  outputs_produced: 'publishCheckOutputsProduced',
  outputs_terminal: 'publishCheckOutputsTerminal',
  acyclic: 'publishCheckAcyclic',
  batch_bounded: 'publishCheckBatchBounded',
} as const satisfies Record<PipelinePublishCheck['check_id'], string>;

const lines = (value: string): string[] =>
  value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

type CheckState =
  | { kind: 'idle' }
  | { kind: 'checking'; last: PipelineCheckResponse | null }
  | { kind: 'checked'; result: PipelineCheckResponse }
  | { kind: 'failed'; message: string };

const consumersOf = (port: CanvasPipelinePort) => [
  `${port.nodeRef}::${port.handleId ?? ''}`,
  ...(port.alsoFeeds ?? []).map((entry) => `${entry.nodeRef}::${entry.handleId ?? ''}`),
];

/** Inferred candidates no mark already covers: offered to the author, never declared for them. */
function unmarkedSuggestions(
  inferred: { inputPorts: CanvasTechniquePort[]; outputPorts: CanvasTechniquePort[] },
  draft: { inputPorts: CanvasPipelinePort[]; outputPorts: CanvasPipelinePort[] },
) {
  const fed = new Set(draft.inputPorts.flatMap(consumersOf));
  const returned = new Set(draft.outputPorts.map((port) => port.nodeRef));
  return {
    inputPorts: inferred.inputPorts.filter(
      (port) => !fed.has(`${port.nodeRef}::${port.handleId ?? ''}`),
    ),
    outputPorts: inferred.outputPorts.filter((port) => !returned.has(port.nodeRef)),
  };
}

function NodeChip({ nodeId }: { nodeId: string }) {
  const titleOf = useNodeTitles();
  const translateUi = useUiTranslations('studio');
  return (
    <button
      type="button"
      onClick={() => selectCanvasNode(nodeId)}
      className="inline-flex max-w-full items-center rounded-sm border border-border/70 bg-background px-1.5 py-0.5 text-xs text-foreground transition-colors duration-75 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
      title={translateUi('publishShowNode')}
    >
      <span className="truncate">{titleOf(nodeId)}</span>
    </button>
  );
}

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-medium tracking-[0.02em] text-muted-foreground">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * Publish view (plan 073 step 3e). A docked panel, not a modal: the canvas stays editable
 * beside it, and every edit, port mark or rename re-runs the seven publish checks as a dry
 * run. Each failure says why and names the node it points at; the per-run price and the app
 * form a caller will fill are shown before anything is published.
 */
export function PublishPipelinePanel({
  brandProfileId,
  roomId,
}: {
  brandProfileId?: string;
  roomId?: string;
}) {
  const open = usePublishPanelStore((state) => state.open);
  if (!open) return null;
  return <PublishPipelineBody brandProfileId={brandProfileId} roomId={roomId} />;
}

function PublishPipelineBody({
  brandProfileId,
  roomId,
}: {
  brandProfileId?: string;
  roomId?: string;
}) {
  const translateUi = useUiTranslations('studio');
  const uiErrorText = useUiErrorMessage();
  const { show } = useToast();
  const scopeNodeIds = usePublishPanelStore((state) => state.scopeNodeIds);
  const settled = useGraphSettled(PUBLISH_CHECK_SETTLE_MS);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bindings, setBindings] = useState<PipelineBindings>({});
  const [editorConfigurations, setEditorConfigurations] = useState<
    Record<string, EditorPortConfiguration>
  >({});
  const [loadingEditors, setLoadingEditors] = useState(false);
  const [agentGuide, setAgentGuide] = useState<PipelineAgentGuide | null>(null);
  const [guideSource, setGuideSource] = useState<'model' | 'fallback' | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<CheckState>({ kind: 'idle' });

  // The graph as of the last settle. The ports are the marks on its nodes (node.data
  // .pipelinePorts), exactly what an agent reads and writes; the placeholders an input is
  // marked on leave what publishes. Open handles and boundary edges are only SUGGESTED.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `settled` is the re-read signal.
  const graph = useMemo(() => {
    const { nodes, edges, defaultEdgeType } = useStudioStore.getState();
    const scope = scopeNodeIds ? new Set(scopeNodeIds) : null;
    const scopedNodes = scope ? nodes.filter((node) => scope.has(node.id)) : nodes;
    const declared = declaredPipelinePorts(scopedNodes);
    const draft = draftPipelinePorts(declared, scopedNodes, edges);
    const published = scopedNodes.filter((node) => !draft.lifted.has(node.id));
    const ids = new Set(published.map((node) => node.id));
    const publishedEdges = edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target));
    return {
      scopedNodes,
      declared,
      ports: { inputPorts: draft.inputPorts, outputPorts: draft.outputPorts },
      problems: [...declared.problems, ...draft.problems],
      suggestions: unmarkedSuggestions(inferTechniquePorts(scopedNodes, edges), draft),
      snapshot: serializeWorkflowSnapshot(published, publishedEdges, defaultEdgeType),
      timelineProjects: scopedNodes.flatMap((node) => {
        if (node.type !== 'timelineEditor') return [];
        const projectId = (node.data as { videoProjectId?: unknown }).videoProjectId;
        return typeof projectId === 'string' && projectId ? [{ nodeRef: node.id, projectId }] : [];
      }),
    };
  }, [scopeNodeIds, settled]);

  const timelineKey = graph.timelineProjects
    .map((entry) => `${entry.nodeRef}:${entry.projectId}`)
    .join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the projects, not the array.
  useEffect(() => {
    if (graph.timelineProjects.length === 0) {
      setEditorConfigurations({});
      return;
    }
    let cancelled = false;
    setLoadingEditors(true);
    void Promise.all(
      graph.timelineProjects.map(async ({ nodeRef, projectId }) => {
        const project = await getVideoProject(projectId);
        return [
          nodeRef,
          {
            nodeRef,
            projectId,
            projectRevision: project.revision,
            projectFingerprint: project.fingerprint,
            slots: editorProjectSourceSlots(project),
          },
        ] as const;
      }),
    )
      .then((entries) => {
        if (!cancelled) setEditorConfigurations(Object.fromEntries(entries));
      })
      .catch((cause) => {
        if (!cancelled) setError(uiErrorText(cause));
      })
      .finally(() => {
        if (!cancelled) setLoadingEditors(false);
      });
    return () => {
      cancelled = true;
    };
  }, [timelineKey, uiErrorText]);

  const pipeline = useMemo(
    () => declaredPipeline({ ports: graph.ports, bindings, editorConfigurations }),
    [graph.ports, bindings, editorConfigurations],
  );

  const trimmedName = name.trim();
  const candidate = useMemo(
    () =>
      brandProfileId
        ? {
            brand_profile_id: brandProfileId,
            name: trimmedName || translateUi('publishUntitled'),
            ...(description.trim() ? { description: description.trim() } : {}),
            nodes: graph.snapshot.nodes,
            edges: graph.snapshot.edges,
            ...(roomId ? { source_room_id: roomId } : {}),
            pipeline,
          }
        : null,
    [brandProfileId, trimmedName, description, graph.snapshot, roomId, pipeline, translateUi],
  );

  // Live checks: the latest candidate, once it has stopped changing.
  const checkSeq = useRef(0);
  useEffect(() => {
    if (!candidate || loadingEditors) return;
    const seq = ++checkSeq.current;
    setCheck((current) => ({
      kind: 'checking',
      last:
        current.kind === 'checked'
          ? current.result
          : current.kind === 'checking'
            ? current.last
            : null,
    }));
    const timer = setTimeout(() => {
      checkPipeline(candidate)
        .then((result) => {
          if (seq === checkSeq.current) setCheck({ kind: 'checked', result });
        })
        .catch((cause) => {
          if (seq === checkSeq.current) setCheck({ kind: 'failed', message: uiErrorText(cause) });
        });
    }, PUBLISH_CHECK_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [candidate, loadingEditors, uiErrorText]);

  const result =
    check.kind === 'checked' ? check.result : check.kind === 'checking' ? check.last : null;
  const passing = result?.checks.filter((entry) => entry.ok).length ?? 0;
  const declaredCount = pipeline.inputPorts.length + pipeline.outputPorts.length;
  const needsRights = pipeline.outputPorts.some(
    (port) =>
      port.pipelineBinding?.kind === 'element_candidate' &&
      isElementPersonCategory(port.pipelineBinding.category) &&
      !port.pipelineBinding.rightsNote?.trim(),
  );
  const editorMissing = graph.timelineProjects.some(
    ({ nodeRef }) => !editorConfigurations[nodeRef]?.slots.length,
  );

  const blocker = !brandProfileId
    ? translateUi('select_a_brand_before_saving_a_work_b22b9186')
    : declaredCount === 0
      ? translateUi('a_pipeline_needs_at_least_one_decla_3099f745')
      : graph.problems.length > 0
        ? translateUi('publishFixPortMarks')
        : needsRights
          ? translateUi('a_person_element_candidate_needs_a__0f368e01')
          : loadingEditors
            ? translateUi('loading_the_saved_editor_configurat_3c75b58d')
            : editorMissing
              ? translateUi('choose_a_reusable_editor_source_slo_b886ea9c')
              : check.kind !== 'checked'
                ? translateUi('publishWaitingForChecks')
                : !check.result.publishable
                  ? translateUi('publishFixChecks')
                  : !trimmedName
                    ? translateUi('validationWorkflowNameRequired')
                    : !description.trim()
                      ? translateUi('describe_what_this_pipeline_makes_a_21abf041')
                      : !agentGuide
                        ? translateUi('draft_and_review_the_agent_guide_be_b1cfeeac')
                        : null;

  const draftGuide = async () => {
    if (!candidate) return;
    setDrafting(true);
    setError(null);
    try {
      const draft = await draftPipelineGuide(candidate);
      if (!description.trim()) setDescription(draft.description);
      setAgentGuide(draft.agent_guide);
      setGuideSource(draft.source ?? 'model');
    } catch (cause) {
      const toast = coerceToastOptions(cause, {
        title: translateUi('could_not_draft_the_guide_8fbd3a35'),
        description: uiErrorText(cause),
        variant: 'error',
      });
      setError(toast.description ?? toast.title);
    } finally {
      setDrafting(false);
    }
  };

  const publish = async () => {
    if (!candidate || blocker || !agentGuide) return;
    setPublishing(true);
    setError(null);
    try {
      await publishPipeline({
        ...candidate,
        description: description.trim(),
        agent_guide: agentGuide,
      });
      show({
        title: translateUi('pipeline_published_f2dd44d3'),
        description: trimmedName,
        variant: 'success',
      });
      closePublishPanel();
    } catch (cause) {
      const toast = coerceToastOptions(cause, {
        title: translateUi('publishFailed'),
        description: uiErrorText(cause),
        variant: 'error',
      });
      setError(toast.description ?? toast.title);
    } finally {
      setPublishing(false);
    }
  };

  const takenIds = new Set([
    ...graph.declared.inputs.map((port) => port.id),
    ...graph.declared.outputs.map((port) => port.id),
  ]);

  const portRows = (direction: 'input' | 'output') => {
    const marked =
      direction === 'input'
        ? graph.declared.inputs.map((port) => ({ ...port, kind: port.kind as string }))
        : graph.declared.outputs.map((port) => ({
            ...port,
            kind:
              graph.ports.outputPorts.find((entry) => entry.id === port.id)?.dataType ?? 'image',
          }));
    const suggested =
      direction === 'input' ? graph.suggestions.inputPorts : graph.suggestions.outputPorts;
    if (marked.length === 0 && suggested.length === 0) {
      return <p className="text-xs text-muted-foreground">{translateUi('publishNoPortsFound')}</p>;
    }
    return (
      <div className="grid gap-2">
        {marked.length > 0 ? (
          <ul className="grid gap-1.5">
            {marked.map((port) => (
              <li
                key={port.id}
                data-port={port.id}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2"
              >
                <span className="pipeline-port-dot" data-kind={port.kind} aria-hidden />
                <Input
                  key={port.label}
                  defaultValue={port.label}
                  maxLength={120}
                  aria-label={translateUi('publishPortName', { id: port.id })}
                  className="h-7 text-sm"
                  onBlur={(event) => {
                    if (event.target.value.trim()) {
                      relabelPipelinePort(direction, port.id, event.target.value);
                    } else {
                      event.target.value = port.label;
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
                <NodeChip nodeId={port.nodeRef} />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={translateUi('publishUnmarkPort', { name: port.label })}
                  onClick={() => unmarkPipelinePort(direction, port.id)}
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {suggested.length > 0 ? (
          <div className="grid gap-1.5">
            <p className="text-xs text-muted-foreground">{translateUi('publishSuggested')}</p>
            <ul className="grid gap-1.5">
              {suggested.map((port) => {
                const name = port.label ?? port.handleId ?? port.id;
                return (
                  <li
                    key={`${port.nodeRef}::${port.handleId ?? ''}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2"
                  >
                    <span className="truncate text-sm text-muted-foreground">{name}</span>
                    <NodeChip nodeId={port.nodeRef} />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7"
                      aria-label={translateUi('publishMarkPortLabel', { name })}
                      onClick={() =>
                        markPipelinePort(port.nodeRef, markForPort(direction, port, takenIds))
                      }
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                      {translateUi('publishMarkPort')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>
    );
  };

  /** Asset or Element is what the input mark declares; an editor slot and an output's meaning stay here. */
  const changeBinding = (key: string, binding: PipelinePortBinding) => {
    if (key.startsWith('input:') && (binding.kind === 'asset' || binding.kind === 'element')) {
      setPipelineInputElement(
        key.slice('input:'.length),
        binding.kind === 'element' ? binding.allowedCategories : null,
      );
      setBindings(({ [key]: _replaced, ...rest }) => rest);
      return;
    }
    setBindings((current) => ({ ...current, [key]: binding }));
  };

  return (
    <aside
      aria-label={translateUi('publish_pipeline_a760fceb')}
      data-testid="publish-pipeline-panel"
      className="fixed bottom-3 right-3 top-20 z-[120] flex w-[min(420px,calc(100vw-24px))] flex-col rounded-xl border bg-popover text-popover-foreground shadow-lg"
    >
      <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div className="grid gap-0.5">
          <h2 className="text-sm font-semibold text-foreground">
            {translateUi('publish_pipeline_a760fceb')}
          </h2>
          <p className="text-xs text-muted-foreground">
            {scopeNodeIds
              ? translateUi('publishScopeSelection', { count: graph.scopedNodes.length })
              : translateUi('publishScopeCanvas')}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="-mr-2 h-7 w-7"
          onClick={closePublishPanel}
          aria-label={translateUi('publishClose')}
        >
          <X className="h-4 w-4" />
        </Button>
      </header>

      <div className="grid flex-1 content-start gap-6 overflow-y-auto px-4 py-4">
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="publish-name">{translateUi('name_dcd1d522')}</Label>
            <Input
              id="publish-name"
              value={name}
              placeholder={translateUi('launch_creative_flow_65b989d4')}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="publish-description">
              {translateUi('what_it_makes_and_when_to_use_it_75d6bf54')}
            </Label>
            <Textarea
              id="publish-description"
              rows={3}
              value={description}
              placeholder={translateUi('makes_9_16_launch_images_of_a_chara_2d38c4eb')}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </div>

        {graph.problems.length > 0 ? (
          <ul
            className="grid gap-1 text-xs text-warning"
            aria-label={translateUi('publishPortProblems')}
          >
            {graph.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : null}

        <Section title={translateUi('publishInputs')}>
          {portRows('input')}
          <PipelinePortBindingEditor
            direction="input"
            ports={pipeline.inputPorts}
            bindings={bindings}
            editorConfigurations={editorConfigurations}
            onChange={changeBinding}
          />
        </Section>

        <Section title={translateUi('publishOutputs')}>
          {portRows('output')}
          <PipelinePortBindingEditor
            direction="output"
            ports={pipeline.outputPorts}
            bindings={bindings}
            editorConfigurations={editorConfigurations}
            onChange={changeBinding}
          />
        </Section>

        <Section
          title={translateUi('publishChecks')}
          aside={
            <span
              className="flex items-center gap-1.5 text-xs text-muted-foreground"
              aria-live="polite"
            >
              {check.kind === 'checking' ? (
                <Spinner className="h-3 w-3 animate-spin" aria-hidden />
              ) : null}
              {result
                ? translateUi('publishChecksPassing', { passing, total: result.checks.length })
                : null}
            </span>
          }
        >
          {check.kind === 'failed' ? (
            <p role="alert" className="text-xs text-danger">
              {check.message}
            </p>
          ) : result ? (
            <ul className="grid gap-2" aria-label={translateUi('publishChecks')}>
              {result.checks.map((entry) => (
                <li
                  key={entry.check_id}
                  data-check={entry.check_id}
                  data-ok={entry.ok}
                  className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1"
                >
                  {entry.ok ? (
                    <Check
                      className="mt-0.5 h-4 w-4 text-success"
                      aria-label={translateUi('publishCheckPassed')}
                    />
                  ) : (
                    <X
                      className="mt-0.5 h-4 w-4 text-danger"
                      aria-label={translateUi('publishCheckNotPassed')}
                    />
                  )}
                  <span
                    className={cn(
                      'text-sm',
                      entry.ok ? 'text-muted-foreground' : 'text-foreground',
                    )}
                  >
                    {translateUi(CHECK_TITLE[entry.check_id])}
                  </span>
                  {entry.ok ? null : (
                    <div className="col-start-2 grid gap-1.5">
                      {entry.reason ? (
                        <p className="text-xs text-muted-foreground">{entry.reason}</p>
                      ) : null}
                      {entry.node_ids?.length ? (
                        <div className="flex flex-wrap gap-1">
                          {entry.node_ids.map((nodeId) => (
                            <NodeChip key={nodeId} nodeId={nodeId} />
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">{translateUi('publishChecksRunning')}</p>
          )}
        </Section>

        <Section title={translateUi('publishPricePerRun')}>
          {result?.quote ? (
            <QuoteBreakdown quote={result.quote} />
          ) : (
            <p className="text-xs text-muted-foreground">
              {translateUi('publishPriceAfterChecks')}
            </p>
          )}
        </Section>

        {result && brandProfileId ? (
          <Section title={translateUi('publishAppForm')}>
            <p className="text-xs text-muted-foreground">{translateUi('publishAppFormHint')}</p>
            <div className="rounded-lg border border-border/70 p-3">
              <PipelineInvocationForm
                key={result.capability.inputs.map((input) => input.input_id).join(',')}
                brandId={brandProfileId}
                capability={result.capability}
                preview
              />
            </div>
          </Section>
        ) : null}

        <Section
          title={translateUi('agent_guide_e58f91e6')}
          aside={
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!candidate || drafting || declaredCount === 0}
              onClick={() => void draftGuide()}
            >
              {drafting
                ? translateUi('drafting_c86753f7')
                : agentGuide
                  ? translateUi('redraft_d7eac419')
                  : translateUi('draft_guide_fadad9d9')}
            </Button>
          }
        >
          {agentGuide ? (
            <div className="grid gap-3 text-sm">
              {guideSource === 'fallback' ? (
                <p className="text-xs text-muted-foreground">
                  {translateUi('drafted_from_the_pipeline_s_inputs__46be92c0')}
                </p>
              ) : null}
              <div className="grid gap-1">
                <Label htmlFor="publish-use-when">
                  {translateUi('use_when_one_per_line_bf069d8f')}
                </Label>
                <Textarea
                  id="publish-use-when"
                  rows={2}
                  value={agentGuide.use_when.join('\n')}
                  onChange={(event) =>
                    setAgentGuide({ ...agentGuide, use_when: lines(event.target.value) })
                  }
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="publish-avoid-when">
                  {translateUi('avoid_when_one_per_line_378174c0')}
                </Label>
                <Textarea
                  id="publish-avoid-when"
                  rows={2}
                  value={agentGuide.avoid_when.join('\n')}
                  onChange={(event) =>
                    setAgentGuide({ ...agentGuide, avoid_when: lines(event.target.value) })
                  }
                />
              </div>
              {pipeline.inputPorts.map((port) => (
                <div key={port.id} className="grid gap-1">
                  <Label htmlFor={`publish-guide-${port.id}`}>
                    {port.label ?? port.id} {translateUi('guidance_f8aac527')}
                  </Label>
                  <Input
                    id={`publish-guide-${port.id}`}
                    value={
                      agentGuide.input_guidance.find((item) => item.input_id === port.id)
                        ?.instruction ?? ''
                    }
                    onChange={(event) => {
                      const rest = agentGuide.input_guidance.filter(
                        (item) => item.input_id !== port.id,
                      );
                      setAgentGuide({
                        ...agentGuide,
                        input_guidance: event.target.value
                          ? [...rest, { input_id: port.id, instruction: event.target.value }]
                          : rest,
                      });
                    }}
                  />
                </div>
              ))}
              <div className="grid gap-1">
                <Label htmlFor="publish-invocation-notes">
                  {translateUi('invocation_notes_one_per_line_0b5b65a0')}
                </Label>
                <Textarea
                  id="publish-invocation-notes"
                  rows={2}
                  value={agentGuide.invocation_notes.join('\n')}
                  onChange={(event) =>
                    setAgentGuide({ ...agentGuide, invocation_notes: lines(event.target.value) })
                  }
                />
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {translateUi('draft_the_guide_then_edit_it_before_79e5f747')}
            </p>
          )}
        </Section>
      </div>

      <footer className="grid gap-2 border-t px-4 py-3">
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : blocker ? (
          <p className="text-xs text-muted-foreground">{blocker}</p>
        ) : null}
        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={Boolean(blocker) || publishing}
            onClick={() => void publish()}
          >
            {publishing
              ? translateUi('publishing_5f51143b')
              : translateUi('publish_pipeline_a760fceb')}
          </Button>
        </div>
      </footer>
    </aside>
  );
}
