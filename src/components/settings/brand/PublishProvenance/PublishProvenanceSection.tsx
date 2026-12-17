'use client';

// Owner-only brand setting: publish still images as a re-encoded copy without EXIF, XMP,
// IPTC or C2PA. The switch always shows the server's value: a toggle disables it until the
// Backend answers, and a refusal leaves the last confirmed value in place. The Backend
// enforces owner-only and audits every change; `canChange` only decides what this UI offers.
// Hidden until PUBLISH_PROVENANCE_RELEASED (@continuum/contracts) is flipped on legal sign-off.

import {
  PUBLISH_SETTINGS_ROUTE,
  type PublishSettingsResponse,
  publishSettingsResponseSchema,
  publishSettingsUpdateSchema,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useId, useState } from 'react';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { ApiError } from '@/lib/api/errors';
import { http } from '@/lib/api/http';

type LoadState = 'loading' | 'ready' | 'error';

function readPublishSettings(brandId: string): Promise<PublishSettingsResponse> {
  return http.request<PublishSettingsResponse>({
    path: `${PUBLISH_SETTINGS_ROUTE}?brandId=${encodeURIComponent(brandId)}`,
    schema: publishSettingsResponseSchema,
  });
}

function writePublishSettings(
  brandId: string,
  stripAiMetadata: boolean,
): Promise<PublishSettingsResponse> {
  return http.request<PublishSettingsResponse>({
    path: PUBLISH_SETTINGS_ROUTE,
    method: 'PUT',
    schema: publishSettingsResponseSchema,
    body: publishSettingsUpdateSchema.parse({ brandId, stripAiMetadata }),
  });
}

export function PublishProvenanceSection({ brandId }: { brandId: string | null }) {
  const tUi = useTranslations('settings');
  const switchLabelId = useId();
  const [state, setState] = useState<LoadState>('loading');
  const [settings, setSettings] = useState<PublishSettingsResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      if (!brandId) return;
      setState('loading');
      try {
        const loaded = await readPublishSettings(brandId);
        if (!isCurrent()) return;
        setSettings(loaded);
        setState('ready');
      } catch (error) {
        if (!isCurrent()) return;
        console.error('[PublishProvenanceSection] load failed', error);
        setState('error');
      }
    },
    [brandId],
  );

  useEffect(() => {
    let current = true;
    void load(() => current);
    return () => {
      current = false;
    };
  }, [load]);

  const save = async (stripAiMetadata: boolean) => {
    if (!brandId || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      setSettings(await writePublishSettings(brandId, stripAiMetadata));
    } catch (error) {
      console.error('[PublishProvenanceSection] save failed', error);
      setSaveError(
        error instanceof ApiError && error.status === 403
          ? tUi('m_58b9799e31')
          : tUi('m_d8a44f3ed9'),
      );
    } finally {
      setSaving(false);
    }
  };

  let body: ReactNode;
  if (!brandId) {
    body = <p className="text-sm text-muted-foreground">{tUi('m_a790cd59ae')}</p>;
  } else if (state === 'loading') {
    body = <p className="text-sm text-muted-foreground">{tUi('m_a5054a2d75')}</p>;
  } else if (state === 'error' || !settings) {
    body = (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-muted-foreground">{tUi('m_91c1f297aa')}</p>
        <Button variant="secondary" onClick={() => void load()}>
          {tUi('m_9bbcc7b269')}
        </Button>
      </div>
    );
  } else {
    body = (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card/20 p-3">
          <div className="min-w-0">
            <p id={switchLabelId} className="text-sm font-medium">
              {tUi('m_f4bc281575')}
            </p>
            {settings.canChange ? null : (
              <p className="text-xs text-muted-foreground">{tUi('m_58b9799e31')}</p>
            )}
          </div>
          <Switch
            data-testid="publish-strip-ai-metadata"
            aria-labelledby={switchLabelId}
            checked={settings.stripAiMetadata}
            disabled={!settings.canChange || saving}
            onCheckedChange={(next) => void save(next)}
          />
        </div>
        {saveError ? (
          <p role="alert" className="text-sm text-destructive">
            {saveError}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <SettingsSection title={tUi('m_0bfc10a242')} description={tUi('m_c2d1ad9e68')}>
      {body}
      <div className="space-y-1.5 text-xs text-muted-foreground">
        <p>{tUi('m_7eaa497103')}</p>
        <p>{tUi('m_d6352b89a6')}</p>
        <p>{tUi('m_2f469d5842')}</p>
      </div>
    </SettingsSection>
  );
}
