'use client';

import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { Plug, Plus } from '@/components/icons';
import type { PlatformKey } from '@/components/onboarding/platforms';
import {
  IntegrationSwitcher,
  type IntegrationSwitcherData,
  type IntegrationSwitcherItemStatus,
  type IntegrationSwitcherTab,
} from '@/components/shadcn-studio/card/integration-switcher';
import { Button } from '@/components/ui/button';
import { formatGoogleCustomerId } from '@/lib/integrations/assetLabel';
import { integrationTabKey } from '@/lib/integrations/platform';
import type {
  ProviderReconnectPrompt,
  UserIntegrationSummary,
} from '@/lib/integrations/userIntegrations';
import { PLATFORM_ICONS, PLATFORM_LABELS } from '../shell/platformIcons';
import { ConnectProviderPopover } from './ConnectProviderPopover';

type UserConnectionsSwitcherProps = {
  integrations: UserIntegrationSummary;
  reconnectPrompts?: ProviderReconnectPrompt[];
  figmaAccounts?: string[];
};

function statusFor(status: string | null): IntegrationSwitcherItemStatus {
  return status && status.toLowerCase() === 'active' ? 'checked' : 'copy';
}

export function UserConnectionsSwitcher({
  integrations,
  reconnectPrompts,
  figmaAccounts,
}: UserConnectionsSwitcherProps) {
  const tUi = useTranslations('settings');

  const { tabs, data, hasAny } = useMemo(() => {
    const tabs: IntegrationSwitcherTab[] = [];
    const data: IntegrationSwitcherData = {};

    (Object.keys(integrations) as PlatformKey[]).forEach((platformKey) => {
      for (const account of integrations[platformKey]?.accounts ?? []) {
        const tabKey = integrationTabKey(platformKey, account.type);
        if (!data[tabKey]) {
          data[tabKey] = [];
          tabs.push({
            id: tabKey,
            name: PLATFORM_LABELS[tabKey] ?? tabKey,
            icon: PLATFORM_ICONS[tabKey] ?? Plug,
          });
        }
        const externalId = account.externalAccountId;
        // The row already prints the external id in its own column, so a name
        // that fell back to that id would render twice. Google Ads customers
        // arrive unnamed whenever Google refuses the descriptive_name lookup.
        const isFallbackName =
          !account.name ||
          (!!externalId &&
            (account.name === externalId || account.name === formatGoogleCustomerId(externalId)));
        data[tabKey].push({
          id: account.id,
          code: externalId
            ? platformKey === 'googleAds'
              ? formatGoogleCustomerId(externalId)
              : externalId
            : account.id.slice(0, 6),
          title: isFallbackName ? tUi('m_5c0de372dc') : account.name,
          icon: PLATFORM_ICONS[tabKey] ?? Plug,
          status: statusFor(account.status),
        });
      }
    });

    return { tabs, data, hasAny: tabs.length > 0 };
  }, [integrations, tUi]);

  if (!hasAny) {
    return (
      <div className="rounded-lg border border-dashed border-border/60 bg-muted/10 px-5 py-10 text-center">
        <Plug className="mx-auto mb-2 h-5 w-5 text-muted-foreground" aria-hidden />
        <p className="text-sm font-medium text-foreground">{tUi('m_5bb01e9014')}</p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">{tUi('m_d3a7a37e33')}</p>
        <div className="mt-4 inline-block">
          <ConnectProviderPopover
            integrations={integrations}
            reconnectPrompts={reconnectPrompts}
            figmaAccounts={figmaAccounts}
          >
            <Button variant="outline" size="sm" className="gap-2">
              <Plus className="h-3.5 w-3.5" />
              {tUi('m_6967f288ad')}
            </Button>
          </ConnectProviderPopover>
        </div>
      </div>
    );
  }

  return (
    <IntegrationSwitcher
      integrations={tabs}
      data={data}
      className="max-w-none"
      tabBarTrailing={
        <ConnectProviderPopover
          integrations={integrations}
          reconnectPrompts={reconnectPrompts}
          figmaAccounts={figmaAccounts}
        />
      }
    />
  );
}
