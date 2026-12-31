'use client';

import { CommonRouteError, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';

export default function VideoStudioError(props: RouteErrorProps) {
  return <CommonRouteError route="/studio/video" {...props} />;
}
