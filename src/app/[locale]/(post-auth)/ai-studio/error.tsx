'use client';

import { useTranslations } from 'next-intl';
import { RouteErrorFallback, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function AIStudioError(props: RouteErrorProps) {
  const translateUi = useTranslations('studio');
  return (
    <RouteErrorFallback
      {...props}
      route="/ai-studio"
      title={translateUi('something_went_wrong_ab827e3f')}
      body={translateUi('ai_studio_encountered_an_error_your_fd5e3927')}
      retryLabel={translateUi('try_again_d8b8392e')}
    />
  );
}
