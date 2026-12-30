'use client';

// Connecting accounts is optional, and offered from the first screen on.

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, Files, Package, Plug } from '@/components/icons';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';
import { useBrandAssignedAccountIds } from '@/hooks/useBrandAssignedAccountIds';
import { detectIntakeKind } from '@/lib/onboarding/detectIntakeKind';
import { starterReferencesQueryKey } from '@/lib/onboarding/starterDirection';
import type { OnboardingState } from '@/lib/onboarding/state';
import { IntegrationsScreen } from './IntegrationsScreen';

import { MATERIAL_REVEAL } from './materialSheet';

const icons = { accounts: Plug, files: Files, products: Package };

export function MaterialRow({
  kind,
  label,
  detail,
  open,
  onOpen,
  children,
  keepMounted = false,
}: {
  kind: keyof typeof icons;
  label: string;
  detail: string;
  open: boolean;
  onOpen: () => void;
  children: ReactNode;
  keepMounted?: boolean;
}) {
  const Icon = icons[kind];
  const id = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onOpen}
        className="group flex min-h-11 w-full items-center gap-2 py-2 text-left text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon
          className="size-4 shrink-0 text-muted-foreground motion-safe:transition-colors group-hover:text-foreground"
          aria-hidden
        />
        <span className="min-w-0 flex-1">{label}</span>
        <span className="max-w-[44%] text-right text-[12px] text-muted-foreground">{detail}</span>
        <ChevronRight
          className="size-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform group-aria-expanded:rotate-90"
          aria-hidden
        />
      </button>
      <section id={id} aria-label={label} hidden={!open} className={MATERIAL_REVEAL}>
        {(open || keepMounted) && children}
      </section>
    </div>
  );
}

/** The social profile they gave us. Instagram first: its photos are what the first posts use. */
function suppliedProfile(intake: OnboardingState['intake']) {
  const links = [intake?.url, intake?.reference_url, ...(intake?.source_urls ?? [])].map((link) =>
    link ? detectIntakeKind(link) : null,
  );
  for (const link of links) {
    if (link?.kind === 'instagram')
      return { kind: link.kind, handle: new URL(link.url).pathname.replaceAll('/', '') };
  }
  return links.some((link) => link?.kind === 'facebook') ? { kind: 'facebook' as const } : null;
}

function ConnectBenefit({ intake }: { intake: OnboardingState['intake'] }) {
  const tUi = useTranslations('competitor');
  const profile = suppliedProfile(intake);
  return (
    <p className="max-w-[60ch] pb-3 pl-6 text-[12px] text-muted-foreground">
      {profile?.kind === 'instagram'
        ? tUi('accountsBenefitInstagram', { handle: profile.handle })
        : profile?.kind === 'facebook'
          ? tUi('accountsBenefitFacebook')
          : tUi('accountsBenefitNone')}
    </p>
  );
}

export function ConnectAccounts({ showHint = true }: { showHint?: boolean }) {
  const tUi = useTranslations('onboarding');
  const { brandId, state } = useOnboarding();
  const queryClient = useQueryClient();
  const { assignedIds, isLoading, isError, refresh } = useBrandAssignedAccountIds(brandId);
  const [open, setOpen] = useState(false);

  // Another account can bring other photos to choose the first posts from.
  const accounts = isLoading ? null : [...assignedIds].sort().join();
  const known = useRef<string | null>(null);
  useEffect(() => {
    if (accounts === null || known.current === accounts) return;
    if (known.current !== null)
      void queryClient.invalidateQueries({ queryKey: starterReferencesQueryKey(brandId) });
    known.current = accounts;
  }, [accounts, brandId, queryClient]);
  // Said only while we know nothing is connected; the open panel explains itself.
  const showBenefit = showHint && !open && !isLoading && !isError && assignedIds.length === 0;
  return (
    <div>
      <MaterialRow
        kind="accounts"
        label={tUi('xpAccounts')}
        detail={
          assignedIds.length
            ? tUi('xpAccountsConnected', { count: assignedIds.length })
            : tUi('m_0c6c4102d4')
        }
        open={open}
        onOpen={() => {
          if (open) void refresh();
          setOpen(!open);
        }}
      >
        <IntegrationsScreen />
      </MaterialRow>
      {showBenefit ? <ConnectBenefit intake={state.intake} /> : null}
    </div>
  );
}
