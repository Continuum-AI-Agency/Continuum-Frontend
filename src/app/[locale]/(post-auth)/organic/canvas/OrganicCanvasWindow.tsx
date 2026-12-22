'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { CreativeWorkspaceProvider } from '@/components/organic/CreativeWorkspaceContext';
import { OrganicCanvasSurface } from '@/components/organic/workspace/OrganicCanvasSurface';
import { useStudioWorkspace } from '@/components/organic/workspace/useStudioWorkspace';
import { buildStudioSearch } from '@/components/organic/workspace/workspaceLayout';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

type OrganicCanvasWindowProps = {
  brandId: string;
  initialRoomId: string;
  /** Opened by the studio's pop-out: covers the app chrome and closes when done. */
  detached: boolean;
};

export function OrganicCanvasWindow(props: OrganicCanvasWindowProps) {
  return (
    <CreativeWorkspaceProvider brandId={props.brandId}>
      <OrganicCanvasWindowBody {...props} />
    </CreativeWorkspaceProvider>
  );
}

/** Where "Return to Organic" lands: the studio with the canvas open in this room. */
export function organicStudioReturnHref(roomId: string | undefined): string {
  const search = buildStudioSearch('', { roomId: roomId ?? null });
  return `/organic?${search ? `${search}&` : ''}focus=canvas`;
}

function OrganicCanvasWindowBody({ brandId, initialRoomId, detached }: OrganicCanvasWindowProps) {
  const uiText = useTranslations('organic.studioShell');
  const router = useRouter();
  const workspace = useStudioWorkspace();
  // Only a window the studio opened can close itself; a bookmarked tab navigates instead.
  const [ownedByStudio, setOwnedByStudio] = useState(false);
  useEffect(() => {
    setOwnedByStudio(detached && window.opener !== null);
  }, [detached]);

  const returnToOrganic = useCallback(() => {
    if (ownedByStudio) {
      window.close();
      return;
    }
    router.push(organicStudioReturnHref(workspace.roomId ?? initialRoomId));
  }, [initialRoomId, ownedByStudio, router, workspace.roomId]);

  return (
    <div
      className={cn(
        'isolate flex flex-col overflow-hidden bg-background text-foreground',
        detached
          ? 'fixed inset-0 z-[60] h-dvh'
          : 'fixed inset-x-0 top-0 h-dvh md:left-[var(--app-sidebar-width,3.5rem)]',
      )}
    >
      <h1 className="sr-only">{uiText('canvasWindowHeading')}</h1>
      <OrganicCanvasSurface
        brandId={brandId}
        home="window"
        initialRoomId={initialRoomId}
        closeWhenYielded={ownedByStudio}
        onReturnToOrganic={returnToOrganic}
      />
    </div>
  );
}
