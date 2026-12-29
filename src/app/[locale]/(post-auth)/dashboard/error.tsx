'use client';

import { CommonRouteError, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function DashboardError(props: RouteErrorProps) {
  return <CommonRouteError route="/dashboard" {...props} />;
}
