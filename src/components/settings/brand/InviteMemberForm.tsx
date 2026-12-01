'use client';

// Inviting is how a brand gains members, so the form sits at the top of the Members card;
// the ledger of sent invites stays in its own card below.

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';
import { createMagicLinkAction } from '@/app/[locale]/(post-auth)/settings/actions';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/ToastProvider';
import { Textarea } from '@/components/ui/textarea';
import { useUiErrorMessage } from '@/i18n/errors';
import { trackSettingsChange } from '@/lib/settings/telemetry';

const ROLE_LABEL = { admin: 'roleAdmin', operator: 'roleOperator', viewer: 'roleViewer' } as const;
type InviteRole = keyof typeof ROLE_LABEL;
const INVITE_ROLES = Object.keys(ROLE_LABEL) as InviteRole[];

export function InviteMemberForm() {
  const tUi = useTranslations('settings');
  const uiErrorMessage = useUiErrorMessage();
  const router = useRouter();
  const { show } = useToast();
  const { activeBrandId } = useActiveBrandContext();
  const id = useId();
  const [isPending, startTransition] = useTransition();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InviteRole>('operator');
  const [link, setLink] = useState<string | null>(null);

  const invite = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      show({ title: tUi('m_887c8dbb94'), description: tUi('m_aff96da74c'), variant: 'error' });
      return;
    }
    startTransition(async () => {
      try {
        const result = await createMagicLinkAction(activeBrandId, trimmed, role);
        setLink(result.link);
        setEmail('');
        trackSettingsChange('invite_sent', { role, email_sent: result.emailSent });
        if (result.warning) {
          show({ title: tUi('m_20cfec91c6'), description: result.warning, variant: 'warning' });
        } else if (result.emailSent) {
          show({
            title: result.resent ? tUi('m_93e7e9c2ca') : tUi('m_8f84cd2826'),
            description: tUi('m_b0d5fb7060', { v0: trimmed }),
            variant: 'success',
          });
        } else {
          show({
            title: tUi('m_20cfec91c6'),
            description: tUi('m_81e47dbef8'),
            variant: 'warning',
          });
        }
        router.refresh();
      } catch (error) {
        show({
          title: tUi('m_2e82bbd534'),
          description: error instanceof Error ? uiErrorMessage(error) : tUi('m_b4a564578a'),
          variant: 'error',
        });
      }
    });
  };

  return (
    <form onSubmit={invite} className="flex flex-col gap-3">
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto]">
        <Field>
          <FieldLabel htmlFor={`${id}-email`}>{tUi('m_84add5b295')}</FieldLabel>
          <Input
            id={`${id}-email`}
            type="email"
            autoComplete="off"
            placeholder={tUi('m_f0d0fed59a')}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel id={`${id}-role`}>{tUi('m_c3f104d136')}</FieldLabel>
          <Select value={role} onValueChange={(value) => setRole(value as InviteRole)}>
            <SelectTrigger aria-labelledby={`${id}-role`}>
              <SelectValue
                items={Object.fromEntries(INVITE_ROLES.map((r) => [r, tUi(ROLE_LABEL[r])]))}
              />
            </SelectTrigger>
            <SelectContent>
              {INVITE_ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {tUi(ROLE_LABEL[r])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Button type="submit" disabled={isPending}>
          {tUi('inviteSend')}
        </Button>
      </div>
      {link ? (
        <div className="flex flex-col gap-2">
          <Alert className="border-success/30 bg-success/10">
            <AlertDescription className="text-success">{tUi('m_bf6c953972')}</AlertDescription>
          </Alert>
          <Textarea readOnly value={link} className="font-mono text-sm" />
        </div>
      ) : null}
    </form>
  );
}
