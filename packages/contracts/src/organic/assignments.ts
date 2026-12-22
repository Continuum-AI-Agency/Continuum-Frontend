import { z } from 'zod';
import { agentMentionReferenceSchema } from '../streaming/agent-references';
import { organicPostingAccountsSchema } from './account-scope';
import { parsePlannerDayId, plannerDayIdSchema, plannerTimeZoneSchema } from './planner-schedule';

export const agentDaySchema = plannerDayIdSchema.refine((day) => !!parsePlannerDayId(day));
export const plannerSelectionSchema = z.array(agentDaySchema).max(31);
export const organicPerformanceSignalSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('decline'),
      since: agentDaySchema,
      until: agentDaySchema,
      current: z.number().positive(),
      previous: z.number().positive(),
      posts: z.number().int().min(3),
      priorPosts: z.number().int().min(3),
    })
    .strict(),
  z
    .object({
      kind: z.literal('competitor'),
      label: z.string().max(160),
      posts: z.number().int().positive(),
      outliers: z.number().int().nonnegative(),
      lift: z.number().positive(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('outcome'),
      platform: z.string().max(40),
      postId: z.string().min(1).max(200),
      date: agentDaySchema,
      label: z.string().max(160),
      interactions: z.number().nonnegative(),
      median: z.number().positive(),
    })
    .strict(),
]);
export type OrganicPerformanceSignal = z.infer<typeof organicPerformanceSignalSchema>;

export const ORGANIC_ASSIGNMENTS_ROUTE = '/api/organic/agent/assignments';
export const assignmentIdSchema = z.string().uuid();
export const assignmentRoleSchema = z.enum(['competitor', 'metrics', 'creative', 'review']);
export type AssignmentRole = z.infer<typeof assignmentRoleSchema>;
export const assignmentPhaseSchema = z.enum([
  'queued',
  'running',
  'waiting',
  'paused',
  'committing',
  'complete',
  'failed',
  'cancelled',
  'uncertain',
]);
const minor = z.number().int().nonnegative().safe();
const key = z.string().trim().min(1).max(200);
const scope = z.object({ brandId: z.string().uuid(), sessionId: key });
const existing = scope.extend({ id: z.string().uuid(), revision: z.number().int().positive() });
export const assignmentBriefSchema = z
  .object({
    objective: z.string().trim().min(1).max(3200),
    roles: z.array(assignmentRoleSchema).min(1).max(4),
  })
  .strict();
export const assignmentCommandSchema = z.discriminatedUnion('action', [
  scope
    .extend({
      action: z.literal('list'),
      includeSignals: z.literal(true).optional(),
      // With the caller's revisions the reply is held until they differ, or a short bound passes.
      known: z
        .array(existing.pick({ id: true, revision: true }).strict())
        .max(25)
        .optional(),
    })
    .strict(),
  scope
    .extend({
      action: z.literal('start'),
      requestId: z.string().uuid(),
      weekStart: agentDaySchema.optional(),
      timezone: plannerTimeZoneSchema.optional(),
      selectedDates: plannerSelectionSchema.optional(),
      ...assignmentBriefSchema.shape,
      references: z.array(agentMentionReferenceSchema).max(32).optional(),
      postingAccountIds: organicPostingAccountsSchema.optional(),
      accounts: z.record(key, key).optional(),
      budgetMinor: minor.positive().optional(),
    })
    .strict(),
  existing
    .extend({
      action: z.literal('control'),
      command: z.enum(['pause', 'resume', 'cancel', 'retry']),
    })
    .strict(),
  existing
    .extend({ action: z.literal('direct'), instruction: z.string().trim().min(1).max(1200) })
    .strict(),
  existing.extend({ action: z.literal('budget'), budgetMinor: minor }).strict(),
]);
export const assignmentReportSchema = z
  .object({
    role: assignmentRoleSchema,
    summary: z.string().max(6000),
    inputTokens: minor,
    outputTokens: minor,
    cacheHits: minor,
    cachedInputTokens: minor,
  })
  .strict();
export const assignmentSchema = z
  .object({
    id: z.string().uuid(),
    revision: z.number().int().positive(),
    phase: assignmentPhaseSchema,
    objective: assignmentBriefSchema.shape.objective,
    pending: z.array(assignmentRoleSchema),
    reports: z.array(assignmentReportSchema).max(12),
    question: z.string().max(900).optional(),
    activity: z.array(z.object({ at: z.string(), detail: z.string().max(260) })).max(40),
    budgetMinor: minor,
    reservedMinor: minor,
    runId: z.string().optional(),
    proposal: z
      .object({
        id: z.string().uuid(),
        roomId: z.string().uuid(),
        revision: minor,
        maximumMinor: minor.nullable(),
      })
      .optional(),
    updatedAt: z.string(),
  })
  .strict();
export const assignmentsResponseSchema = z
  .object({
    assignments: z.array(assignmentSchema),
    signals: z.array(organicPerformanceSignalSchema).max(7).optional(),
  })
  .strict();
export type OrganicAssignment = z.infer<typeof assignmentSchema>;
export type AssignmentCommand = z.infer<typeof assignmentCommandSchema>;
