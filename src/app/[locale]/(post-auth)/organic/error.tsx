'use client';

import { useTranslations } from 'next-intl';
import { RouteErrorFallback, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function OrganicError(props: RouteErrorProps) {
  const uiText = useTranslations('organic');
  return (
    <RouteErrorFallback
      {...props}
      route="/organic"
      title={uiText('something_went_wrong_ab827e3')}
      body={uiText('the_organic_planner_encountered_an_error_your_3299901')}
      retryLabel={uiText('try_again_d8b8392')}
    />
  );
}
