'use client';

import { useTranslations } from 'next-intl';
import { RouteErrorFallback, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function LibraryError(props: RouteErrorProps) {
  const tUi = useTranslations('library');
  return (
    <RouteErrorFallback
      {...props}
      route="/library"
      title={tUi('libraryErrorTitle')}
      body={tUi('libraryErrorBody')}
      retryLabel={tUi('retry_942087cc')}
    />
  );
}
