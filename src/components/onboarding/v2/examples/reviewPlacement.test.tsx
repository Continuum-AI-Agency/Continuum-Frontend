// Where the examples are offered: at the foot of the review screen, once the customer has said yes.
// Faked: Server Actions, the session and the network.

import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { cleanup, screen } from '@testing-library/react';
import { OnboardingProvider } from '@/components/onboarding/providers/OnboardingContext';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { render } from '@/i18n/__tests__/render';
import { createDefaultOnboardingState } from '@/lib/onboarding/state';
import * as supabase from '@/lib/supabase/client';
import competitor from '../../../../../messages/competitor/en.json';
import onboarding from '../../../../../messages/onboarding/en.json';
import { DraftProvider } from '../drafts';
import { emptyBuckets } from '../state/agentPreview';
import type { BrandDiscovery } from '../state/useBrandDiscovery';

mock.module('posthog-js', () => ({ default: { capture() {} } }));
mock.module('next/font/local', () => ({
  default: () => ({ className: 'font', style: { fontFamily: 'font' } }),
}));
mock.module('next/navigation', () => ({
  useRouter: () => ({ push() {}, refresh() {}, replace() {}, prefetch() {}, back() {} }),
  usePathname: () => '/onboarding',
  useSearchParams: () => new URLSearchParams(),
  unstable_isUnrecognizedActionError: () => false,
}));
const { BrandReviewScreen } = await import('../screens/BrandReviewScreen');

const CANDIDATE = { id: 'bar', name: 'Luna bar', url: null, image_url: null, source_id: 'site' };
let fetched: ReturnType<typeof spyOn>;

beforeEach(() => {
  window.sessionStorage.clear();
  spyOn(supabase, 'createSupabaseBrowserClient').mockReturnValue({
    auth: { getSession: async () => ({ data: { session: null } }) },
  } as unknown as ReturnType<typeof supabase.createSupabaseBrowserClient>);
  fetched = spyOn(globalThis, 'fetch').mockImplementation((async () => {
    throw new Error('no request expected');
  }) as unknown as typeof fetch);
});
afterEach(() => {
  cleanup();
  mock.restore();
});

function review(confirmed: boolean, candidates: BrandDiscovery['candidates'] = []) {
  const base = createDefaultOnboardingState();
  const nothing = async () => {};
  const unused = async () => ({ ok: false as const, reason: 'empty' as const });
  render(
    <ToastProvider>
      <OnboardingProvider
        brandId="00000000-0000-4000-8000-0000000000b2"
        initialState={{
          ...base,
          brand: { ...base.brand, name: 'Café Luna', overview: 'Roasts coffee.' },
        }}
      >
        <DraftProvider scope="test:" onUnsaved={() => {}}>
          <BrandReviewScreen
            discovery={{
              status: 'done',
              error: null,
              usable: true,
              facts: [],
              sources: [],
              candidates,
              skippedDocumentIds: [],
              buckets: emptyBuckets(),
              submit: unused,
              add: unused,
              resume: nothing,
              retry: nothing,
              cancel: nothing,
              correct: nothing,
              chooseCandidate: nothing,
            }}
            name="Café Luna"
            fallbackName="Untitled brand"
            candidates={candidates}
            onAdd={unused}
            confirmed={confirmed}
          />
        </DraftProvider>
      </OnboardingProvider>
    </ToastProvider>,
  );
}
const offer = () => screen.queryByRole('button', { name: competitor.examplesOpen });

test('before the yes there is no offer', () => {
  review(false);
  expect(offer()).toBeNull();
});

test('after the yes it is offered last, and showing it requests nothing', async () => {
  review(true);
  const button = offer();
  expect(button).toBeTruthy();
  const add = screen.getByText(onboarding.xpAddTitle, { selector: 'summary' });
  expect(
    add.compareDocumentPosition(button as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(fetched).not.toHaveBeenCalled();
});

test('while the business itself is unsettled there is no offer', () => {
  review(true, [CANDIDATE]);
  expect(offer()).toBeNull();
});
