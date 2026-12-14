import { afterEach, describe, expect, it, mock } from 'bun:test';
import type { DraftMediaProgress, DraftMediaQuote, MediaCostPlan } from '@continuum/contracts';
import { cleanup, fireEvent, render as renderPlain } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { englishMessages, render } from '@/i18n/__tests__/render';
import commonEs from '../../../../messages/common/es.json';
import organicEs from '../../../../messages/organic/es.json';
import { DraftMediaProgressCard } from './DraftMediaCards';
import { ToolApprovalCard } from './ToolApprovalCard';

Object.assign(global.window, {
  SyntaxError: globalThis.SyntaxError,
  Error: globalThis.Error,
  TypeError: globalThis.TypeError,
});

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const DRAFT_A = '11111111-1111-4111-8111-111111111111';
const DRAFT_B = '22222222-2222-4222-8222-222222222222';
const DRAFT_C = '33333333-3333-4333-8333-333333333333';

const costPlan: MediaCostPlan = {
  lines: [
    {
      kind: 'image',
      what: 'Image (1K)',
      model: 'nano-banana-2@1k',
      quantity: 4,
      unit: 'image',
      unitUsd: 0.067,
      usd: 0.268,
    },
  ],
  expectedUsd: 0.1,
  capUsd: 0.25,
  billedExpectedUsd: 0.14,
  billedCapUsd: 0.35,
  videoSeconds: 0,
  images: 4,
  note: 'Each refused image is redrawn inside the cap.',
};

const quote: DraftMediaQuote = {
  items: [
    {
      draftId: DRAFT_A,
      platform: 'instagram',
      format: 'image',
      label: 'Café de origen',
      scheduledAt: null,
      images: 1,
      needsPreview: true,
      expectedUsd: 0.04,
      capUsd: 0.1,
      billedExpectedUsd: 0.06,
      billedCapUsd: 0.14,
      billedCapCredits: 14,
    },
    {
      draftId: DRAFT_B,
      platform: 'instagram',
      format: 'carousel',
      label: 'Tres métodos',
      scheduledAt: null,
      images: 3,
      needsPreview: false,
      expectedUsd: 0.06,
      capUsd: 0.15,
      billedExpectedUsd: 0.08,
      billedCapUsd: 0.21,
      billedCapCredits: 21,
    },
  ],
  skipped: [{ draftId: DRAFT_C, reason: 'video', label: 'Reel del barista' }],
  costPlan,
  totalBilledCapCredits: 35,
};

function approvalElement(
  draftMediaQuote: DraftMediaQuote | undefined,
  onApprove: () => void,
  onDeny: () => void,
): ReactElement {
  return (
    <ToolApprovalCard
      approval={{
        approvalId: 'a1',
        toolCallId: 'c1',
        toolName: 'generate_draft_media',
        input: { draftIds: [DRAFT_A, DRAFT_B, DRAFT_C] },
        ...(draftMediaQuote ? { draftMediaQuote, costPlan: draftMediaQuote.costPlan } : {}),
      }}
      onApproveAction={onApprove}
      onDenyAction={onDeny}
    />
  );
}

function renderCard(draftMediaQuote: DraftMediaQuote | undefined) {
  const onApprove = mock(() => {});
  const onDeny = mock(() => {});
  const view = render(approvalElement(draftMediaQuote, onApprove, onDeny));
  return { ...view, onApprove, onDeny };
}

