'use client';

import type { MediaAsset, RenameAssetResult } from '@continuum/contracts';
import { useState } from 'react';

/**
 * The open asset under its new name. The grid refetches after a rename, but the detail holds the
 * copy it was handed, so the name is laid over that copy, and only that one: reopened from a fresh
 * grid, the asset names itself.
 */
export function useRenamedCopy(
  asset: MediaAsset | null,
): [MediaAsset | null, (renamed: RenameAssetResult) => void] {
  const [renamed, setRenamed] = useState<{ copy: MediaAsset; to: RenameAssetResult } | null>(null);
  const shown =
    asset && renamed?.copy === asset
      ? { ...asset, title: renamed.to.title, fileName: renamed.to.fileName }
      : asset;
  return [shown, (to) => asset && setRenamed({ copy: asset, to })];
}
