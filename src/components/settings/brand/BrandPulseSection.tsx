'use client';

import { useRouter } from 'next/navigation';

import { useTranslations } from 'next-intl';
import { Fragment, useTransition } from 'react';
import {
  setPulseRecipientAction,
  updatePulseOptInAction,
} from '@/app/[locale]/(post-auth)/settings/actions';
import { SendPulseButton } from '@/components/dashboard/SendPulseButton';
import { Pill } from '@/components/kibo-ui/pill';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { formatMemberEmail } from '@/lib/brands/memberDisplay';
import type { PulseRecipient } from '@/lib/brands/pulseRecipients';
import { trackSettingsChange } from '@/lib/settings/telemetry';

type BrandPulseSectionProps = {
  brandId: string;
  optIn: boolean;
  recipients: PulseRecipient[];
  ownerUserId: string | null;
  canEdit: boolean;
};

export function BrandPulseSection({
  brandId,
  optIn,
  recipients,
  ownerUserId,
  canEdit,
}: BrandPulseSectionProps) {
  const uiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('settings');

  const roleLabels: Record<string, string> = {
    owner: tUi('roleOwner'),
    admin: tUi('roleAdmin'),
    operator: tUi('roleOperator'),
    viewer: tUi('roleViewer'),
  };

  const router = useRouter();
  const { show } = useToast();
  const [isPending, startTransition] = useTransition();

  const handleOptIn = (next: boolean) => {
    startTransition(async () => {
      try {
        await updatePulseOptInAction(brandId, next);
        trackSettingsChange('pulse_changed', { field: 'opt_in' });
        show({
          title: next ? tUi('m_abb39b646a') : tUi('m_da4e737298'),
          description: next ? tUi('m_e50a976e14') : tUi('m_8239715cd0'),
          variant: 'success',
        });
        router.refresh();
      } catch (error) {
        show({
          title: tUi('m_ebc8eff192'),
          description: error instanceof Error ? uiErrorMessage(error) : tUi('m_3716d64264'),
          variant: 'error',
        });
      }
    });
  };

  const handleRecipient = (userId: string, email: string | null, next: boolean) => {
    startTransition(async () => {
      try {
        await setPulseRecipientAction(brandId, userId, next);
        trackSettingsChange('pulse_changed', { field: 'recipient' });
        show({
          title: next ? tUi('m_a938ff0b2b') : tUi('m_36b9490412'),
          description: tUi(next ? 'pulseRecipientAdded' : 'pulseRecipientRemoved', {
            recipient: formatMemberEmail(email),
          }),
          variant: 'success',
        });
        router.refresh();
      } catch (error) {
        show({
          title: tUi('m_246c0d3b8b'),
          description: error instanceof Error ? uiErrorMessage(error) : tUi('m_3716d64264'),
          variant: 'error',
        });
      }
    });
  };

  return (
    <div className="space-y-4">
      <Item variant="outline">
        <ItemContent>
          <ItemTitle>{tUi('m_a90b2b59f2')}</ItemTitle>
          <ItemDescription>{tUi('m_00c1ac8dfd')}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <Switch
            checked={optIn}
            disabled={!canEdit || isPending}
            onCheckedChange={handleOptIn}
            aria-label={tUi('m_a90b2b59f2')}
          />
        </ItemActions>
      </Item>

      <div className={optIn ? undefined : 'pointer-events-none opacity-50'}>
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">{tUi('m_12bd59381e')}</p>
          {canEdit ? <SendPulseButton brandId={brandId} /> : null}
        </div>
        <ItemGroup className="gap-0 rounded-lg border">
          {recipients.map((member, index) => {
            const isOwner = ownerUserId ? member.userId === ownerUserId : member.role === 'owner';
            const checked = isOwner || member.receivesEmailReport;
            const email = formatMemberEmail(member.email);
            return (
              <Fragment key={member.userId}>
                {index > 0 ? <ItemSeparator className="my-0" /> : null}
                <Item>
                  <ItemContent className="min-w-0">
                    <ItemTitle className="w-full min-w-0">
                      <span className="truncate">{email}</span>
                      <Pill>{roleLabels[member.role] ?? tUi('roleUnknown')}</Pill>
                      {isOwner ? <Pill variant="muted">{tUi('m_6656018ac9')}</Pill> : null}
                    </ItemTitle>
                  </ItemContent>
                  <ItemActions>
                    <Switch
                      checked={checked}
                      disabled={!canEdit || isOwner || isPending}
                      onCheckedChange={(next) => handleRecipient(member.userId, member.email, next)}
                      aria-label={email}
                    />
                  </ItemActions>
                </Item>
              </Fragment>
            );
          })}
        </ItemGroup>
      </div>
    </div>
  );
}
