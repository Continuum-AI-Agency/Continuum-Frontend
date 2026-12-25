import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { PhotoProjectWorkspace } from '@/components/photo-studio/PhotoProjectWorkspace';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const projectIdSchema = z.string().uuid();

// Only the brand is read here. The document itself is loaded by the workspace on mount: a page
// restored by the browser's Back button would otherwise start from an old copy.
async function PhotoProjectContent({ params }: { params: Promise<{ projectId: string }> }) {
  const projectId = projectIdSchema.safeParse((await params).projectId);
  if (!projectId.success) notFound();

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .schema('brand_profiles')
    .from('canvas_workflows')
    .select('brand_profile_id')
    .eq('id', projectId.data)
    .maybeSingle();
  if (!data) notFound();

  return <PhotoProjectWorkspace projectId={projectId.data} brandId={data.brand_profile_id} />;
}

export default function PhotoProjectPage(props: { params: Promise<{ projectId: string }> }) {
  return (
    <Suspense fallback={null}>
      <PhotoProjectContent {...props} />
    </Suspense>
  );
}
