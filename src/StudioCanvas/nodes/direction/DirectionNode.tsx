// The cut as editable JSON (plan 079). The node shows the stored sequence as a strip, and
// "Edit JSON" opens the same JSON an agent writes, validated live against the contracts schema:
// an invalid edit cannot be saved, and every problem names its shot and field.
//
// An agent can rewrite `data.sequence` while a person has the editor open. Untouched text simply
// follows the new version; edited text is never replaced, and the editor says the sequence
// changed underneath so saving over it is a choice, not an accident.

import {
  DIRECTION_OUTPUT_HANDLE,
  DIRECTION_SHOTS_OUTPUT_HANDLE,
  type DirectionSequence,
  parseDirectionSequence,
} from '@continuum/contracts';
import { type NodeProps, Position, type Node as ReactFlowNode } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import { Braces, ChartGantt } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useStudioStore } from '../../stores/useStudioStore';
import type { DirectionNodeData } from '../../types';
import { NodeBadge, NodeTitleBar } from '../NodeChrome';
import { PortHandle } from '../PortHandle';
import { DirectionStrip, DirectionTotal } from './DirectionStrip';
import { formatDirection, readDirectionDraft } from './directionDraft';

type DirectionEditor = {
  text: string;
  setText: (text: string) => void;
  /** The stored sequence moved since the editor last matched it, and the text is the person's. */
  changedUnderneath: boolean;
  loadLatest: () => void;
};

function useDirectionEditor(stored: string): DirectionEditor {
  const [baseline, setBaseline] = useState(stored);
  const [text, setText] = useState(stored);

  useEffect(() => {
    if (stored === baseline) return;
    if (text === baseline) {
      setText(stored);
      setBaseline(stored);
    }
  }, [stored, baseline, text]);

  return {
    text,
    setText,
    changedUnderneath: stored !== baseline && text !== baseline,
    loadLatest: () => {
      setText(stored);
      setBaseline(stored);
    },
  };
}

