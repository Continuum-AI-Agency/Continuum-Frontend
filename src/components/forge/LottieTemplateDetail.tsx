'use client';

import type { LottieRenderResult, TemplateSourceSummary } from '@continuum/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fetchLottieTemplate, renderLottieTemplate } from '@/lib/library/lottieTemplates';

const formSchema = z.object({
  animationId: z.string().min(1),
  timeSec: z.number().nonnegative(),
  edits: z.record(z.string(), z.string()),
});
type Form = z.infer<typeof formSchema>;
const token = (key: string) => encodeURIComponent(key).replaceAll('.', '%2E');
const hex = (color: number[]) =>
  `#${color
    .slice(0, 3)
    .map((n) =>
      Math.round(n * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

export function LottieTemplateDetail({
  brandId,
  source,
  onBack,
}: {
  brandId: string;
  source: TemplateSourceSummary;
  onBack: () => void;
}) {
  const ui = useTranslations('forge');
  const view = useQuery({
    queryKey: ['lottie-template', brandId, source.assetId, source.versionId],
    queryFn: ({ signal }) => fetchLottieTemplate(brandId, source.assetId, signal),
  });
  const first = source.parse?.comps[0]?.name ?? 'main';
  const form = useForm<Form>({
    resolver: zodResolver(formSchema),
    defaultValues: { animationId: first, timeSec: 0, edits: {} },
  });
  const animationId = form.watch('animationId');
  const animation = view.data?.parse.lottie.animations.find((a) => a.id === animationId);
  const fields =
    view.data?.parse.lottie.fields.filter((f) => f.target.animationId === animationId) ?? [];
  const [result, setResult] = useState<LottieRenderResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const render = (format: 'png' | 'mp4') =>
    form.handleSubmit(async (input) => {
      if (!view.data) return;
      setBusy(true);
      setError(null);
      try {
        const values = Object.fromEntries(
          fields
            .filter((f) => f.exposed && input.edits[token(f.key)] !== undefined)
            .map((f) => {
              const value = input.edits[token(f.key)];
              return [
                f.key,
                f.kind === 'color'
                  ? [1, 3, 5]
                      .map((at) => Number.parseInt(value.slice(at, at + 2), 16) / 255)
                      .concat([1])
                  : value,
              ];
            }),
        );
        setResult(
          await renderLottieTemplate(source.assetId, {
            brandId,
            versionId: view.data.versionId,
            animationId: input.animationId,
            timeSec: input.timeSec,
            values,
            format,
          }),
        );
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : ui('lottie_302999f910'));
      } finally {
        setBusy(false);
      }
    })();

  return (
    <section className="space-y-5" aria-label={ui('lottie_2e3bfd8e9c')}>
      <div className="flex items-center gap-3">
        <Button variant="ghost" onClick={onBack}>
          {ui('lottie_76900f1bfd')}
        </Button>
        <h2 className="text-sm font-medium">
          {source.displayName || source.parse?.filename || ui('lottie_bce744ed44')}
        </h2>
      </div>
      {view.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {ui('lottie_435be9c4a6')}
        </p>
      ) : null}
      {view.error ? (
        <div role="alert">
          <p>{view.error.message}</p>
          <Button onClick={() => void view.refetch()}>{ui('lottie_d8b8392e2c')}</Button>
        </div>
      ) : null}
      {view.data ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void render('png');
          }}
          className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
        >
          <div className="space-y-4">
            <div className="flex min-h-64 items-center justify-center rounded-md border bg-muted/30">
              {result?.format === 'png' ? (
                <Image
                  unoptimized
                  width={result.width}
                  height={result.height}
                  src={result.url}
                  alt={ui('lottie_dc2a3290a9')}
                  className="max-h-[32rem] max-w-full object-contain"
                />
              ) : result?.format === 'mp4' ? (
                <video src={result.url} muted controls className="max-h-[32rem] max-w-full" />
              ) : (
                <p className="p-6 text-sm text-muted-foreground">{ui('lottie_25caa030c9')}</p>
              )}
            </div>
            {animation ? (
              <p className="text-xs text-muted-foreground">
                {ui('lottie_metadata', {
                  width: animation.width,
                  height: animation.height,
                  fps: animation.fps,
                  seconds: animation.durationSec.toFixed(2),
                })}
              </p>
            ) : null}
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                {ui('lottie_681d7d3a1c')}
              </summary>
              <ul className="mt-3 divide-y">
                {animation?.layers.map((layer, i) => (
                  <li
                    key={String(layer.id ?? i)}
                    className="flex justify-between gap-3 py-2 text-xs"
                  >
                    <span>{String(layer.name ?? ui('lottie_layer', { number: i + 1 }))}</span>
                    <span className="text-muted-foreground">{String(layer.kind ?? '')}</span>
                  </li>
                ))}
              </ul>
              <details className="mt-3">
                <summary className="cursor-pointer text-xs">{ui('lottie_aea7cdef3d')}</summary>
                <pre className="max-h-80 overflow-auto p-3 text-xs">
                  {JSON.stringify(animation, null, 2)}
                </pre>
              </details>
            </details>
          </div>
          <div className="space-y-4">
            <label className="block space-y-1 text-xs">
              <span>{ui('lottie_1dd10f244a')}</span>
              <select
                {...form.register('animationId')}
                className="h-9 w-full rounded-md border bg-background px-2"
              >
                {view.data.parse.lottie.animations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label htmlFor={`lottie-time-${source.assetId}`} className="block space-y-1 text-xs">
              <span>{ui('lottie_2333182fdf')}</span>
              <Input
                id={`lottie-time-${source.assetId}`}
                type="number"
                step={animation ? 1 / animation.fps : 0.01}
                min={0}
                max={animation ? Math.max(0, animation.durationSec - 1 / animation.fps) : 0}
                {...form.register('timeSec', { valueAsNumber: true })}
              />
            </label>
            {fields
              .filter((f) => f.exposed)
              .map((field) => (
                <label
                  key={field.key}
                  htmlFor={`lottie-field-${token(field.key)}`}
                  className="block space-y-1 text-xs"
                >
                  <span>{field.name}</span>
                  <Input
                    id={`lottie-field-${token(field.key)}`}
                    type={field.kind === 'color' ? 'color' : 'text'}
                    defaultValue={
                      field.kind === 'color'
                        ? hex(field.default as number[])
                        : String(field.default)
                    }
                    {...form.register(`edits.${token(field.key)}`)}
                  />
                </label>
              ))}
            {!fields.some((f) => f.exposed) ? (
              <p className="text-xs text-muted-foreground">{ui('lottie_d029faad53')}</p>
            ) : null}
            {error ? (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? ui('lottie_6241b61537') : ui('lottie_49bc3a3e2e')}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void render('mp4')}
              >
                {ui('lottie_dbf320c32c')}
              </Button>
            </div>
            {result ? (
              <a href={result.url} download className="text-sm underline underline-offset-4">
                {ui('lottie_download', { format: result.format.toUpperCase() })}
              </a>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}
