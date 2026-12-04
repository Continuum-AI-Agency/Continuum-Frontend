'use client';

// Bring-your-own ElevenLabs key, per brand. The key goes to the Backend once, is verified
// against ElevenLabs and stored encrypted; this card only ever sees its last four characters.
import type { ElevenLabsKeyStatus } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Pill } from '@/components/kibo-ui/pill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { elevenLabsApi } from '@/lib/api/elevenlabs.client';
import { ApiError } from '@/lib/api/errors';

type LoadState = 'loading' | 'ready' | 'error';

export function ElevenLabsKeySection({ brandId }: { brandId: string | null }) {
  const tUi = useTranslations('settings');
  const [state, setState] = useState<LoadState>('loading');
  const [status, setStatus] = useState<ElevenLabsKeyStatus | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!brandId) return;
    setState('loading');
    try {
      setStatus(await elevenLabsApi.keyStatus(brandId));
      setState('ready');
    } catch {
      setState('error');
    }
  }, [brandId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!brandId) return <p className="text-sm text-muted-foreground">{tUi('m_7dd8f1cc04')}</p>;
  if (state === 'loading')
    return <p className="text-sm text-muted-foreground">{tUi('m_23964c9529')}</p>;
  if (state === 'error') {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-muted-foreground">{tUi('m_94f04c9c4c')}</p>
        <Button variant="secondary" onClick={() => void load()}>
          {tUi('m_9f5cd8a2e8')}
        </Button>
      </div>
    );
  }

  const connect = async () => {
    setBusy(true);
    setSaveError(null);
    try {
      setStatus(await elevenLabsApi.connectKey(brandId, apiKey.trim()));
      setApiKey('');
    } catch (error) {
      setSaveError(
        error instanceof ApiError && error.status === 422
          ? tUi('m_6b1dab223c')
          : tUi('m_0b3c4a6d2c'),
      );
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      setStatus(await elevenLabsApi.disconnectKey(brandId));
    } catch {
      setSaveError(tUi('m_0b3c4a6d2c'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex max-w-xl flex-col gap-3">
      {status?.connected ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Pill variant="success">{tUi('m_ecbf3da29d', { hint: status.keyHint ?? '••••' })}</Pill>
          {status.tier ? (
            <span className="text-muted-foreground">
              {tUi('m_ec58c33894', { tier: status.tier })}
            </span>
          ) : null}
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void disconnect()}>
            {tUi('m_8fa650f09c')}
          </Button>
        </div>
      ) : null}
      {status?.connected && !status.ownedByCaller ? (
        <p className="text-xs text-muted-foreground">{tUi('m_07d554f513')}</p>
      ) : null}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void connect();
        }}
      >
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          placeholder={tUi('m_3bcc3a713e')}
          aria-label={tUi('m_c44ab480a6')}
        />
        <Button type="submit" disabled={busy || apiKey.trim().length < 20}>
          {status?.connected ? tUi('m_7d9a4f9f99') : tUi('m_afc1655c9a')}
        </Button>
      </form>
      {saveError ? <p className="text-sm text-destructive">{saveError}</p> : null}
      <p className="text-xs text-muted-foreground">
        {tUi('m_d95cebaef5')} {tUi('m_59232113a9')}
      </p>
    </div>
  );
}
