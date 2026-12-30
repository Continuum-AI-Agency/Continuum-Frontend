'use client';

import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  createMagicLinkAction,
  revokeInviteAction,
} from '@/app/[locale]/(post-auth)/settings/actions';
import { CopyButton } from '@/components/arc/copy-button/copy-button';
import { Check, ChevronDown, Spinner, X } from '@/components/icons';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import type { BrandInvite, BrandRole } from '@/lib/onboarding/state';
import { trackOnboardingEvent } from '@/lib/onboarding/telemetry';

type AssignableRole = Exclude<BrandRole, 'owner'>;

const ASSIGNABLE_ROLES: AssignableRole[] = ['admin', 'operator', 'viewer'];

const ROLE_LABEL = {
  admin: 'roleAdmin',
  operator: 'roleOperator',
  viewer: 'roleViewer',
} as const;

const ROLE_BLURB = {
  admin: 'roleAdminBlurb',
  operator: 'roleOperatorBlurb',
  viewer: 'roleViewerBlurb',
} as const;

const ENTER_EASE = [0.16, 1, 0.3, 1] as const;

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

const chipVariants = {
  hidden: { opacity: 0, y: 6, scale: 0.96 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.24, ease: ENTER_EASE } },
  exit: { opacity: 0, y: -4, scale: 0.96, transition: { duration: 0.16, ease: ENTER_EASE } },
};

