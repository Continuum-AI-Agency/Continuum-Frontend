'use client';

import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useRef, useState } from 'react';
import { toast } from '@/components/ui/toast-imperative';
import { type RenderFontScope, uploadTemplateFontFiles } from '@/lib/library/templateSources';

// «Subir fuentes» where a render was refused for faces (cq B61): store each file under the
// PostScript name it carries — the name a template asks for — say what landed, and ask the render
// again once something did. The render's own upload is open to every brand member (owner decision
// 2026-12-30); the role sentence is only for a Backend that still sends it to the editors' upload.

export function useMissingFontsUpload(
  brandId: string | null | undefined,
  onStored: () => void,
  render?: RenderFontScope | null,
) {
  const translateUi = useUiTranslations('forge');
  const [uploading, setUploading] = useState(false);
  const stored = useRef(onStored);
  stored.current = onStored;
  const templateKey = render?.templateKey;
  const bindingId = render?.bindingId ?? null;

  const upload = useCallback(
    async (files: File[]) => {
      if (!brandId || !files.length) return;
      setUploading(true);
      try {
        const result = await uploadTemplateFontFiles(
          brandId,
          files,
          templateKey ? { templateKey, bindingId } : undefined,
        );
        if (result.stored.length)
          toast.success(
            translateUi('fonts_added_value0_664da924', { value0: result.stored.join(', ') }),
          );
        if (result.forbidden) toast.error(translateUi('missingFontsUploadForbidden'));
        else if (result.refused.length)
          toast.error(
            translateUi('fonts_not_added_value0_aec8462a', { value0: result.refused.join('; ') }),
          );
        if (result.stored.length) stored.current();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : translateUi('could_not_add_font_files_a61e6ea0'),
        );
      } finally {
        setUploading(false);
      }
    },
    [brandId, templateKey, bindingId, translateUi],
  );

  return { upload, uploading };
}