describe('DraftMediaApprovalCard', () => {
  afterEach(() => cleanup());

  it('prices each draft and the set, names what is left out, and shows no ids', () => {
    const { container, getByRole } = renderCard(quote);
    expect(container.querySelector('[data-slot="draft-media-approval"]')).toBeTruthy();
    expect(getByRole('group', { name: 'Images for 2 drafts' })).toBeTruthy();
    const prices = [...container.querySelectorAll('[data-field="item-cap-usd"]')].map(
      (node) => node.textContent,
    );
    expect(prices).toEqual(['$0.14', '$0.21']);
    expect(container.querySelector('[data-field="total-cap-usd"]')?.textContent).toBe(
      '$0.3535 credits',
    );
    expect(container.textContent).toContain('Carousel · 3 images');
    expect(container.textContent).toContain('preview first');
    expect(container.querySelector('[data-field="skipped"]')?.textContent).toContain(
      'Reel del barista: a video, made separately',
    );
    expect(container.textContent).toContain('Nothing is spent until you approve.');
    expect(container.textContent).not.toMatch(UUID);
  });

  it('distinguishes storyboard-only approval from a priced scene render', () => {
    const { container, getByRole } = renderCard({
      ...quote,
      skipped: [],
      items: [
        { ...quote.items[0]!, format: 'video_preview', images: 0, needsPreview: true },
        { ...quote.items[1]!, format: 'video', images: 0, scenes: 3, needsPreview: false },
      ],
    });
    expect(container.textContent).toContain('Storyboard only · approve video separately');
    expect(container.textContent).toContain('Video · 3 scenes');
    expect(getByRole('button', { name: /^Approve media/ })).toBeTruthy();
  });

  it('approves and denies through the card buttons', () => {
    const { getByRole, onApprove, onDeny } = renderCard(quote);
    fireEvent.click(getByRole('button', { name: /^Make the images/ }));
    expect(onApprove).toHaveBeenCalledTimes(1);
    fireEvent.click(getByRole('button', { name: 'Not now' }));
    expect(onDeny).toHaveBeenCalledTimes(1);
  });

  it('fails closed without a readable quote: Deny only', () => {
    const { container, queryByRole, getByRole } = renderCard(undefined);
    expect(
      container.querySelector('[data-slot="draft-media-approval"]')?.getAttribute('data-quote'),
    ).toBe('unreadable');
    expect(container.textContent).toContain('could not be read');
    expect(queryByRole('button', { name: /^Make the images/ })).toBeNull();
    expect(getByRole('button', { name: 'Not now' })).toBeTruthy();
  });

  it('offers no Approve when nothing on the card can be made', () => {
    const { container, queryByRole } = renderCard({
      ...quote,
      items: [],
      totalBilledCapCredits: 0,
    });
    expect(container.textContent).toContain('None of these drafts can get images right now.');
    expect(queryByRole('button', { name: /^Make the images/ })).toBeNull();
  });

  it('reads in Spanish', () => {
    const view = renderPlain(
      <NextIntlClientProvider
        locale="es"
        timeZone="UTC"
        messages={{ ...englishMessages, common: commonEs, organic: organicEs }}
        onError={(error) => {
          throw error;
        }}
      >
        {approvalElement(
          quote,
          () => {},
          () => {},
        )}
      </NextIntlClientProvider>,
    );
    expect(view.getByRole('group', { name: 'Imágenes para 2 borradores' })).toBeTruthy();
    expect(view.getByRole('button', { name: /^Crear las imágenes/ })).toBeTruthy();
    expect(view.container.textContent).toContain('Carrusel · 3 imágenes');
    expect(view.container.textContent).toContain('es un video, se crea aparte');
    expect(view.container.textContent).toContain('No se gasta nada hasta que apruebes.');
  });
});

describe('DraftMediaProgressCard', () => {
  afterEach(() => cleanup());

  const progress: DraftMediaProgress = {
    toolCallId: 'c1',
    done: false,
    items: [
      { draftId: DRAFT_A, label: 'Café de origen', format: 'image', state: 'ready' },
      { draftId: DRAFT_B, label: 'Tres métodos', format: 'carousel', state: 'generating' },
    ],
  };

  it('shows each draft state and opens a ready draft', () => {
    const onOpenDraft = mock((_draftId: string) => {});
    const { container, getByRole } = render(
      <DraftMediaProgressCard progress={progress} onOpenDraft={onOpenDraft} />,
    );
    expect(container.textContent).toContain('Making images for 2 drafts');
    expect(container.querySelector(`[data-draft-id="${DRAFT_B}"]`)?.textContent).toContain(
      'Making image',
    );
    fireEvent.click(getByRole('button', { name: 'Open draft' }));
    expect(onOpenDraft).toHaveBeenCalledWith(DRAFT_A);
  });

  it('reports the outcome once done', () => {
    const { container } = render(
      <DraftMediaProgressCard
        progress={{
          ...progress,
          done: true,
          items: [progress.items[0], { ...progress.items[1], state: 'failed', error: 'x' }],
        }}
        onOpenDraft={() => {}}
      />,
    );
    expect(container.textContent).toContain('1 of 2 ready');
    expect(container.textContent).toContain('Not made');
  });
});
