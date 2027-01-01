'use client';

// The one place in the chat a turn's creative goes: the proposals it filed, and "¿En qué pestaña
// lo armo?" when Jaina had no project to file one in (`ui.creative_project_needed`). The cards are the creative lane's own
// (../creative); this only decides which one a frame gets:
//   its room is a project tab   the full card, read and decided against that project
//   any other room (a studio's) the small pointer card, which opens it in Canvas
// The project is the one whose room the frame names, whatever tab is open now.

import type { CreativeProposalFrameData, LiveProject } from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { memo, Suspense, useEffect } from 'react';
import { liveProjectKeys, rereadProjectProposals } from '@/lib/live/projects';
import { lazyPart } from '../now/lazyPart';
import { type ChatLocale, useChatLocale } from './copy';
import type { PlacedProposal } from './creativeCards';
import type { ChosenTab } from './transcript';

// The pointer card is the chat's own chunk too: it reads with the frames' schemas, which stay out
// of Live's first-load JS (creativeCards.ts loads them with this module once a frame arrives).
const CreativeProposalCardsPart = lazyPart('CreativeProposalCards', () =>
  import('@/components/jaina/CreativeProposalCards').then((loaded) => loaded.CreativeProposalCards),
);
const LiveCreativeCardPart = lazyPart('LiveCreativeCard', () =>
  import('../creative/LiveCreativeCard').then((loaded) => loaded.LiveCreativeCard),
);
const ProjectTabPickerPart = lazyPart('ProjectTabPicker', () =>
  import('../creative/ProjectTabPicker').then((loaded) => loaded.ProjectTabPicker),
);

/** One proposal of a project. Keyed by revision: a newer frame mounts it again, so it reads again. */
const ProjectProposal = memo(
  function ProjectProposal({
    brandId,
    canvasId,
    proposal,
    locale,
  }: {
    brandId: string;
    canvasId: string;
    proposal: CreativeProposalFrameData;
    locale: ChatLocale;
  }) {
    const queryClient = useQueryClient();
    const { sessionId } = proposal;
    // The tab's pane shows the same proposal and has no other word that it changed.
    useEffect(() => {
      void rereadProjectProposals(
        queryClient,
        brandId,
        canvasId,
        liveProjectKeys.proposal(brandId, canvasId, sessionId),
      );
    }, [queryClient, brandId, canvasId, sessionId]);
    return (
      <Suspense fallback={null}>
        <LiveCreativeCardPart.Component
          brandId={brandId}
          canvasId={canvasId}
          sessionId={sessionId}
          fallbackLocale={locale}
          fallback={<CreativeProposalCardsPart.Component proposals={[proposal]} />}
        />
      </Suspense>
    );
  },
  (a, b) =>
    a.brandId === b.brandId &&
    a.canvasId === b.canvasId &&
    a.locale === b.locale &&
    a.proposal.sessionId === b.proposal.sessionId,
);

export function CreativeCardSlot({
  brandId,
  placed,
  projects,
  picker,
}: {
  brandId: string;
  placed: readonly PlacedProposal[];
  /** The brand's project tabs; undefined while they are being read. */
  projects: readonly LiveProject[] | undefined;
  /** The tab picker: open, folded to the tab chosen, or not drawn. */
  picker: 'open' | ChosenTab | null;
}) {
  const locale = useChatLocale();
  const pointers: CreativeProposalFrameData[] = [];
  const cards: { proposal: CreativeProposalFrameData; canvasId: string }[] = [];
  for (const { proposal, current } of placed) {
    const project = current ? projects?.find((p) => p.roomId === proposal.roomId) : undefined;
    if (project) cards.push({ proposal, canvasId: project.canvasId });
    else if (projects || !current) pointers.push(proposal);
  }
  return (
    <>
      {pointers.length > 0 ? (
        <Suspense fallback={null}>
          <CreativeProposalCardsPart.Component proposals={pointers} />
        </Suspense>
      ) : null}
      {cards.map(({ proposal, canvasId }) => (
        <ProjectProposal
          key={`${proposal.proposalId}:${proposal.revision}`}
          brandId={brandId}
          canvasId={canvasId}
          proposal={proposal}
          locale={locale}
        />
      ))}
      {picker ? (
        <Suspense fallback={null}>
          <ProjectTabPickerPart.Component
            brandId={brandId}
            suggestedName={null}
            chosen={picker === 'open' ? null : picker}
            fallbackLocale={locale}
          />
        </Suspense>
      ) : null}
    </>
  );
}
