'use client';

import type {
  GoalStructuredResponseValue,
  UpsertGoalCapabilityRouteRequest,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, RefreshCw } from '@/components/icons';
import { Pill } from '@/components/kibo-ui/pill';
import { PageTopBar } from '@/components/navigation/PageTopBar';
import { Button, buttonVariants } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Link } from '@/i18n/navigation';
import type { GoalFocus } from '@/lib/goals/focus';
import type { GoalWorkspaceView } from '@/lib/goals/models';
import { goalArtifactProgress } from '@/lib/goals/models';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { GoalArtifactEditor } from './GoalArtifactEditor';
import { GoalArtifactManifest } from './GoalArtifactManifest';
import { GoalEvidenceRail } from './GoalEvidenceRail';
import { GoalExecutionStatus } from './GoalExecutionStatus';
import { GoalStatusPill } from './GoalStatusPill';

type GoalWorkspaceProps = {
  goal: GoalWorkspaceView;
  currentUserId: string;
  focus: GoalFocus | null;
  isSavingArtifact: boolean;
  saveArtifactError: string | null;
  onRefresh: () => void;
  onAskTeammate: (input: { targetUserId: string; prompt: string }) => Promise<boolean>;
  onRespondToRequest: (input: {
    requestId: string;
    response: string;
    structuredValue: GoalStructuredResponseValue;
    evidenceAttachmentIds: string[];
  }) => Promise<boolean>;
  onRegisterEvidence: (input: {
    requestId: string;
    sourceStoragePath: string;
    filename: string;
  }) => Promise<string | null>;
  onSaveArtifact: (input: {
    artifactId: string;
    markdown: string;
    expectedRevision: number;
  }) => Promise<boolean>;
  onArtifactAction: (input: {
    artifactId: string;
    versionId: string;
    action: 'approve' | 'changes' | 'accept' | 'promote';
  }) => Promise<void>;
  onSaveCapabilityRoute: (input: UpsertGoalCapabilityRouteRequest) => Promise<boolean>;
};

