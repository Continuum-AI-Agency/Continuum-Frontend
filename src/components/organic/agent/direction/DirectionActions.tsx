'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AgentMentionSuggestion } from '@/lib/agent-references';
import { useCreativeWorkspace } from '../../CreativeWorkspaceContext';
import { BrandMemory } from './BrandMemory';
import {
  ASSISTANT_MESSAGE,
  briefFor,
  type DirectionSource,
  type DirectionTarget,
  quote,
} from './directionReferences';
import { OutputFeedback } from './OutputFeedback';
import { MAX_RULES, usePreferenceMemory } from './preferenceMemory';
import { SelectionActions } from './SelectionActions';
import { useDirectionDom } from './useDirectionDom';

// Attributes, not classes: React owns the class names of the rows and nodes these land on.
const HIGHLIGHT_CSS = `[data-direction-linked]{outline:2px dashed var(--primary)!important;outline-offset:2px}
[data-direction-drop]{outline:2px solid var(--primary)!important;outline-offset:-2px}`;
const EXCERPT_LENGTH = 160;

type DirectionActionsProps = {
  brandId: string;
  sessionId: string;
  userId: string;
  panel: RefObject<HTMLDivElement | null>;
  /** Fills the composer. Nothing here sends a turn or changes a post, a node or the calendar. */
  onPrepare: (text: string, refs?: AgentMentionSuggestion[]) => void;
  onPreferences: (rules: string[]) => void;
  disabled: boolean;
};

/** The settled replies on screen, so each one can carry its own rating. */
function useAssistantMessages(panel: RefObject<HTMLDivElement | null>): HTMLElement[] {
  const [messages, setMessages] = useState<HTMLElement[]>([]);
  useEffect(() => {
    const root = panel.current;
    if (!root) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const next = [...root.querySelectorAll<HTMLElement>(ASSISTANT_MESSAGE)];
      setMessages((current) =>
        current.length === next.length && current.every((item, index) => item === next[index])
          ? current
          : next,
      );
    };
    read();
    // A streaming reply mutates on every token; one read per frame is enough.
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(read);
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-assistant-message'],
    });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [panel]);
  return messages;
}

export function DirectionActions({
  brandId,
  sessionId,
  userId,
  panel,
  onPrepare,
  onPreferences,
  disabled,
}: DirectionActionsProps) {
  const t = useTranslations('organic');
  const locale = useLocale();
  const proposal = useCreativeWorkspace()?.proposal ?? null;
  const preferences = usePreferenceMemory(userId, brandId);
  const { memory, activeRules } = preferences;
  const messages = useAssistantMessages(panel);

  const report = useRef(onPreferences);
  useEffect(() => {
    report.current = onPreferences;
  });
  useEffect(() => {
    report.current(activeRules);
  }, [activeRules]);

  const direct = (source: DirectionSource, target: DirectionTarget) => {
    const references = source.kind === 'references' ? source.references : [];
    const names =
      source.kind === 'text'
        ? `“${quote(source.text)}”`
        : new Intl.ListFormat(locale, { type: 'conjunction' }).format(
            references.map((item) => `“${item.label}”`),
          );
    onPrepare(
      t(briefFor(source, target), { source: names, target: target.reference?.label ?? '' }),
      target.reference ? [...references, target.reference] : references,
    );
  };
  useDirectionDom(panel, { disabled, proposal, onDirect: direct });

  return (
    <>
      <style>{HIGHLIGHT_CSS}</style>
      <BrandMemory
        enabled={memory.enabled}
        rules={memory.rules}
        onEnabled={preferences.setEnabled}
        onEdit={preferences.editRule}
        onForget={preferences.forgetRule}
      />
      <SelectionActions panel={panel} disabled={disabled} onPrepare={onPrepare} />
      {messages.map((message) => {
        const messageId = message.dataset.assistantMessage;
        if (!messageId) return null;
        const id = `${sessionId}:${messageId}`;
        return createPortal(
          <OutputFeedback
            value={memory.feedback[id]}
            rules={memory.rules}
            dismissed={memory.dismissed}
            full={memory.rules.length >= MAX_RULES}
            disabled={disabled}
            onChange={(value) => preferences.setFeedback(id, value)}
            onRemember={preferences.remember}
            onDismiss={preferences.dismiss}
            onRevise={(reason) =>
              onPrepare(
                t('directionUxReviseBrief', {
                  reason,
                  text: quote(message.firstElementChild?.textContent ?? '').slice(
                    0,
                    EXCERPT_LENGTH,
                  ),
                }),
              )
            }
          />,
          message,
          id,
        );
      })}
    </>
  );
}
