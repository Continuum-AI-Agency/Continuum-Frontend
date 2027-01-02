'use client';

// React Query reads and the one write of the Marca Uno dashboard. The payload is recomputed
// once a day (07:40 Mexico City), so a long freshness window is honest; the config is what
// the edit panel writes, and a save replaces the cached copy with the server's answer.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  getClientCrmConfig,
  getClientCrmDashboard,
  putClientCrmConfig,
} from '@/lib/api/clientCrm.client';
import type { ClientCrmPilotConfig } from '@/lib/api/clientCrm.contracts';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import { useBrandRole } from '@/lib/library/useBrandRole';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const clientCrmQueryKeys = {
  dashboard: (brandId: string) => ['client-crm', 'dashboard', brandId] as const,
  config: (brandId: string) => ['client-crm', 'config', brandId] as const,
};

export function useClientCrmDashboard(brandId: string) {
  return useQuery({
    queryKey: clientCrmQueryKeys.dashboard(brandId),
    queryFn: ({ signal }) => getClientCrmDashboard(brandId, signal),
    staleTime: FIFTEEN_MINUTES,
  });
}

export function useClientCrmConfig(brandId: string) {
  return useQuery({
    queryKey: clientCrmQueryKeys.config(brandId),
    queryFn: ({ signal }) => getClientCrmConfig(brandId, signal),
    staleTime: FIFTEEN_MINUTES,
  });
}

export function useSaveClientCrmConfig(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (config: ClientCrmPilotConfig) => putClientCrmConfig(brandId, config),
    onSuccess: (saved) => {
      queryClient.setQueryData(clientCrmQueryKeys.config(brandId), saved);
    },
  });
}

/** Whether the signed-in user is Continuum staff (an app admin). Read from the local session,
 *  no network call; false until it resolves. */
function useIsContinuumStaff(): boolean {
  const [isStaff, setIsStaff] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void createSupabaseBrowserClient()
      .auth.getSession()
      .then(({ data }) => {
        if (!cancelled) setIsStaff(isAdminUser(data.session?.user));
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return isStaff;
}

/** Continuum staff and the brand's owners/admins may edit the pilot config. Presentation only:
 *  PUT <module prefix>/config refuses anyone else with a 403, which the panel reports. */
export function useCanEditClientCrmConfig(brandId: string): boolean {
  const role = useBrandRole(brandId);
  const isStaff = useIsContinuumStaff();
  return isStaff || role === 'owner' || role === 'admin';
}
