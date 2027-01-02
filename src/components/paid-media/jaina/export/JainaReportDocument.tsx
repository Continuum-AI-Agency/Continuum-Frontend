'use client';

import { Fragment } from 'react';
import type { CheckpointBlockV2, CheckpointReportV2 } from '@/lib/jaina/schemas';
import { type AnswerLanguage, answerLanguage } from '../answerLanguage';
import { AnswerLanguageProvider } from '../answerLanguageContext';
import { BlockRenderer } from '../blocks/BlockRenderer';
import { countBlockCitations } from '../blocks/citations';
import { EntityNamesProvider, entityNamesOf } from '../blocks/entityNames';
import { MediaMapProvider } from '../blocks/mediaText';
import { narrativeThreeOf } from '../blocks/narrativeShape';
import { JainaProse } from '../blocks/prose';
import {
  JainaJustificationSection,
  partitionReportBlocks,
  SectionLabel,
  stratumOfBlock,
} from '../components/JainaJustificationSection';
import {
  isAnswerTemplateBlock,
  TemplateExecutive,
  TemplateJustification,
} from '../templates/TemplateBlock';

// The paper layout for a Jaina report.
//
// It renders NODE BY NODE through the same `BlockRenderer` the chat uses, so a
// chart here is the same Recharts SVG the user was just looking at — vector, not a
// photograph of one. What this component adds over the chat card is the furniture a
// document needs and a conversation does not: a header that says what was measured
// and over what window, and a footer that says where the numbers came from. The body
// is split exactly as the chat splits it — the answer, then its Justification — so the
// paper and the screen read alike.

type JainaReportDocumentProps = {
  report: CheckpointReportV2;
  /** Respects the chat's per-module visibility toggles. */
  blocks: CheckpointBlockV2[];
  title?: string;
  generatedAt?: Date;
};

export type Period = { since: string | null; until: string | null; label: string | null };

/** Widest window any block was computed over — the report's real reporting period. */
export function resolvePeriod(blocks: CheckpointBlockV2[]): Period {
  let since: string | null = null;
  let until: string | null = null;
  let label: string | null = null;
  for (const block of blocks) {
    const period = block.provenance?.period;
    if (!period) continue;
    if (period.since && (!since || period.since < since)) since = period.since;
    if (period.until && (!until || period.until > until)) until = period.until;
    if (!label && period.requested_label) label = period.requested_label;
  }
  return { since, until, label };
}

export function formatPeriod(period: Period): string | null {
  if (period.label) return period.label;
  if (period.since && period.until) return `${period.since} — ${period.until}`;
  return period.since ?? period.until;
}

/** The entity the report is about, when the blocks agree on one. */
export function resolveEntityLabel(blocks: CheckpointBlockV2[]): string | null {
  const labels = new Set(
    blocks
      .map((block) => block.provenance?.entity_label)
      .filter((value): value is string => Boolean(value)),
  );
  return labels.size === 1 ? [...labels][0] : null;
}

/** The document's own chrome, in the answer's language (the blocks follow it too). */
const DOCUMENT_TEXT: Record<
  AnswerLanguage,
  {
    title: string;
    generated: (day: string) => string;
    computed: (computed: number, total: number) => string;
    citations: (count: number) => string;
  }
> = {
  es: {
    title: 'Informe de rendimiento',
    generated: (day) => `Generado el ${day}`,
    computed: (computed, total) =>
      `${computed} de ${total} ${total === 1 ? 'módulo calculado' : 'módulos calculados'} con datos en vivo`,
    citations: (count) => `${count} ${count === 1 ? 'cita' : 'citas'}`,
  },
  en: {
    title: 'Performance Report',
    generated: (day) => `Generated ${day}`,
    computed: (computed, total) => `${computed} of ${total} modules computed from live data`,
    citations: (count) => `${count} citations`,
  },
};

export function JainaReportDocument({
  report,
  blocks,
  title,
  generatedAt = new Date(),
}: JainaReportDocumentProps) {
  const period = resolvePeriod(blocks);
  const periodLabel = formatPeriod(period);
  const entityLabel = resolveEntityLabel(blocks);
  const citationCount = countBlockCitations(blocks);
  const computedCount = blocks.filter((block) => block.provenance?.source === 'computed').length;
  const hasMedia = report._meta.has_media && Object.keys(report.media_map).length > 0;
  const sections = partitionReportBlocks(blocks);
  const templateBlocks = sections.answer.filter(isAnswerTemplateBlock);
  const narrated = blocks.some(
    (block) => block.category === 'narrative' && narrativeThreeOf(block) !== null,
  );
  const language = answerLanguage(report);
  const text = DOCUMENT_TEXT[language];
  const entityNames = entityNamesOf(blocks);
  const renderExportBlock = (block: CheckpointBlockV2) => (
    <section
      key={block.block_id}
      className="jaina-export-block"
      data-block-id={block.block_id}
      data-category={block.category}
    >
      {isAnswerTemplateBlock(block) ? (
        <TemplateExecutive block={block} />
      ) : (
        <BlockRenderer block={block} isStreaming={false} />
      )}
    </section>
  );

  const document = (
    <div className="jaina-export-root" lang={report.language}>
      <header className="jaina-export-header">
        <div>
          <h1 className="jaina-export-title">{title ?? text.title}</h1>
          <p className="jaina-export-subtitle">
            {[entityLabel, report._meta.primary_scope].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="jaina-export-meta">
          {periodLabel ? <div>{periodLabel}</div> : null}
          <div>{text.generated(generatedAt.toISOString().split('T')[0])}</div>
        </div>
      </header>

      {/* The template's sentence is the executive answer; the summary would repeat it. */}
      {report.executive_summary && templateBlocks.length === 0 ? (
        <JainaProse
          content={report.executive_summary}
          className="jaina-export-summary text-sm leading-relaxed"
          mode="static"
        />
      ) : null}

      {sections.answer.length > 0 ? (
        <div data-report-section="answer">
          {sections.answer.map((block, index) => {
            const stratum = stratumOfBlock(block);
            const previous = index > 0 ? stratumOfBlock(sections.answer[index - 1]) : null;
            return (
              <Fragment key={block.block_id}>
                {stratum !== 'answer' && stratum !== previous ? (
                  <SectionLabel stratum={stratum} language={language} />
                ) : null}
                {renderExportBlock(block)}
              </Fragment>
            );
          })}
        </div>
      ) : null}

      <JainaJustificationSection
        blocks={sections.justification}
        language={language}
        fold={false}
        renderBlock={renderExportBlock}
        leading={
          templateBlocks.length > 0
            ? templateBlocks.map((block) => (
                <section
                  key={block.block_id}
                  className="jaina-export-block"
                  data-block-id={`${block.block_id}:justification`}
                  data-category={block.category}
                >
                  <TemplateJustification block={block} narrated={narrated} />
                </section>
              ))
            : undefined
        }
      />

      <footer className="jaina-export-footer">
        <span>
          {text.computed(computedCount, blocks.length)}
          {citationCount > 0 ? ` · ${text.citations(citationCount)}` : ''}
        </span>
        <span>Continuum · Jaina</span>
      </footer>
    </div>
  );

  // The blocks read their words from this context; the export mounts its own React root, so
  // without it every block fell back to English under a Spanish report.
  const localized = <AnswerLanguageProvider language={language}>{document}</AnswerLanguageProvider>;
  if (!hasMedia) return localized;
  return (
    <MediaMapProvider mediaMap={report.media_map}>
      <EntityNamesProvider names={entityNames}>{localized}</EntityNamesProvider>
    </MediaMapProvider>
  );
}

export default JainaReportDocument;
