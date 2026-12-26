'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { hasWebGpuAdapter } from '@/StudioCanvas/utils/splice/renderLanes';

export function ReducedPreviewNotice() {
  const t = useTranslations('studio');
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    void hasWebGpuAdapter().then((available) => {
      if (active) setReduced(!available);
    });
    return () => {
      active = false;
    };
  }, []);
  return reduced ? (
    <span
      role="status"
      className="block max-w-52 truncate text-xs text-amber-600"
      title={t('reducedMode')}
    >
      {t('reducedMode')}
    </span>
  ) : null;
}
