'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useMemo } from 'react';
import { classicHomeLastDay, classicHomeOpen } from '@/lib/live/rollout';
import { useClassicHomeUntil, useHasLive } from './LiveNavProvider';
import { navigationMessageKeys } from './messageKeys';
import {
  APP_NAVIGATION,
  APP_NAVIGATION_FOOTER,
  APP_NAVIGATION_GROUPS,
  type AppNavigationItem,
  CLASSIC_HOME_HREF,
  getContextualSuggestions,
  withLanding,
} from './routes';

export function useNavigation() {
  const t = useTranslations('navigation');
  const hasLive = useHasLive();
  const locale = useLocale();
  const classicHomeUntil = useClassicHomeUntil();
  // Read once per render of the nav: the entry leaves on the next navigation after its date.
  const classicHome = classicHomeOpen(classicHomeUntil, new Date());
  const label = useCallback(
    (source: string): string => {
      const key = Object.hasOwn(navigationMessageKeys, source)
        ? navigationMessageKeys[source as keyof typeof navigationMessageKeys]
        : undefined;
      return key ? t(key) : source;
    },
    [t],
  );
  return useMemo(() => {
    function item(value: AppNavigationItem): AppNavigationItem {
      return {
        ...value,
        label: label(value.label),
        description: value.description ? label(value.description) : undefined,
        disabledReason: value.disabledReason ? label(value.disabledReason) : undefined,
        items: value.items?.map((child) => ({ ...child, label: label(child.label) })),
        badge: value.badge ? { ...value.badge, label: label(value.badge.label) } : undefined,
        ...(value.href === CLASSIC_HOME_HREF && classicHomeUntil
          ? {
              note: t('navClassicHomeUntil', {
                date: classicHomeLastDay(classicHomeUntil, locale, 'short'),
              }),
              noteHint: t('navClassicHomeHint', {
                date: classicHomeLastDay(classicHomeUntil, locale, 'long'),
              }),
            }
          : {}),
      };
    }
    const items = withLanding(APP_NAVIGATION, hasLive, classicHome).map(item);
    const footer = APP_NAVIGATION_FOOTER.map(item);
    const all = [...items, ...footer, ...items.flatMap((entry) => entry.items ?? [])];
    return {
      hasLive,
      items,
      footer,
      groups: APP_NAVIGATION_GROUPS.map((group) => ({
        ...group,
        label: group.label ? label(group.label) : null,
        items: withLanding(group.items, hasLive, classicHome).map(item),
      })),
      getSuggestions: (pathname: string) =>
        getContextualSuggestions(pathname).map((entry) => ({
          ...entry,
          label: label(entry.label),
        })),
      labelForHref: (href: string, fallback: string) =>
        all.find((entry) => entry.href === href)?.label ?? fallback,
    };
  }, [label, hasLive, classicHome, classicHomeUntil, locale, t]);
}
