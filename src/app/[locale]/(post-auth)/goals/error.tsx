'use client';

import { CommonRouteError, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function GoalsError(props: RouteErrorProps) {
  return <CommonRouteError route="/goals" {...props} />;
}
