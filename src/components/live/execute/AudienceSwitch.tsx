'use client';

// Bar 2's "Vista agencia | Vista cliente" while Ejecutar is open (the mockup's `.seg`): the client
// view hides what is internal to the agency and puts the client's side first. It rides in bar 2 on
// every Live page, so its words are the app's messages (not Ejecutar's copy, which is the tab
// body's chunk).

import { useTranslations } from 'next-intl';
import { Building2, UserRound } from '@/components/icons';
import type { Audience } from './model';
import { EX_SEG, exSegButton } from './styles';

export function AudienceSwitch({
  audience,
  onChange,
}: {
  audience: Audience;
  onChange: (audience: Audience) => void;
}) {
  const t = useTranslations('dashboard');
  const options = [
    { value: 'agency' as const, Icon: Building2, label: t('live_topbar_execute_agency') },
    { value: 'client' as const, Icon: UserRound, label: t('live_topbar_execute_client') },
  ];
  return (
    // biome-ignore lint/a11y/useSemanticElements: two pressed buttons, as the mockup's switch
    <div
      className={EX_SEG}
      role="group"
      aria-label={t('live_topbar_execute_view')}
      data-testid="execute-audience"
    >
      {options.map(({ value, Icon, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={audience === value}
          className={exSegButton(audience === value)}
          onClick={() => onChange(value)}
          data-testid={`execute-audience-${value}`}
        >
          <Icon aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
