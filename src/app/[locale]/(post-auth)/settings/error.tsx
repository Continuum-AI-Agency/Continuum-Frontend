'use client';

import { useTranslations } from 'next-intl';
import { RouteErrorFallback, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function SettingsError(props: RouteErrorProps) {
  const tUi = useTranslations('settings');
  return (
    <RouteErrorFallback
      {...props}
      route="/settings"
      title={tUi('m_8d886c0ba6')}
      body={tUi('m_3fc05c9051')}
      retryLabel={tUi('m_042c862e44')}
    />
  );
}
