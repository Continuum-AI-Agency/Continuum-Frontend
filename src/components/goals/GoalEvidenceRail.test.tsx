import { afterEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { render as rtlRender } from '@/i18n/__tests__/render';
import type { GoalWorkspaceView } from '@/lib/goals/models';

// The Library stores the photo; no still of it could be made.
mock.module('@/lib/library/convertedStill', () => ({
  convertedStillUrl: async () => '',
  uploadMediaAssetForDisplay: async () => ({
    assetId: 'asset-1',
    versionId: 'version-1',
    storagePath: 'brand_1/asset-1/photo.heic',
    signedUrl: '',
  }),
}));

const {
  buildStructuredGoalFormResponse,
  buildStructuredGoalResponse,
  GoalEvidenceRail,
  parseGoalNumericInput,
} = await import('./GoalEvidenceRail');

afterEach(cleanup);

const goal: GoalWorkspaceView = {
  id: 'goal_1',
  brandId: 'brand_1',
  title: 'Campaign launch',
  outcome: 'Ship the approved campaign.',
  doneWhen: [],
  status: 'active',
  updatedAt: '2026-07-26T12:00:00.000Z',
  accountableHumanName: 'Alex',
  artifacts: [],
  participants: [
    {
      id: 'human:user_1',
      actor: { kind: 'human', userId: 'user_1' },
      name: 'Alex',
      detail: 'Goal lead',
      initials: 'A',
      isAgent: false,
      statusLabel: null,
    },
  ],
  reviews: [],
  inputRequests: [
    {
      id: 'request_1',
      kind: 'clarification',
      title: 'Confirm the launch date',
      requesterName: 'Jaina',
      targetLabel: 'Alex',
      targetUserIds: ['user_1'],
      responseUserIds: [],
      responseCount: 0,
      artifactId: null,
      dueAt: null,
      deliveries: [
        {
          id: 'delivery_1',
          recipientUserId: 'user_1',
          platform: null,
          status: 'waiting_for_connection',
          label: 'In-app fallback',
          detail: 'No routable Slack or Teams identity. The request remains available here.',
          tone: 'warning',
          usesInAppFallback: true,
        },
      ],
      expectedResponse: { kind: 'text' },
    },
  ],
  activity: [],
  workNodes: [],
  capabilityRoutes: [],
  supervisor: null,
  lastEventSequence: 0,
};

// The rail composes `useChatAttachments` for evidence uploads, and that hook calls
// `useToast` — so the rail only renders under the same ToastProvider the post-auth layout
// wraps the app in.
const render = (ui: ReactNode) => rtlRender(<ToastProvider>{ui}</ToastProvider>);

describe('GoalEvidenceRail', () => {
  it('records money in integer minor units and approvals as explicit booleans', () => {
    expect(buildStructuredGoalResponse({ kind: 'money', currency: 'USD' }, '1250.75')).toEqual({
      response: 'USD 1250.75',
      structuredValue: { kind: 'money', amountMinor: 125075, currency: 'USD' },
    });
    expect(buildStructuredGoalResponse({ kind: 'approval' }, 'declined')).toEqual({
      response: 'Not approved',
      structuredValue: { kind: 'approval', approved: false },
    });
  });

  it('records a multi-field campaign response with typed field identities', () => {
    expect(
      buildStructuredGoalFormResponse(
        {
          kind: 'form',
          fields: [
            {
              id: 'budget',
              path: '/data/budget',
              label: 'Budget',
              required: true,
              input: { kind: 'money', currency: 'USD' },
            },
            {
              id: 'launch',
              path: '/data/launch',
              label: 'Launch approval',
              required: true,
              input: { kind: 'approval' },
            },
          ],
        },
        { budget: '1250.75', launch: 'approved' },
      ),
    ).toEqual({
      response: 'Completed 2 structured campaign input fields.',
      structuredValue: {
        kind: 'form',
        values: [
          {
            fieldId: 'budget',
            value: { kind: 'money', amountMinor: 125075, currency: 'USD' },
          },
          { fieldId: 'launch', value: { kind: 'approval', approved: true } },
        ],
      },
    });
  });

  it('opens and focuses a deep-linked request with its delivery fallback visible', async () => {
    const { getByText } = render(
      <GoalEvidenceRail
        goal={goal}
        currentUserId="user_1"
        focusedRequestId="request_1"
        onAskTeammate={mock(async () => true)}
        onRespondToRequest={mock(async () => true)}
        onRegisterEvidence={mock(async () => 'attachment_1')}
      />,
    );

    const requestTitle = await waitFor(() => getByText('Confirm the launch date'));
    expect(requestTitle.closest('li')?.className).toContain('ring-primary/40');
    expect(getByText('In-app fallback')).toBeTruthy();
    expect(getByText(/No routable Slack or Teams identity/)).toBeTruthy();
  });

  it('shares a stored photo as evidence even when no still of it could be made', async () => {
    const onRegisterEvidence = mock(async () => 'attachment_1');
    const request = { ...goal.inputRequests[0], expectedResponse: { kind: 'evidence' as const } };
    render(
      <GoalEvidenceRail
        goal={{ ...goal, inputRequests: [request] as GoalWorkspaceView['inputRequests'] }}
        currentUserId="user_1"
        focusedRequestId="request_1"
        onAskTeammate={mock(async () => true)}
        onRespondToRequest={mock(async () => true)}
        onRegisterEvidence={onRegisterEvidence}
      />,
    );
    fireEvent.click(await waitFor(() => screen.getByRole('button', { name: 'Respond' })));
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(['x'], 'photo.heic')] } });
    });
    await waitFor(() => screen.getByText('photo.heic · ready'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share response' }));
    });

    expect(onRegisterEvidence).toHaveBeenCalledWith({
      requestId: 'request_1',
      sourceStoragePath: 'brand_1/asset-1/photo.heic',
      filename: 'photo.heic',
    });
  });
});

describe('localized structured goal amounts', () => {
  for (const [locale, money, number, foreign] of [
    ['en', '1,250.75', '-1,250.75', '1250,75'],
    ['pt-BR', '1.250,75', '-1.250,75', '1250.75'],
    ['es', '1.250,75', '-1.250,75', '1250.75'],
  ] as const) {
    it(`preserves currency and stored values for ${locale}`, () => {
      expect(
        buildStructuredGoalResponse({ kind: 'money', currency: 'USD' }, money, locale)
          ?.structuredValue,
      ).toEqual({ kind: 'money', amountMinor: 125075, currency: 'USD' });
      expect(
        buildStructuredGoalResponse({ kind: 'money', currency: 'BRL' }, money, locale)
          ?.structuredValue,
      ).toEqual({ kind: 'money', amountMinor: 125075, currency: 'BRL' });
      expect(
        buildStructuredGoalResponse({ kind: 'money', currency: 'USD' }, foreign, locale),
      ).toBeNull();
      expect(parseGoalNumericInput(number, locale)).toBe(-1250.75);
      expect(parseGoalNumericInput(foreign, locale)).toBeNull();
      expect(parseGoalNumericInput('1,23,456', locale)).toBeNull();
    });
  }
});
