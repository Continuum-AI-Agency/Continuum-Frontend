'use client';

import type { JainaHyperframeSet } from '@continuum/contracts';
import * as React from 'react';
import { useJainaBrandScope } from '@/lib/jaina/brandScope';
import { signHyperframeAsset } from '@/lib/organic/hyperframeSign';

type JainaOptimizerHyperframesProps = {
  sets: JainaHyperframeSet[];
};

const frameKey = (frame: JainaHyperframeSet['frames'][number]) => `${frame.bucket}\u0000${frame.path}`;

export function JainaOptimizerHyperframes({ sets }: JainaOptimizerHyperframesProps) {
  const brandId = useJainaBrandScope()?.brandId;
  const frames = sets.flatMap((set) => set.frames);
  const framesRef = React.useRef(frames);
  framesRef.current = frames;
  const pointerKey = JSON.stringify({
    brandId,
    pointers: frames.map(frameKey),
  });
  const [signedUrls, setSignedUrls] = React.useState<Map<string, string>>(() => new Map());
  const [signing, setSigning] = React.useState(true);

  React.useEffect(() => {
    let current = true;
    setSignedUrls(new Map());
    setSigning(true);

    if (!brandId || frames.length === 0) {
      setSigning(false);
      return () => {
        current = false;
      };
    }

    void Promise.all(
      framesRef.current.map(async (frame) => {
        const url = await signHyperframeAsset({ brandId, bucket: frame.bucket, path: frame.path });
        return [frameKey(frame), url] as const;
      }),
    ).then((results) => {
      if (!current) return;
      setSignedUrls(
        new Map(results.flatMap(([key, url]) => (url ? [[key, url] as const] : []))),
      );
      setSigning(false);
    });

    return () => {
      current = false;
    };
    // `pointerKey` captures all frame coordinates and the active brand without re-signing when
    // unrelated message prose updates during streaming.
  }, [brandId, pointerKey]);

  if (frames.length === 0) return null;

  return (
    <section className="space-y-2" aria-label="Optimizer HyperFrames">
      {sets.map((set) => (
        <div className="space-y-2" key={`${set.read_id}:${set.frames.map((frame) => frame.candidate_id).join(',')}`}>
          {set.frames.map((frame) => {
            const url = signedUrls.get(frameKey(frame));
            return (
              <article
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-card px-4 py-3"
                key={`${frame.bucket}:${frame.path}`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {frame.composition.replaceAll('_', ' ')} · {frame.detector.replaceAll('_', ' ')}
                  </p>
                  <p className="text-2xs text-muted-foreground">
                    {frame.candidate_id} · {frame.width} × {frame.height} · {frame.duration_seconds}s
                    {set.read_day ? ` · read ${set.read_day}` : ''}
                  </p>
                </div>
                {url ? (
                  <a
                    className="shrink-0 text-sm font-medium text-primary underline underline-offset-2"
                    href={url}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    Open HyperFrame
                  </a>
                ) : (
                  <span className="shrink-0 text-2xs text-muted-foreground" role="status">
                    {signing ? 'Preparing link…' : 'Artifact unavailable'}
                  </span>
                )}
              </article>
            );
          })}
        </div>
      ))}
    </section>
  );
}
