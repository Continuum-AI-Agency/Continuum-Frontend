'use client';

import type { CustomField } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { displayCustomField } from './seededLabels';

/**
 * The brand's fields as the viewer reads them (see displayCustomField); none while they load.
 * Keep the stored list for anything that writes a field back or finds one by its stored name.
 */
export function useDisplayCustomFields(
  fields: readonly CustomField[] | null | undefined,
): CustomField[] {
  const translate = useTranslations('library');
  return useMemo(
    () => (fields ?? []).map((field) => displayCustomField(field, translate)),
    [fields, translate],
  );
}
