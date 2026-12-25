'use client';

import { type NodeProps, NodeResizer, type Node as ReactFlowNode } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import { Copy, Trash2 } from '@/components/icons';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { cn } from '@/lib/utils';
import { useDebouncedSave } from '../hooks/useDebouncedSave';
import { useStudioStore } from '../stores/useStudioStore';
import {
  enterNote,
  leaveNote,
  NOTE_SYNC_START,
  receiveNoteData,
  typeNote,
} from '../utils/noteContent';

export interface NoteNodeData extends Record<string, unknown> {
  content: string;
  /** Older plain-text notes, shown escaped until the note is next typed in. */
  text?: string;
  label?: string;
}

// Note nodes are standalone canvas annotations — no handles, not wired into
// the data-flow graph. Rich text is handled via contentEditable with execCommand
// bold toggle (⌘B / Ctrl+B). Content persists in node.data.content as HTML, reduced
// to inert formatting tags both when it is shown and when it is stored.
export function NoteNode({ id, data, selected }: NodeProps<ReactFlowNode<NoteNodeData>>) {
  const translateUi = useUiTranslations('studio');

  const updateNodeData = useStudioStore((state) => state.updateNodeData);
  const duplicateNode = useStudioStore((state) => state.duplicateNode);
  const deleteNode = useStudioStore((state) => state.deleteNode);
  const debouncedSave = useDebouncedSave();
  const editorRef = useRef<HTMLDivElement>(null);
  const isComposing = useRef(false);

  // The DOM is written only when the content really changed elsewhere (an agent edit, another
  // tab), never on this note's own echo, and never while the person is editing it: rewriting
  // innerHTML would throw the caret away and lose what they are typing.
  const syncRef = useRef(NOTE_SYNC_START);
  const editingRef = useRef(false);
  const show = useCallback((html: string | undefined) => {
    if (html !== undefined && editorRef.current) editorRef.current.innerHTML = html;
  }, []);
  useEffect(() => {
    const next = receiveNoteData(syncRef.current, data, editingRef.current || isComposing.current);
    syncRef.current = next.sync;
    show(next.apply);
  }, [data, show]);

  const handleInput = useCallback(() => {
    if (!editorRef.current || isComposing.current) return;
    const typed = typeNote(syncRef.current, editorRef.current.innerHTML);
    syncRef.current = typed.sync;
    updateNodeData(id, { content: typed.content });
    debouncedSave();
  }, [id, updateNodeData, debouncedSave]);

  const handleFocus = useCallback(() => {
    editingRef.current = true;
    syncRef.current = enterNote(syncRef.current);
  }, []);

  const handleBlur = useCallback(() => {
    editingRef.current = false;
    const next = leaveNote(syncRef.current);
    syncRef.current = next.sync;
    show(next.apply);
    if (next.reassert !== undefined) {
      updateNodeData(id, { content: next.reassert });
      debouncedSave();
    }
  }, [show, id, updateNodeData, debouncedSave]);

  const handleCompositionStart = useCallback(() => {
    isComposing.current = true;
  }, []);

  const handleCompositionEnd = useCallback(() => {
    isComposing.current = false;
    handleInput();
  }, [handleInput]);

  const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    // Prevent canvas shortcuts from firing while the user types
    event.stopPropagation();

    const isBold = (event.metaKey || event.ctrlKey) && event.key === 'b';
    if (isBold) {
      event.preventDefault();
      document.execCommand('bold');
    }
  }, []);

  const handlePaste = useCallback((event: React.ClipboardEvent<HTMLDivElement>) => {
    // Strip formatting — insert as plain text only
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  }, []);

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <div
            className={cn(
              'relative min-w-[200px] min-h-[120px] w-full h-full max-w-[500px] rounded-lg transition-shadow',
            )}
          >
            <NodeResizer
              minWidth={200}
              minHeight={120}
              isVisible={selected}
              lineClassName="border-amber-400/60"
              handleClassName="h-3 w-3 bg-amber-400 border-2 border-background rounded-full"
            />

            <CanvasNode
              handles={{ target: false, source: false }}
              selected={selected}
              className={cn(
                'border border-amber-300/60 bg-amber-50/90 dark:bg-amber-950/40 rounded-lg overflow-hidden',
                'transition-all duration-300 h-full w-full flex flex-col min-h-[inherit] shadow-sm hover:shadow-md',
                selected && 'ring-2 ring-amber-400/60',
              )}
            >
              <NodeContent className="flex-1 flex flex-col min-h-0 p-0 bg-transparent">
                {/* biome-ignore lint/a11y/noStaticElementInteractions: contentEditable rich-text editor; a semantic textarea cannot support execCommand bold */}
                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onInput={handleInput}
                  onFocus={handleFocus}
                  onBlur={handleBlur}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  onCompositionStart={handleCompositionStart}
                  onCompositionEnd={handleCompositionEnd}
                  className={cn(
                    'nodrag nopan flex-1 w-full min-h-[100px] p-3 text-sm text-foreground',
                    'outline-none resize-none bg-transparent overflow-y-auto whitespace-pre-wrap break-words',
                    '[&_b]:font-bold [&_strong]:font-bold empty:before:content-[attr(data-placeholder)]',
                    'empty:before:text-muted-foreground/50 empty:before:pointer-events-none',
                  )}
                  data-placeholder="Write a note…"
                  data-testid="studio-note-editor"
                />
                <div className="shrink-0 border-t border-amber-300/40 bg-amber-100/60 dark:bg-amber-900/20 px-3 py-1">
                  <span className="text-2xs text-amber-700/70 dark:text-amber-400/70 select-none">
                    {translateUi('b_bold_db26ad91')}
                  </span>
                </div>
              </NodeContent>
            </CanvasNode>
          </div>
        }
      />

      <ContextMenuContent className="w-52">
        <ContextMenuLabel>{translateUi('note_d8da2c49')}</ContextMenuLabel>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => duplicateNode(id)}>
          <Copy className="mr-2 h-4 w-4" /> {translateUi('duplicate_02cdaabf')}{' '}
          <ContextMenuShortcut>⌘D</ContextMenuShortcut>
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
