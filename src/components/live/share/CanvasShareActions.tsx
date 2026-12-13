'use client';

// The canvas-level controls of lane S, in one toolbar: present (F39), share a read-only link
// (F39) and turn a fixed canvas into the email report (F39). And the module-level one: compare
// (F10). One way of writing for everyone (owner decision): no expert / client level, no client
// view and no per-module or per-canvas visibility.
//
// Stage 7: "Compartir con cliente" (ClientLinksDialog: an expiring, revocable read-only link that
// shows only the client's modules) and "Descargar PDF" (opens the print view, which prints itself
// once every chart is drawn).
// "Clientes" (../clients ClientsDialog): invite the brand's client to Live with the client role,
// list and revoke them, and pick the weekly summary's Slack room.

import { type LiveCanvas, type LiveModule, liveCanvasIsFixed } from '@continuum/contracts';
import { FileDown, Mail, Presentation, Share2, UserRoundCheck, UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ClientsDialog } from '../clients/ClientsDialog';
import { ClientLinksDialog } from './ClientLinksDialog';
import { CompareMenu } from './Compare';
import { useShareCopy } from './copy';
import { livePrintHref } from './LivePrintCanvas';
import { PresentationMode } from './PresentationMode';
import { PulseScheduleDialog } from './PulseScheduleDialog';
import { ShareDialog } from './ShareDialog';

export type CanvasShareActionsProps = {
  brandId: string;
  userId: string | null;
  canvas: LiveCanvas;
  modules: readonly LiveModule[];
  className?: string;
};

export function CanvasShareActions({
  brandId,
  userId,
  canvas,
  modules,
  className,
}: CanvasShareActionsProps) {
  const copy = useShareCopy();
  const t = useTranslations('dashboard');
  const canvasName = canvas.kind === 'now' ? copy.nowCanvas : canvas.name;
  const [presenting, setPresenting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [pulsing, setPulsing] = useState(false);
  const [clientLinks, setClientLinks] = useState(false);
  const [clients, setClients] = useState(false);
  return (
    <div
      className={cn('flex flex-wrap items-center gap-2', className)}
      role="toolbar"
      aria-label={copy.share}
      data-testid="live-share-actions"
    >
      <div className="ml-auto flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setPresenting(true)}
          data-testid="live-present"
        >
          <Presentation />
          {copy.present}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setSharing(true)}
          data-testid="live-share"
        >
          <Share2 />
          {copy.share}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setClientLinks(true)}
          data-testid="live-client-links"
        >
          <UserRoundCheck />
          {t('live_client_links_open')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setClients(true)}
          data-testid="live-clients"
        >
          <UsersRound />
          {t('live_clients_open')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() =>
            window.open(livePrintHref(canvas.kind === 'now' ? null : canvas.id), '_blank')
          }
          data-testid="live-download-pdf"
        >
          <FileDown />
          {t('live_print_download')}
        </Button>
        {canvas.kind === 'saved' && userId ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setPulsing(true)}
            title={liveCanvasIsFixed(canvas) ? copy.pulseTitle : copy.pulseNotFixed}
            data-testid="live-pulse"
          >
            <Mail />
            {copy.pulse}
          </Button>
        ) : null}
      </div>
      <PresentationMode
        open={presenting}
        onClose={() => setPresenting(false)}
        title={canvasName}
        modules={modules}
        order={canvas.moduleIds}
      />
      <ShareDialog
        brandId={brandId}
        canvasId={canvas.id}
        canvasName={canvasName}
        open={sharing}
        onOpenChange={setSharing}
      />
      <ClientLinksDialog
        brandId={brandId}
        canvasId={canvas.id}
        canvasName={canvasName}
        open={clientLinks}
        onOpenChange={setClientLinks}
      />
      <ClientsDialog brandId={brandId} open={clients} onOpenChange={setClients} />
      {userId && canvas.kind === 'saved' ? (
        <PulseScheduleDialog
          brandId={brandId}
          canvas={canvas}
          userId={userId}
          open={pulsing}
          onOpenChange={setPulsing}
        />
      ) : null}
    </div>
  );
}

export function ModuleShareControls({
  brandId,
  module,
  className,
}: {
  brandId: string;
  module: LiveModule;
  className?: string;
}) {
  return (
    <div
      className={cn('flex flex-wrap items-center gap-2', className)}
      data-testid="live-module-share-controls"
    >
      <CompareMenu brandId={brandId} module={module} className="ml-auto" />
    </div>
  );
}
