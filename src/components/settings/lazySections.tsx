'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/skeleton';

// The cards that share a page with another section. `dynamic` splits a client chunk only from a
// client module, so the pages import these and a section's own code loads apart from its neighbour's.

const loading = () => <Skeleton className="h-24 w-full" />;

export const LazyBrandDocumentsSection = dynamic(
  () => import('./BrandDocumentsSection').then((m) => m.BrandDocumentsSection),
  { loading },
);

export const LazyProjectsSettingsSection = dynamic(
  () => import('./projects/ProjectsSettingsSection').then((m) => m.ProjectsSettingsSection),
  { loading },
);

export const LazyPromptsSettingsSection = dynamic(
  () => import('./brand/PromptsSettingsSection').then((m) => m.PromptsSettingsSection),
  { loading },
);

export const LazyNotificationPreferences = dynamic(
  () =>
    import('@/components/notifications/NotificationPreferences').then(
      (m) => m.NotificationPreferences,
    ),
  { loading },
);

export const LazyOptimizerNotificationsSection = dynamic(
  () =>
    import('./account/OptimizerNotificationsSection').then((m) => m.OptimizerNotificationsSection),
  { loading },
);
