'use client';

// Connecting accounts is optional, and offered from the first screen on.

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, Files, Package, Plug } from '@/components/icons';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';
import { useBrandAssignedAccountIds } from '@/hooks/useBrandAssignedAccountIds';
import { starterReferencesQueryKey } from '@/lib/onboarding/starterDirection';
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

export function ConnectAccounts() {
  const tUi = useTranslations('onboarding');
  const { brandId } = useOnboarding();
  const queryClient = useQueryClient();
  const { assignedIds, isLoading, refresh } = useBrandAssignedAccountIds(brandId);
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
  return (
    <>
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
    </>
  );
}
