import { Clapperboard, GalleryHorizontalEnd, PencilLine, Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';

import type { CreatePostOptions } from './planner-platforms';

// Single source of truth for every calendar create-post surface. The "+" dropdown
// (AddPostMenu) and the day-cell right-click menu (AddPostContextMenu) both render
// these actions, so the two entry points can never drift apart.

export type AddPostAction = {
  id: string;
  labelKey: 'add_post' | 'add_carousel' | 'add_reel' | 'add_with_ai';
  hintKey: 'add_post_hint' | 'add_carousel_hint' | 'add_reel_hint' | 'add_with_ai_hint';
  Icon: typeof PencilLine;
  options: Pick<CreatePostOptions, 'status' | 'mode' | 'format'>;
};

export const MANUAL_ADD_POST_ACTIONS: ReadonlyArray<AddPostAction> = [
  {
    id: 'manual-post',
    labelKey: 'add_post',
    hintKey: 'add_post_hint',
    Icon: PencilLine,
    options: { status: 'draft', mode: 'manual', format: 'Post' },
  },
  {
    id: 'manual-carousel',
    labelKey: 'add_carousel',
    hintKey: 'add_carousel_hint',
    Icon: GalleryHorizontalEnd,
    options: { status: 'draft', mode: 'manual', format: 'Carousel' },
  },
  {
    id: 'manual-reel',
    labelKey: 'add_reel',
    hintKey: 'add_reel_hint',
    Icon: Clapperboard,
    options: { status: 'draft', mode: 'manual', format: 'Reel' },
  },
];

// The one-shot seeding path: opens AiPostComposer preset with the target day and
// platform, which submits to POST /api/organic/agent/posts/one-shot.
export const AI_ONE_SHOT_ACTION: AddPostAction = {
  id: 'ai-one-shot',
  labelKey: 'add_with_ai',
  hintKey: 'add_with_ai_hint',
  Icon: Sparkles,
  options: { status: 'placeholder', mode: 'ai' },
};

export function AddPostActionBody({ action }: { action: AddPostAction }) {
  const uiText = useTranslations('organic');
  return (
    <div className="flex items-center gap-2">
      <action.Icon className="size-4 shrink-0" />
      <div className="flex flex-col">
        <span className="text-sm font-medium">{uiText(action.labelKey)}</span>
        <span className="text-xs text-muted-foreground">{uiText(action.hintKey)}</span>
      </div>
    </div>
  );
}
