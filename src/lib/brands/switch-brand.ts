import { switchActiveBrandAction } from '@/app/[locale]/(post-auth)/settings/actions';

export type SwitchBrandOptions = {
  targetBrandId?: string;
  activeBrandId?: string;
};

export async function switchBrand({
  targetBrandId,
  activeBrandId,
}: SwitchBrandOptions): Promise<boolean> {
  if (!targetBrandId) return false;
  if (targetBrandId === activeBrandId) return false;

  await switchActiveBrandAction(targetBrandId);
  return true;
}
