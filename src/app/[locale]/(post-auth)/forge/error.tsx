'use client';

import { CommonRouteError, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function ForgeError(props: RouteErrorProps) {
  return <CommonRouteError route="/forge" {...props} />;
}