export function GoalWorkspace({
  goal,
  currentUserId,
  focus,
  isSavingArtifact,
  saveArtifactError,
  onRefresh,
  onAskTeammate,
  onRespondToRequest,
  onRegisterEvidence,
  onSaveArtifact,
  onArtifactAction,
  onSaveCapabilityRoute,
}: GoalWorkspaceProps) {
  const uiLocale = useLocale();

  const uiText = useTranslations('dashboard');
  const orderedArtifactIds = useMemo(() => goal.artifacts.map((artifact) => artifact.id), [goal]);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(
    focus?.kind === 'artifact' && orderedArtifactIds.includes(focus.id)
      ? focus.id
      : (orderedArtifactIds[0] ?? null),
  );
  const [mobileTab, setMobileTab] = useState(
    focus?.kind === 'request' ? 'activity' : focus?.kind === 'artifact' ? 'artifact' : 'manifest',
  );

  useEffect(() => {
    if (selectedArtifactId && orderedArtifactIds.includes(selectedArtifactId)) return;
    setSelectedArtifactId(orderedArtifactIds[0] ?? null);
  }, [orderedArtifactIds, selectedArtifactId]);

  useEffect(() => {
    if (!focus) return;
    if (focus.kind === 'artifact' && orderedArtifactIds.includes(focus.id)) {
      setSelectedArtifactId(focus.id);
      setMobileTab('artifact');
    }
    if (focus.kind === 'request') setMobileTab('activity');
  }, [focus, orderedArtifactIds]);

  const selectedArtifact =
    goal.artifacts.find((artifact) => artifact.id === selectedArtifactId) ?? null;
  const progress = goalArtifactProgress(goal.artifacts);

  const manifest = (
    <GoalArtifactManifest
      goal={goal}
      selectedArtifactId={selectedArtifactId}
      onSelectArtifact={setSelectedArtifactId}
    />
  );
  const artifact = (
    <GoalArtifactEditor
      artifact={selectedArtifact}
      isSaving={isSavingArtifact}
      saveError={saveArtifactError}
      onSave={onSaveArtifact}
      onAction={onArtifactAction}
    />
  );
  const evidence = (
    <GoalEvidenceRail
      goal={goal}
      currentUserId={currentUserId}
      focusedRequestId={focus?.kind === 'request' ? focus.id : null}
      onAskTeammate={onAskTeammate}
      onRespondToRequest={onRespondToRequest}
      onRegisterEvidence={onRegisterEvidence}
    />
  );

  return (
    <div className="flex h-[var(--app-content-h)] min-h-[var(--workspace-min-height,600px)] min-w-0 flex-col gap-[var(--app-shell-gap)] py-[var(--page-pad-block)]">
      {/* One bar: the way back, the goal's name and state, its progress and Refresh live in the
        app header. Who answers for it and when it last moved stay as the page's first line. */}
      <h1 className="sr-only">{goal.title}</h1>
      <PageTopBar
        testIdPrefix="goal"
        leading={
          <Link
            href="/goals"
            aria-label={uiText('m_1f4dc475bf')}
            title={uiText('m_1f4dc475bf')}
            className={buttonVariants({ size: 'icon-sm', variant: 'ghost' })}
          >
            <ArrowLeft className="size-3.5" />
          </Link>
        }
        title={goal.title}
        titleAddon={<GoalStatusPill status={goal.status} />}
        tools={
          <>
            <Pill variant="secondary" className="font-mono">
              {uiText.rich('sentence_0c1650969955', {
                v0: () => progress.accepted,
                v1: () => progress.total,
              })}
            </Pill>
            <Button type="button" size="sm" variant="outline" onClick={onRefresh}>
              <RefreshCw className="size-3.5" />
              {uiText('refresh_0e91610')}
            </Button>
          </>
        }
        phoneTools={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            onClick={onRefresh}
            aria-label={uiText('refresh_0e91610')}
            title={uiText('refresh_0e91610')}
          >
            <RefreshCw className="size-3.5" />
          </Button>
        }
      />
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <span>
          {goal.accountableHumanName
            ? uiText('m_14727aeefa', { v0: String(goal.accountableHumanName) })
            : uiText('no_accountable_teammate_assigned_f79cdb1')}
        </span>
        <span aria-hidden>·</span>
        <span>
          {uiText.rich('sentence_5f1f7fcaedd2', {
            v0: () => formatRelativeTime(goal.updatedAt, Date.now(), uiLocale),
          })}
        </span>
      </p>

      <GoalExecutionStatus goal={goal} onSaveCapabilityRoute={onSaveCapabilityRoute} />

      <div className="hidden min-h-0 flex-1 grid-cols-[minmax(0,0.8fr)_minmax(0,2fr)_minmax(0,1fr)] overflow-hidden rounded-lg border border-border/70 lg:grid">
        {manifest}
        {artifact}
        {evidence}
      </div>

      <Tabs
        value={mobileTab}
        onValueChange={setMobileTab}
        className="flex min-h-0 flex-1 flex-col lg:hidden"
      >
        <TabsList className="grid w-full shrink-0 grid-cols-3">
          <TabsTrigger value="manifest">{uiText('manifest_3c99f1f')}</TabsTrigger>
          <TabsTrigger value="artifact">{uiText('artifact_e06171a')}</TabsTrigger>
          <TabsTrigger value="activity">{uiText('activity_38da150')}</TabsTrigger>
        </TabsList>
        <TabsContent
          value="manifest"
          className="mt-2 min-h-0 flex-1 overflow-hidden rounded-lg border border-border/70"
        >
          {manifest}
        </TabsContent>
        <TabsContent
          value="artifact"
          className="mt-2 min-h-0 flex-1 overflow-hidden rounded-lg border border-border/70"
        >
          {artifact}
        </TabsContent>
        <TabsContent
          value="activity"
          className="mt-2 min-h-0 flex-1 overflow-hidden rounded-lg border border-border/70"
        >
          {evidence}
        </TabsContent>
      </Tabs>
    </div>
  );
}
