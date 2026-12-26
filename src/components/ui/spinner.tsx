import { useTranslations } from 'next-intl';
import { Spinner as Loader2Icon } from '@/components/icons';

import { cn } from '@/lib/utils';

function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
  const uiText = useTranslations('common');
  return (
    <Loader2Icon
      role="status"
      aria-label={uiText('loading_dc38088')}
      className={cn('size-4 animate-spin', className)}
      {...props}
    />
  );
}

export { Spinner };
