'use client';

// The chat before its first question, for someone who has never used Continuum (owner, 2026-12-17:
// "un inicio de chat que sea una guía más clara para usuarios nuevos"). It says what to do (write a
// question the way you would ask your team), what happens (Continuum reads the connected accounts and
// leaves what it finds on the panel), three example questions that ask when pressed, and that
// nothing changes without the owner's approval. Who answers (Jaina, the Organic agent) is the
// router's business, not the reader's.

import {
  ChartLine,
  MessageCircleQuestionMark,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from '@/components/icons';
import type { ChatCopy } from './copy';

const ICON = { paid: TrendingUp, organic: ChartLine, decide: Sparkles } as const;

export function ChatGuide({
  copy,
  onAsk,
  disabled = false,
}: {
  copy: ChatCopy['guide'];
  onAsk: (question: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 pt-1" data-testid="live-chat-guide">
      <div className="flex flex-col gap-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <MessageCircleQuestionMark
            aria-hidden="true"
            className="size-4 text-[var(--live-primary)]"
          />
          {copy.title}
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">{copy.intro}</p>
      </div>
      <ul className="flex flex-col gap-1.5">
        {copy.examples.map((example) => {
          const Icon = ICON[example.kind];
          return (
            <li key={example.kind}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onAsk(example.question)}
                className="flex w-full items-start gap-2.5 rounded-[var(--live-radius-md)] border border-[var(--live-line)] bg-[var(--live-surface)] px-3 py-2 text-left transition-colors duration-[var(--live-motion-enter)] hover:border-[var(--live-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60 pointer-coarse:min-h-[44px] motion-reduce:transition-none"
                data-testid="live-chat-guide-example"
              >
                <Icon
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-[var(--live-primary)]"
                />
                <span className="flex min-w-0 flex-col">
                  <span className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
                    {example.topic}
                  </span>
                  <span className="text-sm text-foreground">{example.question}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
        {copy.trust}
      </p>
    </div>
  );
}
