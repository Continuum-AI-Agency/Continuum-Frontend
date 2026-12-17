import { useTranslations } from 'next-intl';
import {
  Clapperboard,
  GalleryHorizontalEnd,
  type IconComponent,
  PencilLine,
  Sparkles,
} from '@/components/icons';

import type { CreatePostOptions } from './planner-platforms';

// Single source of truth for every calendar create-post surface. The "+" dropdown
// (AddPostMenu) and the day-cell right-click menu (AddPostContextMenu) both render
// these actions, so the two entry points can never drift apart.

// `copy` selects the action's label and hint in the `organic` catalog
// (addPostActionLabel / addPostActionHint).
export type AddPostAction = {
  id: string;
  copy: 'manual_post' | 'manual_carousel' | 'manual_reel' | 'ai_one_shot';
  Icon: IconComponent;
  options: Pick<CreatePostOptions, 'status' | 'mode' | 'format'>;
};

export const MANUAL_ADD_POST_ACTIONS: ReadonlyArray<AddPostAction> = [
  {
    id: 'manual-post',
    copy: 'manual_post',
    Icon: PencilLine,
    options: { status: 'draft', mode: 'manual', format: 'Post' },
  },
  {
    id: 'manual-carousel',
    copy: 'manual_carousel',
    Icon: GalleryHorizontalEnd,
    options: { status: 'draft', mode: 'manual', format: 'Carousel' },
  },
  {
    id: 'manual-reel',
    copy: 'manual_reel',
    Icon: Clapperboard,
    options: { status: 'draft', mode: 'manual', format: 'Reel' },
  },
];

// The one-shot seeding path: opens AiPostComposer preset with the target day and
// platform, which submits to POST /api/organic/agent/posts/one-shot.
export const AI_ONE_SHOT_ACTION: AddPostAction = {
  id: 'ai-one-shot',
  copy: 'ai_one_shot',
  Icon: Sparkles,
  options: { status: 'placeholder', mode: 'ai' },
};

export function AddPostActionBody({ action }: { action: AddPostAction }) {
  const uiText = useTranslations('organic');
  return (
    <div className="flex items-center gap-2">
      <action.Icon className="size-4 shrink-0" />
      <div className="flex flex-col">
        <span className="text-sm font-medium">
          {uiText('addPostActionLabel', { action: action.copy })}
        </span>
        <span className="text-xs text-muted-foreground">
          {uiText('addPostActionHint', { action: action.copy })}
        </span>
      </div>
    </div>
  );
}
