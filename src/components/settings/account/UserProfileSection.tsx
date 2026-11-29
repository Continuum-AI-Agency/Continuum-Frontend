'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { CurrentUserAvatar } from '@/components/current-user-avatar';
import { LanguageSelector } from '@/components/i18n/LanguageSelector';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/ToastProvider';
import { useCurrentUserAvatar } from '@/hooks/useCurrentUserAvatar';
import { useUiErrorMessage } from '@/i18n/errors';
import { useRouter } from '@/i18n/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

type UserProfileSectionProps = {
  email: string;
  name: string | null;
  lastSignIn: string | null;
};

export function UserProfileSection({ email, name, lastSignIn }: UserProfileSectionProps) {
  const uiLocale = useLocale();

  const uiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('settings');

  const { show } = useToast();
  const supabase = createSupabaseBrowserClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { user, avatarUrl, initials, refresh } = useCurrentUserAvatar();
  const [isUploading, setIsUploading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const router = useRouter();
  const [displayName, setDisplayName] = useState(name ?? '');
  const [isSavingName, setIsSavingName] = useState(false);
  const trimmedName = displayName.trim();

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleUploadAvatar = async (file?: File | null) => {
    if (!file || !user) return;
    const ext = file.name.split('.').pop() ?? 'jpg';
    const path = `avatars/${user.id}-${Date.now()}.${ext}`;
    setIsUploading(true);
    try {
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, file, { upsert: true });
      if (uploadError) throw uploadError;
      await supabase.auth.updateUser({ data: { avatar_url: path } });
      await refresh();
      show({
        title: tUi('m_46e014bb01'),
        description: tUi('m_12d6f0510d'),
        variant: 'success',
      });
    } catch (error) {
      show({
        title: tUi('m_835b2ab0d3'),
        description: error instanceof Error ? uiErrorMessage(error) : tUi('m_72f1d9c4ce'),
        variant: 'error',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveName = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trimmedName || trimmedName === name) return;
    setIsSavingName(true);
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: trimmedName } });
      if (error) throw error;
      await refresh();
      router.refresh();
      show({ title: tUi('displayNameSaved'), variant: 'success' });
    } catch (error) {
      show({
        title: tUi('displayNameSaveFailed'),
        description: error instanceof Error ? uiErrorMessage(error) : undefined,
        variant: 'error',
      });
    } finally {
      setIsSavingName(false);
    }
  };

  const formattedLastSignIn =
    mounted && lastSignIn ? new Date(lastSignIn).toLocaleString(uiLocale) : '—';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <CurrentUserAvatar size={64} />
        <div className="flex flex-col gap-2">
          <Button
            variant="outline"
            disabled={isUploading || !user}
            onClick={() => fileInputRef.current?.click()}
          >
            {isUploading
              ? tUi('m_d921a79afa')
              : avatarUrl
                ? tUi('m_60f2e98ebe')
                : tUi('m_eb634e962b')}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleUploadAvatar(e.target.files?.[0])}
          />
          <span className="text-xs text-muted-foreground">{tUi('m_8437665d25')}</span>
        </div>
      </div>
      <form onSubmit={handleSaveName} className="flex flex-col gap-2">
        <label htmlFor="settings-display-name" className="text-sm font-medium">
          {tUi('m_709a23220f')}
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            id="settings-display-name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            placeholder={initials ?? undefined}
            autoComplete="name"
            maxLength={120}
            className="min-w-[260px] max-w-sm"
            disabled={!user || isSavingName}
          />
          <Button
            type="submit"
            variant="outline"
            disabled={!user || isSavingName || !trimmedName || trimmedName === name}
          >
            {tUi('displayNameSave')}
          </Button>
        </div>
      </form>
      <LanguageSelector scope="account" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Detail label={tUi('m_84add5b295')} value={email} />
        <Detail label={tUi('m_a21f88b1fd')} value={formattedLastSignIn} />
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm break-all">{value}</span>
    </div>
  );
}
