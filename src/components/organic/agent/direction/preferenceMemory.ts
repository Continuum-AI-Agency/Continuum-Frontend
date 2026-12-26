import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import { getLocalStorageJSON, setLocalStorageJSON } from '@/lib/storage';

// Eight short rules stay inside the 1,200 characters the agent turn carries.
export const MAX_RULES = 8;
export const MAX_RULE_LENGTH = 120;
const MAX_VOTES = 200;

export const FEEDBACK_REASONS = [
  'tone',
  'length',
  'brand',
  'relevance',
  'accuracy',
  'visual',
  'other',
] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number];

const feedbackSchema = z.object({
  vote: z.enum(['up', 'down']),
  reason: z.enum(FEEDBACK_REASONS).optional(),
});
const memorySchema = z.object({
  enabled: z.boolean(),
  rules: z.array(z.string().min(1).max(MAX_RULE_LENGTH)).max(MAX_RULES),
  dismissed: z.array(z.enum(FEEDBACK_REASONS)),
  feedback: z.record(z.string(), feedbackSchema),
});
export type OutputFeedbackValue = z.infer<typeof feedbackSchema>;
export type PreferenceMemory = z.infer<typeof memorySchema>;

const EMPTY: PreferenceMemory = { enabled: false, rules: [], dismissed: [], feedback: {} };

// Not a `:b:<brand>` key: those are purged on every brand switch, and this is meant to last.
export function preferenceKey(userId: string, brandId: string): string {
  return userId && brandId ? `organic:direction:v1:${userId}:${brandId}` : '';
}

export function readMemory(key: string): PreferenceMemory {
  return key ? getLocalStorageJSON(key, EMPTY, memorySchema) : EMPTY;
}

/** One line, no links (a pasted link can carry a token), short enough to send every turn. */
export function cleanRule(value: string): string {
  return value
    .replace(/\S+:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_RULE_LENGTH)
    .trim();
}

/** Votes reach storage only once the person has opted in to brand memory. */
function store(key: string, memory: PreferenceMemory): void {
  if (!key) return;
  const feedback = memory.enabled
    ? Object.fromEntries(Object.entries(memory.feedback).slice(-MAX_VOTES))
    : {};
  setLocalStorageJSON(key, { ...memory, feedback });
}

export function usePreferenceMemory(userId: string, brandId: string) {
  const key = preferenceKey(userId, brandId);
  const [state, setState] = useState(() => ({ key, memory: readMemory(key) }));
  // Another person or brand never sees, or for one render sends, these rules.
  const current = state.key === key ? state : { key, memory: readMemory(key) };
  if (current !== state) setState(current);
  const { memory } = current;

  const latest = useRef(current);
  useEffect(() => {
    latest.current = current;
  });
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (!key || event.key !== key) return;
      const saved = readMemory(key);
      setState((previous) => ({
        key,
        memory: { ...saved, feedback: { ...previous.memory.feedback, ...saved.feedback } },
      }));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);

  const update = useCallback((change: (memory: PreferenceMemory) => PreferenceMemory) => {
    const next = { ...latest.current, memory: change(latest.current.memory) };
    latest.current = next;
    store(next.key, next.memory);
    setState(next);
  }, []);

  const activeRules = useMemo(
    () => (memory.enabled ? memory.rules : []),
    [memory.enabled, memory.rules],
  );

  return {
    memory,
    activeRules,
    setEnabled: (enabled: boolean) => update((value) => ({ ...value, enabled })),
    setFeedback: (id: string, feedback: OutputFeedbackValue | null) =>
      update((value) => {
        const { [id]: _previous, ...rest } = value.feedback;
        return { ...value, feedback: feedback ? { ...rest, [id]: feedback } : rest };
      }),
    /** Remembering a rule is the opt-in: it saves the rule and turns the memory on. */
    remember: (text: string) =>
      update((value) => {
        const rule = cleanRule(text);
        if (!rule) return value;
        const rules = value.rules.includes(rule) ? value.rules : [...value.rules, rule];
        return rules.length > MAX_RULES ? value : { ...value, enabled: true, rules };
      }),
    dismiss: (reason: FeedbackReason) =>
      update((value) => ({
        ...value,
        dismissed:
          reason === 'other' || value.dismissed.includes(reason)
            ? value.dismissed
            : [...value.dismissed, reason],
      })),
    editRule: (index: number, text: string) =>
      update((value) => {
        const rule = cleanRule(text);
        if (!rule || value.rules.includes(rule)) return value;
        return { ...value, rules: value.rules.map((item, at) => (at === index ? rule : item)) };
      }),
    forgetRule: (index: number) =>
      update((value) => ({ ...value, rules: value.rules.filter((_, at) => at !== index) })),
  };
}
