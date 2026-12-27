'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/skeleton';

// Drive sits below the MCP cards on Connected apps, so its code loads apart from theirs.

const loading = () => <Skeleton className="h-24 w-full" />;

export const LazyDriveAppTokens = dynamic(
  () => import('./DriveSections').then((m) => m.DriveAppTokens),
  { loading },
);

export const LazyDriveCliDownloads = dynamic(
  () => import('./DriveSections').then((m) => m.DriveCliDownloads),
  { loading },
);

export const LazyDriveBrands = dynamic(() => import('./DriveBrands').then((m) => m.DriveBrands), {
  loading,
});
