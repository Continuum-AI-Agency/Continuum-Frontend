'use client';

import { useTranslations } from 'next-intl';
import { Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import type { PostsOutcome } from './postsOutcome';

const STATUS = {
  making: 'xpFlowMaking',
  reviewable: 'xpFlowReview',
  incomplete: 'xpFlowIncomplete',
  slow: 'xpFlowSlow',
} as const satisfies Record<PostsOutcome, string>;

export type FlowActionsProps = {
  /** Null before any posts were asked for. */
  posts: { outcome: PostsOutcome; loaded: number; total: number } | null;
  /** Nothing can be made for them right now, so they may go on without posts. */
  canSkipPosts: boolean;
  /** Set while they look back at their details: takes them to the photos again. */
  onChoosePhotos?: () => void;
  /** Takes the place of what we would say otherwise. */
  notice: string | null;
  /** On its way into the product. */
  entering: boolean;
  disabled: boolean;
  planRequired: boolean;
  onSeePosts: () => void;
  onEnter: () => void;
};

/** Whether there is anything to say or press here. Without it the bar is left out. */
export const hasFlowActions = ({
  posts,
  canSkipPosts,
  onChoosePhotos,
  notice,
  entering,
}: Pick<FlowActionsProps, 'posts' | 'canSkipPosts' | 'onChoosePhotos' | 'notice' | 'entering'>) =>
  Boolean(posts || canSkipPosts || onChoosePhotos || notice || entering);

/** What to do next, at the bottom of the workspace. Going in is always the customer's own press. */
export function FlowActions({
  posts,
  canSkipPosts,
  onChoosePhotos,
  notice,
  entering,
  disabled,
  planRequired,
  onSeePosts,
  onEnter,
}: FlowActionsProps) {
  const t = useTranslations('onboarding');
  const reviewable = posts?.outcome === 'reviewable';
  const missing = posts?.outcome === 'incomplete' || posts?.outcome === 'slow';
  const status =
    notice ??
    (posts?.outcome === 'making' && !posts.loaded
      ? t('xpWaitingForPost')
      : posts
        ? t(STATUS[posts.outcome], { ready: posts.loaded, total: posts.total })
        : null);
  const label = entering
    ? t('xpFinishing')
    : posts && !missing
      ? t(planRequired ? 'xpNextPlan' : 'xpLooksGood')
      : t(posts && posts.loaded > 0 ? 'xpFlowContinueReady' : 'xpFlowContinueWithout');

  return (
    <div className="w-full space-y-2">
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {status}
      </p>
      {posts && posts.loaded > 0 ? (
        <Button variant="outline" className="w-full lg:hidden" onClick={onSeePosts}>
          {t('xpFlowSeePosts')}
        </Button>
      ) : null}
      {onChoosePhotos ? (
        <Button size="lg" className="h-[44px] w-full" onClick={onChoosePhotos}>
          {t('xpFlowChoosePhotos')}
        </Button>
      ) : null}
      {(posts && posts.outcome !== 'making') || canSkipPosts || entering ? (
        <Button
          size="lg"
          variant={reviewable || entering || (posts && !missing) ? 'default' : 'outline'}
          className={
            reviewable
              ? 'h-auto min-h-11 w-full rounded-full bg-orange-500 text-black hover:bg-orange-400'
              : 'h-auto min-h-11 w-full whitespace-normal'
          }
          disabled={disabled || entering}
          aria-busy={entering}
          onClick={onEnter}
        >
          {entering ? (
            <Spinner className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          ) : null}
          {label}
        </Button>
      ) : null}
    </div>
  );
}
