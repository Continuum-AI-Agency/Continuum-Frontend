'use client';

// The Live header's agency tool: one button that opens a sheet with the agency's views — the brand
// portfolio (F41), the handoff tour (F44), a spoken rule (F43), a session from a call (F38), a call
// in progress (F38 during the call, V3) and the network benchmarks (F42, V3: agency only until legal
// signs off), and, for Continuum staff, the Granola call picker. Entering another brand from the
// portfolio switches the active brand and opens its dashboard (Live for a beta brand, the classic
// Home otherwise); a canvas a view built opens on the page behind the sheet.

import { BriefcaseBusiness } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSwitchBrand } from '@/hooks/useSwitchBrand';
import { useRouter } from '@/i18n/navigation';
import { CallLiveIndicator } from '../calllive/CallLiveIndicator';
import { CallLivePanel } from '../calllive/CallLivePanel';
import { CallImport } from '../calls/CallImport';
import { RecentCalls } from '../calls/RecentCalls';
import { GranolaPanel } from '../granola/GranolaPanel';
import { useIsContinuumAdmin } from '../granola/useIsContinuumAdmin';
import { NetworkBenchmarks } from '../network/NetworkBenchmarks';
import { AgencyPortfolio } from './AgencyPortfolio';
import { useAgencyLocale } from './copy';
import { HandoffPanel } from './HandoffPanel';
import { SpokenRuleBuilder } from './SpokenRuleBuilder';

const WORDS = {
  es: {
    button: 'Agencia',
    title: 'Agencia',
    description:
      'Tus marcas, el traspaso de una cuenta, reglas habladas y sesiones desde llamadas.',
    brands: 'Marcas',
    handoff: 'Traspaso',
    rule: 'Regla',
    call: 'Llamada',
    liveCall: 'En vivo',
    granola: 'Granola',
    network: 'Red',
  },
  en: {
    button: 'Agency',
    title: 'Agency',
    description: 'Your brands, an account handoff, spoken rules and sessions from calls.',
    brands: 'Brands',
    handoff: 'Handoff',
    rule: 'Rule',
    call: 'Call',
    liveCall: 'Live call',
    granola: 'Granola',
    network: 'Network',
  },
} as const;

export type AgencyToolsButtonProps = {
  brandId: string;
  /** Opens a saved canvas on the Live page (the handoff stops, a call's session). */
  onOpenCanvas: (canvasId: string) => void;
};

export function AgencyToolsButton({ brandId, onOpenCanvas }: AgencyToolsButtonProps) {
  const words = WORDS[useAgencyLocale()];
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('brands');
  const openCanvas = (canvasId: string) => {
    setOpen(false);
    onOpenCanvas(canvasId);
  };

  return (
    <>
      {/* A live call keeps listening while its canvas is on screen; this reopens its panel. */}
      <CallLiveIndicator
        brandId={brandId}
        onOpenPanel={() => {
          setTab('live-call');
          setOpen(true);
        }}
      />
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        aria-label={words.button}
        title={words.button}
        data-testid="agency-tools-button"
      >
        <BriefcaseBusiness className="size-4" aria-hidden="true" />
        <span className="max-sm:sr-only">{words.button}</span>
      </Button>
      <AgencySheet
        brandId={brandId}
        open={open}
        onOpenChange={setOpen}
        tab={tab}
        onTab={setTab}
        onOpenCanvas={openCanvas}
      />
    </>
  );
}

/** The agency sheet itself: opened by the button above and by the profile menu's "Agencia". */
export function AgencySheet({
  brandId,
  open,
  onOpenChange,
  tab,
  onTab,
  onOpenCanvas,
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: string;
  onTab: (tab: string) => void;
  onOpenCanvas: (canvasId: string) => void;
}) {
  const words = WORDS[useAgencyLocale()];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{words.title}</SheetTitle>
          <SheetDescription>{words.description}</SheetDescription>
        </SheetHeader>
        {open ? (
          <AgencyTools
            brandId={brandId}
            tab={tab}
            onTab={onTab}
            onClose={() => onOpenChange(false)}
            onOpenCanvas={onOpenCanvas}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/**
 * The sheet's views. Mounted only while the sheet is open: switching brands needs the app's
 * active-brand context, which the button itself (always in the header) does not.
 */
function AgencyTools({
  brandId,
  tab,
  onTab,
  onClose,
  onOpenCanvas,
}: {
  brandId: string;
  tab: string;
  onTab: (tab: string) => void;
  onClose: () => void;
  onOpenCanvas: (canvasId: string) => void;
}) {
  const words = WORDS[useAgencyLocale()];
  const switchBrand = useSwitchBrand();
  const router = useRouter();
  // Continuum staff only (the Backend checks again on every Granola call).
  const staff = useIsContinuumAdmin();
  const enterBrand = async (target: string) => {
    onClose();
    if (target !== brandId) await switchBrand(target);
    router.push('/dashboard');
  };
  return (
    <Tabs value={tab} onValueChange={(next) => onTab(String(next))} className="px-4 pb-6">
      {/* Six views (seven for Continuum staff): the list wraps at phone width instead of scrolling the sheet sideways. */}
      <TabsList className="h-auto flex-wrap">
        <TabsTrigger value="brands">{words.brands}</TabsTrigger>
        <TabsTrigger value="handoff">{words.handoff}</TabsTrigger>
        <TabsTrigger value="rule">{words.rule}</TabsTrigger>
        <TabsTrigger value="call">{words.call}</TabsTrigger>
        <TabsTrigger value="live-call">{words.liveCall}</TabsTrigger>
        <TabsTrigger value="network">{words.network}</TabsTrigger>
        {staff ? <TabsTrigger value="granola">{words.granola}</TabsTrigger> : null}
      </TabsList>
      <TabsContent value="brands" className="pt-3">
        <AgencyPortfolio
          onOpenBrand={(id) => void enterBrand(id)}
          onOpenClassic={(id) => void enterBrand(id)}
        />
      </TabsContent>
      <TabsContent value="handoff" className="pt-3">
        <HandoffPanel brandId={brandId} onOpenCanvas={onOpenCanvas} />
      </TabsContent>
      <TabsContent value="rule" className="pt-3">
        <SpokenRuleBuilder brandId={brandId} />
      </TabsContent>
      <TabsContent value="call" className="pt-3">
        <CallImport brandId={brandId} onOpenSession={onOpenCanvas} />
        <RecentCalls brandId={brandId} onOpenSession={onOpenCanvas} className="mt-6" />
      </TabsContent>
      <TabsContent value="live-call" className="pt-3">
        <CallLivePanel brandId={brandId} onOpenCanvas={onOpenCanvas} />
      </TabsContent>
      <TabsContent value="network" className="pt-3">
        <NetworkBenchmarks brandId={brandId} />
      </TabsContent>
      {staff ? (
        <TabsContent value="granola" className="pt-3">
          <GranolaPanel brandId={brandId} />
        </TabsContent>
      ) : null}
    </Tabs>
  );
}
