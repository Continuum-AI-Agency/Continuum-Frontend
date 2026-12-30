'use client';

import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useRef, useState } from 'react';
import { toast } from '@/components/ui/toast-imperative';
import { uploadTemplateFontFiles } from '@/lib/library/templateSources';

// «Subir fuentes» where a render was refused for faces (cq B61): store each file under the
// PostScript name it carries — the name a template asks for — say what landed, and ask the render
// again once something did. A role the Backend refuses (403) gets one sentence about the role.

export function useMissingFontsUpload(brandId: string | null | undefined, onStored: () => void) {
  const translateUi = useUiTranslations('forge');
  const [uploading, setUploading] = useState(false);
  const stored = useRef(onStored);
  stored.current = onStored;

  const upload = useCallback(
    async (files: File[]) => {
      if (!brandId || !files.length) return;
      setUploading(true);
      try {
        const result = await uploadTemplateFontFiles(brandId, files);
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
    [brandId, translateUi],
  );

  return { upload, uploading };
}
