'use client';

import { CommonRouteError, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function CompetitorSpyError(props: RouteErrorProps) {
  return <CommonRouteError route="/competitor-spy" {...props} />;
}
