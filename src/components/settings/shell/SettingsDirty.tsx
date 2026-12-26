'use client';

// Unsaved-changes guard for Settings. A card that holds edits it has not saved registers itself
// with useSettingsDirty(id, isDirty); while any card is dirty, leaving the section through the
// Settings nav asks first, and closing or reloading the tab gets the browser's own prompt.

import { useTranslations } from 'next-intl';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useRouter } from '@/i18n/navigation';

type SettingsDirtyValue = {
  setDirty: (id: string, dirty: boolean) => void;
  /** Runs `navigate` now, or after the member confirms leaving unsaved changes. */
  guard: (href: string) => boolean;
};

const SettingsDirtyContext = createContext<SettingsDirtyValue | null>(null);

export function SettingsDirtyProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('settings');
  const router = useRouter();
  const dirtyIds = useRef(new Set<string>());
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [anyDirty, setAnyDirty] = useState(false);

  const setDirty = useCallback((id: string, dirty: boolean) => {
    if (dirty) dirtyIds.current.add(id);
    else dirtyIds.current.delete(id);
    setAnyDirty(dirtyIds.current.size > 0);
  }, []);

  const guard = useCallback((href: string) => {
    if (dirtyIds.current.size === 0) return false;
    setPendingHref(href);
    return true;
  }, []);

  useEffect(() => {
    if (!anyDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  const value = useMemo(() => ({ setDirty, guard }), [setDirty, guard]);

  return (
    <SettingsDirtyContext.Provider value={value}>
      {children}
      <AlertDialog
        open={pendingHref !== null}
        onOpenChange={(open) => {
          if (!open) setPendingHref(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('unsavedTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('unsavedBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('unsavedStay')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const href = pendingHref;
                dirtyIds.current.clear();
                setAnyDirty(false);
                setPendingHref(null);
                if (href) router.push(href);
              }}
            >
              {t('unsavedLeave')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsDirtyContext.Provider>
  );
}

/** Marks this card dirty while `dirty` is true; clears it when the card unmounts. */
export function useSettingsDirty(id: string, dirty: boolean) {
  const context = useContext(SettingsDirtyContext);
  const setDirty = context?.setDirty;
  useEffect(() => {
    if (!setDirty) return;
    setDirty(id, dirty);
    return () => setDirty(id, false);
  }, [id, dirty, setDirty]);
}

/** For nav links: returns true (and opens the confirm) when leaving must wait for the member. */
export function useSettingsLeaveGuard(): (href: string) => boolean {
  const context = useContext(SettingsDirtyContext);
  return context?.guard ?? (() => false);
}
