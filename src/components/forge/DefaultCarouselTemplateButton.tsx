'use client';

// "Use for carousels": makes this Forge template the brand's default carousel template, the one
// every carousel realize paints its slides through (title, key point, CTA, the brand logo).
// Clicking it on the current default clears it. Owner/admin/operator only — the Backend refuses
// anyone else, and the toast says so.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { GalleryHorizontal } from '@/components/icons';
import { Pill } from '@/components/kibo-ui/pill';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast-imperative';
import { ApiError } from '@/lib/api/errors';
import {
  carouselTemplateQueryKey,
  clearDefaultCarouselTemplate,
  fetchDefaultCarouselTemplate,
  setDefaultCarouselTemplate,
} from '@/lib/organic/carouselTemplate';

export function DefaultCarouselTemplateButton({
  brandId,
  templateKey,
}: {
  brandId: string;
  templateKey: string;
}) {
  const t = useTranslations('forge');
  const queryClient = useQueryClient();
  const queryKey = carouselTemplateQueryKey(brandId);
  const { data: current, isPending } = useQuery({
    queryKey,
    queryFn: () => fetchDefaultCarouselTemplate(brandId),
  });
  const isDefault = current?.templateKey === templateKey;
  const change = useMutation({
    mutationFn: async () => {
      if (isDefault) await clearDefaultCarouselTemplate(brandId);
      else await setDefaultCarouselTemplate({ brandId, templateKey });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      toast.success(
        isDefault ? t('carousel_template_cleared_5b1e0c2a') : t('carousel_template_set_8d41f7e3'),
      );
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 403)
        toast.error(t('carousel_template_role_required_2c9a6b14'));
      else if (error instanceof ApiError && error.status === 422)
        toast.error(t('carousel_template_not_usable_7f3d2e91'));
      else toast.error(t('carousel_template_failed_4a6c8d02'));
    },
  });

  return (
    <>
      {isDefault ? (
        <Pill variant="secondary" className="gap-1.5">
          <GalleryHorizontal className="size-3.5" aria-hidden />
          {t('carousel_template_badge_e2b7c5f0')}
        </Pill>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={isPending || change.isPending}
        onClick={() => change.mutate()}
        title={t('carousel_template_hint_9c0e1b3d')}
      >
        {isDefault ? t('carousel_template_clear_6e2f9a17') : t('carousel_template_use_31d8b4c6')}
      </Button>
    </>
  );
}
