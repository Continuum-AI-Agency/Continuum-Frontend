'use client';

// Share one of your own connections with the brand whose card you are on, without leaving it.
// The grant RPC takes owners and admins of the brand, sharing a connection they own.

import { Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';
import { grantIntegrationToBrandAction } from '@/app/[locale]/(post-auth)/settings/integrations/actions';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { useRouter } from '@/i18n/navigation';
import { trackSettingsChange } from '@/lib/settings/telemetry';

type ShareWithThisBrandProps = {
  brandProfileId: string;
  connections: { id: string; label: string }[];
};

export function ShareWithThisBrand({ brandProfileId, connections }: ShareWithThisBrandProps) {
  const tUi = useTranslations('settings');
  const uiErrorMessage = useUiErrorMessage();
  const router = useRouter();
  const { show } = useToast();
  const id = useId();
  const [picked, setPicked] = useState(connections[0]?.id ?? '');
  const [isPending, startTransition] = useTransition();

  const share = () =>
    startTransition(async () => {
      try {
        await grantIntegrationToBrandAction(brandProfileId, picked);
        trackSettingsChange('connection_shared', { brands: 1 });
        show({ title: tUi('m_2c5e9cb9eb'), variant: 'success' });
        router.refresh();
      } catch (error) {
        show({
          title: tUi('grantsShareFailed'),
          description: uiErrorMessage(error),
          variant: 'error',
        });
      }
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span id={`${id}-label`} className="sr-only">
        {tUi('grantsPickConnection')}
      </span>
      <Select value={picked} onValueChange={(value) => setPicked(String(value))}>
        <SelectTrigger size="sm" className="w-56" aria-labelledby={`${id}-label`}>
          <SelectValue
            items={Object.fromEntries(
              connections.map((connection) => [connection.id, connection.label]),
            )}
          />
        </SelectTrigger>
        <SelectContent>
          {connections.map((connection) => (
            <SelectItem key={connection.id} value={connection.id}>
              {connection.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button size="sm" variant="outline" onClick={share} disabled={!picked || isPending}>
        <Share2 className="size-4" aria-hidden />
        {tUi('grantsShareWithBrand')}
      </Button>
    </div>
  );
}
