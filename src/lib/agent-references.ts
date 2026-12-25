import type { AgentMentionReference } from '@continuum/contracts';

export {
  type AgentDocumentAttachment,
  type AgentMentionMetadata,
  type AgentMentionReference,
  agentMentionMetadataSchema,
  agentMentionReferenceSchema,
  agentMentionReferenceSourceSchema,
  agentMentionReferenceTypeSchema,
} from '@continuum/contracts';

export type AgentMentionSuggestion = {
  key: string;
  label: string;
  type: AgentMentionReference['type'];
  source: AgentMentionReference['source'];
  group?: string;
  description?: string;
  badge?: string;
  reference?: AgentMentionReference;
  childrenLabel?: string;
  isFolder?: boolean;
  preview?: {
    url?: string | null;
    kind?: 'image' | 'video' | 'canvas';
    label?: string;
  };
  /** Figures the picker already holds for this item, shown when it is tagged. Never fetched for. */
  dataPreview?: MentionDataPreview;
};

export type MentionDataPreview = {
  /** The window the figures cover, already in the reader's language. */
  window?: string;
  stats: Array<{ label: string; value: string; change?: number | null }>;
  series?: number[];
};

export type AgentMentionProvider = {
  getSuggestions: (input: {
    query: string;
  }) => AgentMentionSuggestion[] | Promise<AgentMentionSuggestion[]>;
  getChildSuggestions?: (
    parent: AgentMentionSuggestion,
    query: string,
  ) => AgentMentionSuggestion[] | Promise<AgentMentionSuggestion[]>;
  /**
   * The items the composer recognises by name as they are typed, without an `@`. Read once per
   * provider from data the surface already loaded; it must never cost a platform call per keystroke.
   */
  getRecognizable?: () => Promise<AgentMentionSuggestion[]>;
};

export function createMentionToken(label: string): string {
  return `@${label.trim().replace(/\s+/g, ' ')}`;
}
