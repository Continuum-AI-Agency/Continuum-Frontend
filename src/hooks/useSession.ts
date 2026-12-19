'use client';

import type { Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

// undefined is still hydrating. INITIAL_SESSION supplies the first value, including null.
let session: Session | null | undefined;
const listeners = new Set<() => void>();
let disconnect: (() => void) | undefined;

function subscribe(notify: () => void) {
  if (!disconnect) {
    let active = true;
    const {
      data: { subscription },
    } = createSupabaseBrowserClient().auth.onAuthStateChange((_event, next) => {
      if (!active) return;
      session = next;
      for (const listener of listeners) listener();
    });
    disconnect = () => {
      active = false;
      session = undefined;
      subscription.unsubscribe();
    };
  }
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) {
      disconnect?.();
      disconnect = undefined;
    }
  };
}

export function useSession() {
  const current = useSyncExternalStore(
    subscribe,
    () => session,
    () => undefined,
  );
  return {
    session: current ?? null,
    user: current?.user ?? null,
    isLoading: current === undefined,
  };
}
