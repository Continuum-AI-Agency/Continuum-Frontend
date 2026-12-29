import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

/** Stays on screen while a lens hides posts, so an empty calendar is never read as lost work. */
export function HiddenPostsNotice({ count, onShowAll }: { count: number; onShowAll: () => void }) {
  const uiText = useTranslations('organic');
  if (count <= 0) return null;
  return (
    <div
      role="status"
      data-testid="planner-hidden-posts"
      className="mt-2 flex items-center justify-between gap-2 rounded-md border border-border bg-muted/35 px-2.5 py-1.5 text-xs text-foreground"
    >
      <span>{uiText('hiddenPosts.notice', { count })}</span>
      <Button type="button" size="xs" variant="outline" onClick={onShowAll}>
        {uiText('hiddenPosts.showAll')}
      </Button>
    </div>
  );
}