function DirectionJsonEditor({
  stored,
  onSave,
  onClose,
}: {
  stored: string;
  onSave: (sequence: DirectionSequence) => void;
  onClose: () => void;
}) {
  const translateUi = useUiTranslations('studio');
  const editor = useDirectionEditor(stored);
  const draft = useMemo(() => readDirectionDraft(editor.text), [editor.text]);
  const dirty = editor.text !== stored;

  const save = () => {
    if (draft.ok && dirty) onSave(draft.sequence);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      save();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <div data-testid="direction-editor" className="flex min-h-0 flex-1 flex-col gap-1.5">
      {editor.changedUnderneath ? (
        <div
          role="status"
          data-testid="direction-editor-changed"
          className="flex items-center gap-2 rounded-md border border-border bg-muted/60 px-2 py-1.5 text-2xs text-foreground"
        >
          <span className="min-w-0 flex-1">{translateUi('directionChangedUnderneath')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="nodrag h-6 px-2 text-2xs"
            onClick={editor.loadLatest}
          >
            {translateUi('directionLoadLatest')}
          </Button>
        </div>
      ) : null}
      <div className="flex items-start gap-2">
        <div
          id="direction-editor-problems"
          data-testid="direction-editor-problems"
          aria-live="polite"
          className="max-h-20 min-w-0 flex-1 self-center overflow-y-auto text-2xs leading-snug"
        >
          {draft.ok ? (
            <p className="text-muted-foreground">
              {translateUi('directionValid')} · <DirectionTotal sequence={draft.sequence} />
            </p>
          ) : (
            <ul className="space-y-0.5 text-destructive">
              {draft.problems.map((problem) => (
                <li key={problem} data-testid="direction-editor-problem">
                  {problem}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-none gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="nodrag h-7 text-xs"
            onClick={onClose}
          >
            {translateUi('directionCancel')}
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="direction-editor-save"
            className="nodrag h-7 text-xs"
            disabled={!draft.ok || !dirty}
            onClick={save}
          >
            {translateUi('directionSave')}
          </Button>
        </div>
      </div>
      <Textarea
        data-testid="direction-editor-text"
        aria-label={translateUi('directionEditorLabel')}
        aria-invalid={!draft.ok}
        aria-describedby="direction-editor-problems"
        spellCheck={false}
        value={editor.text}
        onChange={(event) => editor.setText(event.target.value)}
        onKeyDown={onKeyDown}
        className="nodrag nowheel nopan min-h-0 flex-1 resize-none font-mono text-2xs leading-relaxed"
      />
    </div>
  );
}

export function DirectionNode({ id, data, selected }: NodeProps<ReactFlowNode<DirectionNodeData>>) {
  const translateUi = useUiTranslations('studio');
  const updateNodeData = useStudioStore((state) => state.updateNodeData);
  const triggerSave = useStudioStore((state) => state.triggerSave);
  const [editing, setEditing] = useState(false);
  const parsed = useMemo(() => parseDirectionSequence(data.sequence), [data.sequence]);
  const stored = useMemo(() => formatDirection(data.sequence), [data.sequence]);

  const save = (sequence: DirectionSequence) => {
    updateNodeData(id, { sequence });
    triggerSave();
    setEditing(false);
  };

  return (
    // While editing, the body grows below the node's saved box to give the JSON room; Save sits
    // where "Edit JSON" was, so it stays on screen and under the pointer. The saved box (what the
    // canvas stores, measures and wires to) never changes: the handles sit at fixed offsets.
    <div
      data-testid="direction-node"
      data-editing={editing || undefined}
      className={cn('relative size-full min-h-[150px] min-w-[300px]', editing && 'min-h-[480px]')}
    >
      <CanvasNode
        handles={{ target: false, source: false }}
        selected={selected}
        className="size-full overflow-hidden border-border/60 bg-background"
      >
        <NodeTitleBar icon={ChartGantt} label={translateUi('directionNodeTitle')}>
          {parsed.ok ? (
            <NodeBadge>
              <DirectionTotal sequence={parsed.sequence} />
            </NodeBadge>
          ) : null}
        </NodeTitleBar>
        <NodeContent className="flex min-h-0 flex-1 flex-col gap-2 p-2">
          {parsed.ok ? (
            <DirectionStrip sequence={parsed.sequence} />
          ) : (
            <p data-testid="direction-stored-invalid" className="text-2xs text-destructive">
              {translateUi('directionStoredInvalid')}
            </p>
          )}
          {editing ? (
            <DirectionJsonEditor stored={stored} onSave={save} onClose={() => setEditing(false)} />
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="direction-edit-json"
              className="nodrag h-7 self-start text-xs"
              onClick={() => setEditing(true)}
            >
              <Braces className="size-3.5" aria-hidden />
              {translateUi('directionEditJson')}
            </Button>
          )}
        </NodeContent>
      </CanvasNode>
      <PortHandle
        type="source"
        position={Position.Right}
        id={DIRECTION_SHOTS_OUTPUT_HANDLE}
        name="shots"
        className="!size-3"
        style={{ top: 77 }}
      />
      <PortHandle
        type="source"
        position={Position.Right}
        id={DIRECTION_OUTPUT_HANDLE}
        name="direction"
        className="!size-3"
        style={{ top: 143 }}
      />
    </div>
  );
}

/** The zoomed-out card: the strip at card scale, with the shot count and total above it. */
export function DirectionCard({ data }: { data: Record<string, unknown> }) {
  const parsed = parseDirectionSequence(data.sequence);
  if (!parsed.ok) return null;
  return (
    <div
      data-testid="direction-card"
      className="absolute inset-x-3 top-3 bottom-20 flex flex-col gap-2"
    >
      <DirectionTotal sequence={parsed.sequence} className="text-3xl font-medium" />
      <div className="min-h-0 flex-1">
        <DirectionStrip sequence={parsed.sequence} size="card" />
      </div>
    </div>
  );
}
