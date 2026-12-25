import type { AgentMentionReference, AgentMentionSuggestion } from '@/lib/agent-references';

/**
 * Named things a typed name turns into a tag for as soon as the word ends. Everything else the
 * catalog knows (metrics, insights, trends) is only highlighted, because words like "reach" are
 * ordinary English far more often than they are a request for the metric.
 */
const AUTO_TAG_TYPES = new Set<AgentMentionReference['type']>([
  'campaign',
  'adset',
  'pipeline',
  'skill',
  'document',
  'workflow',
]);

const MIN_LABEL_LENGTH = 3;

export type RecognizedMention = {
  start: number;
  end: number;
  suggestion: AgentMentionSuggestion;
  /** False for highlight-only types and for a name two items share. */
  autoTag: boolean;
};

export type MentionRecognizer = (text: string) => RecognizedMention[];

function labelKey(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function labelPattern(label: string): string {
  // contenteditable writes a typed space as U+00A0, which `\s` also matches.
  return label
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
}

/** Builds one matcher over the catalog; longest name wins where names overlap. */
export function createMentionRecognizer(
  catalog: readonly AgentMentionSuggestion[],
): MentionRecognizer {
  const byLabel = new Map<string, { label: string; items: AgentMentionSuggestion[] }>();
  for (const suggestion of catalog) {
    const reference = suggestion.reference;
    if (!reference || suggestion.isFolder || suggestion.childrenLabel) continue;
    if (suggestion.label.trim().length < MIN_LABEL_LENGTH) continue;
    const key = labelKey(suggestion.label);
    const entry = byLabel.get(key) ?? { label: suggestion.label, items: [] };
    const known = entry.items.some(
      (item) => item.type === reference.type && item.reference?.id === reference.id,
    );
    if (!known) entry.items.push(suggestion);
    byLabel.set(key, entry);
  }
  if (byLabel.size === 0) return () => [];

  const alternatives = [...byLabel.values()]
    .map((entry) => labelPattern(entry.label))
    .sort((a, b) => b.length - a.length);
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_@/])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}_])`,
    'giu',
  );

  return (text) => {
    const found: RecognizedMention[] = [];
    for (const match of text.matchAll(pattern)) {
      const entry = byLabel.get(labelKey(match[0]));
      const suggestion = entry?.items[0];
      if (!entry || !suggestion) continue;
      found.push({
        start: match.index,
        end: match.index + match[0].length,
        suggestion,
        autoTag: entry.items.length === 1 && AUTO_TAG_TYPES.has(suggestion.type),
      });
    }
    return found;
  };
}

export type MentionTone = 'meta' | 'google' | 'tiktok' | 'metric' | 'agent';

/** The colour a tag wears: its platform's when it has one, else its kind's. */
export function mentionTone(
  type: AgentMentionReference['type'],
  metadata?: Record<string, unknown>,
): MentionTone | null {
  const platform = typeof metadata?.platform === 'string' ? metadata.platform.toLowerCase() : '';
  if (platform === 'meta' || platform === 'facebook' || platform === 'instagram') return 'meta';
  if (platform === 'google' || platform === 'google-ads' || platform === 'google_ads')
    return 'google';
  if (platform === 'tiktok') return 'tiktok';
  if (type === 'kpi' || type === 'creative_insight' || type === 'organic_insight') return 'metric';
  if (type === 'skill' || type === 'pipeline' || type === 'workflow') return 'agent';
  return null;
}
