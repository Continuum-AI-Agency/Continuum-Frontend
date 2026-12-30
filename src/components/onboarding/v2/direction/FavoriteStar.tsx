import { Star } from '@/components/icons';
import { cn } from '@/lib/utils';

export const FavoriteStar = ({ active }: { active: boolean }) => (
  <Star aria-hidden="true" className={cn('size-4', active && 'fill-current')} />
);
