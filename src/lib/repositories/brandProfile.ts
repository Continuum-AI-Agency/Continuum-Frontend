import { type BrandMemberRow, fetchBrandMembers } from '@/lib/brands/members';
import { setActiveBrandPreference } from '@/lib/brands/preferences';
import {
  type BrandProfileDetails,
  fetchBrandProfileDetails,
  invokeDeleteBrandProfile,
} from '@/lib/brands/profile';
import {
  createBrandProfile,
  deleteBrandFromMetadata,
  renameBrandProfile,
} from '@/lib/onboarding/storage';

export type BrandSummary = {
  id: string;
  name: string;
  completed: boolean;
  logoPath?: string | null;
  logoUrl?: string | null;
  isPending?: boolean;
};

export interface BrandProfileRepository {
  switchActiveBrand(brandId: string): Promise<void>;
  renameBrand(brandId: string, name: string): Promise<void>;
  createBrand(name?: string): Promise<{ brandId: string }>;
  deleteBrand(brandId: string): Promise<string | null>;
  fetchProfile(brandId: string): Promise<BrandProfileDetails | null>;
  fetchMembers(brandId: string): Promise<BrandMemberRow[]>;
}

export function createSupabaseBrandProfileRepository(): BrandProfileRepository {
  return {
    async switchActiveBrand(brandId: string) {
      await setActiveBrandPreference(brandId);
    },
    async renameBrand(brandId: string, name: string) {
      await renameBrandProfile(brandId, name);
    },
    async createBrand(name?: string) {
      const { brandId } = await createBrandProfile(name);
      return { brandId };
    },
    async deleteBrand(brandId: string): Promise<string | null> {
      await invokeDeleteBrandProfile(brandId);
      const { nextActiveBrandId } = await deleteBrandFromMetadata(brandId);
      return nextActiveBrandId ?? null;
    },
    async fetchProfile(brandId: string): Promise<BrandProfileDetails | null> {
      return fetchBrandProfileDetails(brandId);
    },
    async fetchMembers(brandId: string): Promise<BrandMemberRow[]> {
      return fetchBrandMembers(brandId);
    },
  };
}

export function createBrandProfileRepository(): BrandProfileRepository {
  return createSupabaseBrandProfileRepository();
}
