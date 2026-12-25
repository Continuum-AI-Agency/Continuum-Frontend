import { presentationEnvelopeSchema, templateSourceSummarySchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PresentationWorkspace from '../../src/components/forge/presentations/PresentationWorkspace';
import { ToastProvider } from '../../src/components/ui/ToastProvider';
import '../../src/app/globals.css';

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function Bench() {
  const [fixture, setFixture] = useState<{
    brandId: string;
    source: ReturnType<typeof templateSourceSummarySchema.parse>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void fetch('/__presentation_fixture')
      .then((response) => response.json())
      .then((value) =>
        setFixture({
          brandId: value.brandId,
          source: templateSourceSummarySchema.parse(value.source),
        }),
      )
      .catch((reason) => setError(String(reason)));
  }, []);
  useEffect(() => {
    if (!fixture) return;
    const inject = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const envelope = presentationEnvelopeSchema.parse(event.detail);
      client.setQueryData(
        [
          'forge',
          fixture.brandId,
          'presentation',
          fixture.source.assetId,
          fixture.source.versionId,
        ],
        envelope,
      );
    };
    window.addEventListener('forge-presentation-bench:envelope', inject);
    return () => window.removeEventListener('forge-presentation-bench:envelope', inject);
  }, [fixture]);
  if (error) return <p role="alert">{error}</p>;
  if (!fixture) return <p>Loading real local presentation fixture…</p>;
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <main className="mx-auto max-w-[1600px] p-4">
          <PresentationWorkspace
            brandId={fixture.brandId}
            source={fixture.source}
            onBack={() => undefined}
            onChanged={async () => undefined}
          />
        </main>
      </ToastProvider>
    </QueryClientProvider>
  );
}
const container = document.getElementById('root');
if (!container) throw new Error('Presentation bench root is missing.');
createRoot(container).render(<Bench />);
