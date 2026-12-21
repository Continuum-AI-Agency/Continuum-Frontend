import { PUBLISH_PLATFORM_LABELS } from '@continuum/contracts';
import type {
  OrganicCalendarDay,
  OrganicCalendarDraft,
  OrganicCalendarPostedContent,
  OrganicPlatformTag,
} from '@/components/organic/primitives/types';

import type { CalendarPostAccount } from './calendar-posts';

// Reflect durable receipts in the preview and group publish gates without writing the store.
function markPublished(
  card: OrganicCalendarDraft,
  live: ReadonlySet<string>,
): OrganicCalendarDraft {
  const status = 'published' as const;
  return {
    ...card,
    status: card.backendDraftId && live.has(card.backendDraftId) ? status : card.status,
    groupMembers: card.groupMembers?.map((member) =>
      live.has(member.backendDraftId)
        ? { ...member, status, draft: member.draft ? { ...member.draft, status } : undefined }
        : member,
    ),
  };
}

const defaultTitles = new Set(
  [
    'Saved draft',
    'New post',
    ...Object.values(PUBLISH_PLATFORM_LABELS).map((name) => `New ${name} post`),
  ].map((title) => title.toLowerCase()),
);

function displayTitle(title: string, caption: string | undefined, fallback: string): string {
  if (title?.trim() && !defaultTitles.has(title.trim().toLowerCase())) return title;
  return caption?.trim().split('\n', 1)[0]?.slice(0, 72) || fallback;
}

// Display rows share the card's selection id. Only the original card owns group mutations.
type LinkedGroup = { id: string; platforms: OrganicPlatformTag[] };
export type CalendarDestination = OrganicCalendarDraft & {
  sourceCard?: OrganicCalendarDraft;
  linkedGroup?: LinkedGroup;
};
export type CalendarPostedDestination = OrganicCalendarPostedContent & {
  linkedGroup?: LinkedGroup;
};

export function destinationKey(draft: CalendarDestination): string {
  return draft.sourceCard
    ? `${draft.id}::${draft.platforms[0]}::${draft.backendDraftId ?? ''}`
    : draft.id;
}

export function selectDestination(
  draft: CalendarDestination,
  select: (id: string, platform?: OrganicPlatformTag) => void,
) {
  if (draft.sourceCard) select(draft.id, draft.platforms[0]);
  else select(draft.id);
}

export function calendarDestinations(
  days: OrganicCalendarDay[],
  posts: OrganicCalendarPostedContent[],
  newPost: string,
  contentIdea: string,
  accounts?: Partial<Record<OrganicPlatformTag, CalendarPostAccount[]>>,
  publishedFallback = 'Published post',
) {
  const byDraft = new Map<string, OrganicCalendarPostedContent[]>();
  const byPost = new Map<string, OrganicCalendarPostedContent>();
  const postedContent: CalendarPostedDestination[] = posts.map((post) => {
    // The publisher can return the provider ID while the draft stores the integration UUID.
    // Never guess between two connected accounts, even if they share a display name.
    const accountId = post.integrationAccountId;
    const matches = accountId
      ? accounts?.[post.platform]?.filter(
          (account) =>
            account.integrationAccountId === accountId || account.externalAccountId === accountId,
        )
      : undefined;
    const account = matches?.length === 1 ? matches[0] : undefined;
    const integrationAccountId = account?.integrationAccountId ?? accountId;
    const accountLabel = account?.name ?? post.accountLabel;
    const generated = post.title === 'Published post' || post.title === 'TikTok post';
    const title = displayTitle(generated ? '' : post.title, post.caption, publishedFallback);
    return title === post.title &&
      accountId === integrationAccountId &&
      accountLabel === post.accountLabel
      ? post
      : { ...post, title, integrationAccountId, accountLabel };
  });

  for (const post of postedContent) {
    if (post.source === 'published_posts' && post.draftId) {
      const key = `${post.platform}:${post.draftId}`;
      const receipts = byDraft.get(key) ?? [];
      receipts.push(post);
      byDraft.set(key, receipts);
    } else if (!post.draftId && post.externalPostId) {
      byPost.set(`${post.platform}:${post.externalPostId}`, post);
    }
  }
  const linkedReceipts = new Map<OrganicCalendarPostedContent, LinkedGroup>();
  const reconciledCards = new Map<string, OrganicCalendarDraft>();
  const destinations = days.map((day) => {
    const slots = day.slots.flatMap((card): CalendarDestination[] => {
      const members = card.groupMembers ?? [];
      const rows = members.length
        ? members
        : [...new Set(card.platforms)].map((platform) => ({
            platform,
            backendDraftId: card.backendDraftId,
            accountId: card.targetAccountId,
            status: card.status,
            draft: undefined,
          }));
      // Keep a single identity even if a network has already moved to the published feed.
      const linkedGroup =
        rows.length > 1
          ? {
              id: card.groupId ?? card.id,
              platforms: [...new Set(rows.map((member) => member.platform))],
            }
          : undefined;
      const visible: CalendarDestination[] = [];
      const staleDraftIds: string[] = [];
      for (const member of rows) {
        const row = member.draft ?? card;
        const { platform, backendDraftId, status } = member;
        const postId =
          row.platform_post_id ?? (platform === 'instagram' ? row.instagram_post_id : null);
        const receipts = backendDraftId ? byDraft.get(`${platform}:${backendDraftId}`) : undefined;
        const sameAccount = member.accountId
          ? receipts?.find((post) => post.integrationAccountId === member.accountId)
          : undefined;
        // An editable row needs a durable receipt for the exact destination. An old
        // receipt must never mask a new schedule or a failed attempt.
        const receipt =
          status === 'published'
            ? (sameAccount ??
              receipts?.find((post) => !member.accountId || !post.integrationAccountId) ??
              (postId ? byPost.get(`${platform}:${postId}`) : undefined))
            : status === 'draft' && !row.publishError
              ? sameAccount
              : undefined;
        if (receipt) {
          if (status === 'draft' && backendDraftId) staleDraftIds.push(backendDraftId);
          if (linkedGroup) linkedReceipts.set(receipt, linkedGroup);
          continue;
        }

        const title =
          row.title === 'Content idea' && status === 'placeholder'
            ? contentIdea
            : displayTitle(row.title, row.captionPreview || row.creativeIdea, newPost);
        if (
          rows.length === 1 &&
          row === card &&
          title === card.title &&
          status === card.status &&
          card.platforms.length === 1 &&
          card.platforms[0] === platform
        ) {
          visible.push(card);
        } else {
          visible.push({
            ...row,
            title,
            status,
            backendDraftId,
            id: card.id,
            platforms: [platform],
            targetAccountId: member.accountId ?? undefined,
            groupMembers: undefined,
            linkedGroup,
            sourceCard: card,
          });
        }
      }
      if (staleDraftIds.length) {
        const reconciled = markPublished(card, new Set(staleDraftIds));
        reconciledCards.set(card.id, reconciled);
        return visible.map((entry) => ({ ...entry, sourceCard: reconciled }));
      }
      return rows.length ? visible : [card];
    });
    return slots.length === day.slots.length && slots.every((slot, i) => slot === day.slots[i])
      ? day
      : { ...day, slots };
  });
  return {
    days: destinations,
    postedContent: linkedReceipts.size
      ? postedContent.map((post) => {
          const linkedGroup = linkedReceipts.get(post);
          return linkedGroup ? { ...post, linkedGroup } : post;
        })
      : postedContent,
    reconciledCards,
  };
}
