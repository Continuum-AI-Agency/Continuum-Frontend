'use server';

import type { z } from 'zod';
import type { PhotoProject } from '@/components/photo-studio/photoProject';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  createPhotoInputSchema,
  createPhotoProject,
  loadPhotoInputSchema,
  loadPhotoProject,
  type PhotoResult,
  type PhotoStoreContext,
  resolvePhotoInputSchema,
  resolvePhotoProject,
  savePhotoInputSchema,
  savePhotoProject,
} from './photoProjectStore';

async function run<Schema extends z.ZodType, T>(
  schema: Schema,
  input: unknown,
  operation: (context: PhotoStoreContext, input: z.output<Schema>) => Promise<PhotoResult<T>>,
): Promise<PhotoResult<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    console.error('[photo project] invalid request', parsed.error.issues);
    return { ok: false, code: 'failed' };
  }
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) return { ok: false, code: 'unauthorized' };
  return operation({ client, accessToken }, parsed.data);
}

export async function resolvePhotoProjectAction(
  input: z.input<typeof resolvePhotoInputSchema>,
): Promise<PhotoResult<string | null>> {
  return run(resolvePhotoInputSchema, input, resolvePhotoProject);
}

export async function createPhotoProjectAction(
  input: z.input<typeof createPhotoInputSchema>,
): Promise<PhotoResult<string>> {
  return run(createPhotoInputSchema, input, createPhotoProject);
}

export async function loadPhotoProjectAction(
  input: z.input<typeof loadPhotoInputSchema>,
): Promise<PhotoResult<PhotoProject>> {
  return run(loadPhotoInputSchema, input, loadPhotoProject);
}

export async function savePhotoProjectAction(
  input: z.input<typeof savePhotoInputSchema>,
): Promise<PhotoResult<PhotoProject>> {
  return run(savePhotoInputSchema, input, savePhotoProject);
}
