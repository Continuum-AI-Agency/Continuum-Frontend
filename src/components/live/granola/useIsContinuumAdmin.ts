'use client';

// Whether the signed-in person is Continuum staff (app_metadata.is_admin) — only to decide whether
// the Granola tab is shown. Never authority: every Granola route checks staff again, live.

import { useEffect, useState } from 'react';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export function useIsContinuumAdmin(): boolean {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void createSupabaseBrowserClient()
      .auth.getSession()
      .then(({ data }) => {
        if (!cancelled) setAdmin(isAdminUser(data.session?.user));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return admin;
}
