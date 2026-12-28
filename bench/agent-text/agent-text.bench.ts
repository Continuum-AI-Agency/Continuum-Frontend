// What the renderer of agent text costs the main thread, in real Chrome with the real components.
//   bun bench/agent-text/build.ts <base>    in the base checkout
//   bun bench/agent-text/build.ts <head>    in this one
//   strobe bench bench/agent-text/agent-text.bench.ts --base <base> --head <head> --headless
// On a busy machine timings are refused; --check --noworse count.elements=0% still compares exactly.
import { bench, web } from '@hona/strobe';

// `page.eval` runs its function in the page, where page.tsx put these.
declare const agentText: Record<string, () => number>;

const op = (run: () => number) => ({
  primary: 'main.work',
  metrics: ['run.duration', 'count.elements'],
  run: ({ page }: { page: { eval: (run: () => number) => Promise<number> } }) => page.eval(run),
});

export default bench({
  targets: { page: web({ url: '/' }) },
  cases: {
    'stream an answer with judged figures': op(() => agentText.streamMarked()),
    'stream a plain answer': op(() => agentText.streamPlain()),
    'open a 30-answer transcript': op(() => agentText.openTranscript()),
    'stream under a 30-answer transcript': op(() => agentText.streamUnderTranscript()),
  },
});
