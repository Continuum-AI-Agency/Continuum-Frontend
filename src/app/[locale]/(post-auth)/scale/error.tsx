'use client';

import { useTranslations } from 'next-intl';
import { RouteErrorFallback, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function PaidMediaError(props: RouteErrorProps) {
  const uiText = useTranslations('scale');
  return (
    <RouteErrorFallback
      {...props}
      route="/scale"
      title={uiText('something_went_wrong_ab827e3')}
      body={uiText('the_paid_media_dashboard_encountered_an_error_3dc780a')}
      retryLabel={uiText('try_again_d8b8392')}
    />
  );
}