export function TeamInviteSection() {
  const uiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  const settings = useTranslations('settings');

  const { brandId, state, updateState } = useOnboarding();
  const { show } = useToast();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AssignableRole>('operator');
  const [submitting, setSubmitting] = useState(false);
  const [manual, setManual] = useState<{ email: string; link: string; id: string | null } | null>(
    null,
  );
  const [rolesOpen, setRolesOpen] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  const sentInvites: BrandInvite[] = state.invites ?? [];

  const trimmed = email.trim();
  const emailValid = trimmed.length > 0 && isValidEmail(trimmed);

  const handleInvite = async () => {
    if (!emailValid) {
      show({
        title: tUi('m_899a38bce7'),
        description: tUi('m_d2306dd897'),
        variant: 'error',
      });
      return;
    }
    setSent(null);
    setSubmitting(true);
    try {
      const result = await createMagicLinkAction(brandId, trimmed, role);
      trackOnboardingEvent('onboarding_member_invited', {
        role,
        email_sent: result.emailSent,
        existing_user: result.existingUser ?? false,
      });

      setManual(
        result.emailSent ? null : { email: trimmed, link: result.link, id: result.inviteId },
      );
      if (result.inviteId) {
        const nextInvite: BrandInvite = {
          id: result.inviteId,
          email: trimmed,
          role,
          token: result.link.split('/').pop() ?? result.inviteId,
          createdAt: new Date().toISOString(),
          expiresAt: null,
        };
        await updateState({
          invites: [...sentInvites.filter((existing) => existing.id !== nextInvite.id), nextInvite],
        });
      }

      show({
        title: result.emailSent ? tUi('m_c484ac0615') : tUi('m_a61d183183'),
        description: result.emailSent
          ? tUi('m_ec3ceea70c', { v0: String(trimmed) })
          : tUi('m_87f928cc60', { v0: String(trimmed) }),
        variant: 'success',
      });
      if (result.emailSent) setSent(trimmed);
      setEmail('');
      setRolesOpen(false);
    } catch (error) {
      show({
        title: tUi('m_af1411ca3f'),
        description: error instanceof Error ? uiErrorMessage(error) : tUi('m_83a6fd7b78'),
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // The button says "Revoke invite" and used to only drop the row from local
  // onboarding state — the invite stayed live and redeemable. Revoke for real,
  // then reflect it.
  const handleRemove = async (inviteId: string) => {
    try {
      await revokeInviteAction(brandId, inviteId);
    } catch (error) {
      show({
        title: tUi('m_8fc7bb4a12'),
        description: error instanceof Error ? uiErrorMessage(error) : tUi('m_83a6fd7b78'),
        variant: 'error',
      });
      return;
    }
    setManual((current) => (current?.id === inviteId ? null : current));
    const next = sentInvites.filter((invite) => invite.id !== inviteId);
    await updateState({ invites: next });
  };

  return (
    <MotionConfig reducedMotion="user">
      <section aria-label={tUi('m_722fe78c34')} className="space-y-4 text-foreground">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!submitting) void handleInvite();
          }}
        >
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Label htmlFor="onboarding-invite-email" className="sr-only">
                {tUi('m_84add5b295')}
              </Label>
              <Input
                id="onboarding-invite-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={tUi('m_5fd1aa6c8d')}
                disabled={submitting}
                className="h-10"
              />
            </div>
            <Button type="submit" disabled={submitting || !emailValid} className="h-10 shrink-0">
              {submitting ? <Spinner className="size-4 motion-safe:animate-spin" /> : null}
              {submitting ? tUi('m_6da2dfbf47') : tUi('m_11a4b1afe5')}
            </Button>
          </div>
          <button
            type="button"
            aria-expanded={rolesOpen}
            aria-controls="onboarding-invite-roles"
            onClick={() => setRolesOpen(!rolesOpen)}
            className="flex min-h-9 items-center gap-2 rounded-sm text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:text-foreground"
          >
            {tUi('m_c3f104d136')} · {tUi(ROLE_LABEL[role])}
            <motion.span animate={{ rotate: rolesOpen ? 180 : 0 }} transition={{ duration: 0.18 }}>
              <ChevronDown className="size-4" />
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {rolesOpen && (
              <motion.div
                id="onboarding-invite-roles"
                initial={reduceMotion ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: reduceMotion ? 0 : 0.2, ease: ENTER_EASE }}
                className="overflow-hidden"
              >
                <fieldset aria-label={tUi('m_c3f104d136')} className="grid gap-1">
                  {ASSIGNABLE_ROLES.map((option) => (
                    <label
                      key={option}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-muted"
                    >
                      <input
                        type="radio"
                        name="onboarding-invite-role"
                        checked={role === option}
                        onChange={() => setRole(option)}
                        disabled={submitting}
                        className="accent-primary"
                      />
                      <span className="text-sm font-medium">{tUi(ROLE_LABEL[option])}</span>
                      <span className="text-xs text-muted-foreground">
                        {tUi(ROLE_BLURB[option])}
                      </span>
                    </label>
                  ))}
                </fieldset>
              </motion.div>
            )}
          </AnimatePresence>
        </form>
        {sent && (
          <motion.p
            role="status"
            initial={reduceMotion ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18 }}
            className="flex items-center gap-2 text-sm text-muted-foreground"
          >
            <Check className="size-4 shrink-0" aria-hidden />
            {tUi('m_ec3ceea70c', { v0: sent })}
          </motion.p>
        )}
        {manual && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="min-w-0 break-words">{tUi('m_87f928cc60', { v0: manual.email })}</span>
            <CopyButton
              value={manual.link}
              label={tCommon('m_2f84eea5d4')}
              copiedLabel={settings('m_8e3df45a49')}
              failedLabel={tCommon('failed_031a8f0')}
            />
          </div>
        )}
        <AnimatePresence initial={false}>
          {sentInvites.length > 0 && (
            <motion.ul layout className="space-y-2">
              {sentInvites.map((invite) => {
                const inviteRole = invite.role as AssignableRole;
                return (
                  <motion.li
                    key={invite.id}
                    layout
                    variants={chipVariants}
                    initial={reduceMotion ? false : 'hidden'}
                    animate="visible"
                    exit="exit"
                    className="flex items-center gap-2 border-b border-border py-1.5"
                  >
                    <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 break-all text-sm">{invite.email}</span>
                    <span className="text-xs text-muted-foreground">
                      {Object.hasOwn(ROLE_LABEL, inviteRole)
                        ? tUi(ROLE_LABEL[inviteRole])
                        : invite.role}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => void handleRemove(invite.id)}
                      aria-label={`${tUi('m_bdc5453b5c')}: ${invite.email}`}
                    >
                      <X className="size-4" />
                    </Button>
                  </motion.li>
                );
              })}
            </motion.ul>
          )}
        </AnimatePresence>
      </section>
    </MotionConfig>
  );
}
