'use client';

// The Settings section list: a navigation landmark of links, one per section URL, with
// aria-current on the open one (WAI-ARIA APG disclosure navigation; sections are pages, not tab
// panels). Links prefetch, so a section's RSC payload is usually loaded before the click.

import { useTranslations } from 'next-intl';
import { type ReactNode, Suspense, use } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import type { SetupProgress } from '@/lib/settings/context.server';
import { cn } from '@/lib/utils';
import { useSettingsLeaveGuard } from './SettingsDirty';
import { SettingsSearch } from './SettingsSearch';
import {
  ACCOUNT_SECTIONS,
  BRAND_SECTIONS,
  type SectionDef,
  type SectionKey,
  sectionFromPathname,
  settingsHref,
} from './sections';

type SettingsNavProps = {
  brandPill: ReactNode | null;
  accountPill: ReactNode;
  /** Resolves after the nav paints, so the setup check never holds the page up. */
  setupProgress: Promise<SetupProgress | null>;
  onNavigate?: () => void;
};

export function SettingsNav({
  brandPill,
  accountPill,
  setupProgress,
  onNavigate,
}: SettingsNavProps) {
  const t = useTranslations('settings');
  const active = sectionFromPathname(usePathname());

  return (
    <SettingsSearch active={active} hasBrand={brandPill !== null} onNavigate={onNavigate}>
    <nav aria-label={t('m_2e7109bda2')} className="flex flex-col gap-5">
      {brandPill ? (
        <NavGroup id="settings-nav-brand" label={t('m_62b4aa574f')} pill={brandPill}>
          {BRAND_SECTIONS.map((section) =>
            section.key === 'setup' ? (
              <Suspense
                key={section.key}
                fallback={<NavItem section={section} active={active} onNavigate={onNavigate} />}
              >
                <SetupNavItem
                  section={section}
                  active={active}
                  progress={setupProgress}
                  onNavigate={onNavigate}
                />
              </Suspense>
            ) : (
              <NavItem
                key={section.key}
                section={section}
                active={active}
                onNavigate={onNavigate}
              />
            ),
          )}
        </NavGroup>
      ) : null}
      <NavGroup id="settings-nav-account" label={t('m_85dfa32c97')} pill={accountPill}>
        {ACCOUNT_SECTIONS.map((section) => (
          <NavItem key={section.key} section={section} active={active} onNavigate={onNavigate} />
        ))}
      </NavGroup>
    </nav>
    </SettingsSearch>
  );
}

// Setup leaves the list once its tracked steps are done; its URL keeps working.
function SetupNavItem({
  section,
  active,
  progress,
  onNavigate,
}: {
  section: SectionDef;
  active: SectionKey | null;
  progress: Promise<SetupProgress | null>;
  onNavigate?: () => void;
}) {
  const t = useTranslations('settings');
  const setup = use(progress);
  if (setup?.complete && active !== 'setup') return null;
  const badge =
    setup && !setup.complete ? (
      <span className="ml-auto rounded-full bg-primary/15 px-1.5 text-2xs font-semibold tabular-nums text-primary">
        <span aria-hidden="true">
          {setup.completed}/{setup.total}
        </span>
        <span className="sr-only">
          {t('setupNavBadgeLabel', { done: setup.completed, total: setup.total })}
        </span>
      </span>
    ) : null;
  return <NavItem section={section} active={active} badge={badge} onNavigate={onNavigate} />;
}

function NavItem({
  section,
  active,
  badge,
  onNavigate,
}: {
  section: SectionDef;
  active: SectionKey | null;
  badge?: ReactNode;
  onNavigate?: () => void;
}) {
  const t = useTranslations('settings');
  const guard = useSettingsLeaveGuard();
  const href = settingsHref(section.key);
  const isActive = active === section.key;
  const Icon = section.icon;

  return (
    <li>
      <Link
        href={href}
        prefetch
        aria-current={isActive ? 'page' : undefined}
        onClick={(event) => {
          if (isActive) {
            event.preventDefault();
            onNavigate?.();
            return;
          }
          if (guard(href)) event.preventDefault();
          onNavigate?.();
        }}
        className={cn(
          'group relative flex min-h-10 w-full items-center gap-2.5 rounded-md px-3 text-sm font-medium',
          'text-muted-foreground transition-[background-color,color] duration-150 ease-out',
          'hover:bg-muted/40 hover:text-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
          'aria-[current=page]:bg-muted/60 aria-[current=page]:text-foreground',
        )}
      >
        <span
          aria-hidden
          className="absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-r-full bg-primary opacity-0 transition-opacity duration-150 group-aria-[current=page]:opacity-100"
        />
        <Icon className="size-4 shrink-0" />
        <span className="truncate">{t(section.labelKey)}</span>
        {badge}
      </Link>
    </li>
  );
}

function NavGroup({
  id,
  label,
  pill,
  children,
}: {
  id: string;
  label: string;
  pill: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex min-w-0 items-center justify-between gap-2 px-3">
        <h2
          id={id}
          className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground"
        >
          {label}
        </h2>
        {pill}
      </div>
      <ul aria-labelledby={id} className="flex flex-col gap-0.5">
        {children}
      </ul>
    </div>
  );
}