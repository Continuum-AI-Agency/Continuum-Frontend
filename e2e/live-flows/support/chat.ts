import type { Execution } from '@continuum/contracts';
import type { MockAnswer } from '../mock/backend';

// Jaina's answer as the facade streams it (AI SDK UI message stream, SSE): a sentence, then the
// plan card as a `data-jaina-execution-plan` part, the frame the Live chat draws as the approve
// card (LiveChat → ExecutionPlanCard). Invented words only.

const sse = (chunks: unknown[]) =>
  `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('')}data: [DONE]\n\n`;

export function planAnswer(plan: Execution, text: string): MockAnswer {
  return {
    status: 200,
    contentType: 'text/event-stream',
    headers: { 'x-vercel-ai-ui-message-stream': 'v1', 'cache-control': 'no-cache' },
    body: sse([
      { type: 'start', messageId: `msg-${plan.id.slice(-6)}` },
      { type: 'start-step' },
      { type: 'text-start', id: 'answer' },
      { type: 'text-delta', id: 'answer', delta: text },
      { type: 'text-end', id: 'answer' },
      {
        type: 'data-jaina-execution-plan',
        id: `execution:${plan.id}`,
        data: {
          partId: `execution:${plan.id}`,
          execution: plan,
          actions: ['approve_and_execute', 'edit', 'discard'],
          access: { canApprove: true, canPropose: true, canApproveAdmin: false },
        },
      },
      { type: 'finish-step' },
      { type: 'finish' },
    ]),
    mocked: true,
  };
}
