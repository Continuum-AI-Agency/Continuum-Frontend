'use client';

import { useTranslations } from 'next-intl';
import { RouteErrorFallback, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function PrimitivesError(props: RouteErrorProps) {
  const uiText = useTranslations('common');
  return (
    <RouteErrorFallback
      {...props}
      route="/primitives"
      title={uiText('something_went_wrong_ab827e3')}
      body={uiText('primitives_encountered_an_error_your_data_is__5a1d592')}
      retryLabel={uiText('try_again_d8b8392')}
    />
  );
}
