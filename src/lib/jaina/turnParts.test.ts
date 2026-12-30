import { describe, expect, it } from 'bun:test';
import {
  agentDisplayName,
  failedLegsOf,
  jainaTurnFactsOf,
  lastLegOf,
  topicLabel,
  topicOfLegs,
} from './turnParts';

const route = (legs: string[], gated: string[] = []) => ({
  type: 'data-jaina-route',
  id: 'route',
  data: {
    threadId: 't1',
    mode: legs.length === 0 ? 'gated' : legs.length === 2 ? 'mixed' : legs[0],
    legs,
    gated,
    reason: { es: 'r', en: 'r' },
    confidence: 0.8,
    classifierMs: 2,
  },
});
const leg = (name: string, status: string, position: string | null = null, error?: string) => ({
  type: 'data-jaina-leg',
  id: `leg:${name}`,
  data: { leg: name, status, sessionId: 't1', position, ...(error ? { error } : {}) },
});
const plan = (product: string, planName: string) => ({
  type: 'data-jaina-plan-required',
  id: `plan:${product}`,
  data: {
    leg: product === 'paid_media' ? 'paid' : 'organic',
    product,
    planCode: product === 'paid_media' ? 'paid_media' : 'organic_studio',
    planName,
    locale: 'es',
    text: `Necesitas ${planName}.`,
    action: { kind: 'subscribe', href: `/settings/billing?need=${product}` },
  },
});

describe('jainaTurnFactsOf', () => {
  it('reads the route, the latest state of each leg, the plans and the organic frames', () => {
    const facts = jainaTurnFactsOf([
      route(['paid', 'organic']),
      leg('paid', 'running', 'lead'),
      leg('organic', 'running', 'append'),
      { type: 'text', text: 'a' },
      leg('paid', 'done', 'lead'),
      leg('organic', 'failed', 'append', 'upstream 503'),
      {
        type: 'data-jaina-organic',
        id: 'organic:e1',
        data: { type: 'ui.plan_card', data: { v: 1 } },
      },
      {
        type: 'data-jaina-organic',
        id: 'organic:e1',
        data: { type: 'ui.plan_card', data: { v: 2 } },
      },
      {
        type: 'data-jaina-organic',
        id: 'organic:e2',
        data: { type: 'job.progress', data: {}, seq: 4 },
      },
    ]);
    expect(facts.route?.mode).toBe('mixed');
    expect(facts.legs.map((part) => [part.leg, part.status])).toEqual([
      ['paid', 'done'],
      ['organic', 'failed'],
    ]);
    // A frame re-sent under the same part id replaces the earlier one where it stood.
    expect(facts.organic).toEqual([
      { partId: 'organic:e1', type: 'ui.plan_card', data: { v: 2 } },
      { partId: 'organic:e2', type: 'job.progress', data: {}, seq: 4 },
    ]);
  });

  it('keeps one plan per product', () => {
    const facts = jainaTurnFactsOf([
      route([], ['organic']),
      plan('organic_agent', 'Organic Plus'),
      plan('organic_agent', 'Organic Plus'),
    ]);
    expect(facts.plans.map((part) => part.product)).toEqual(['organic_agent']);
  });

  it('skips parts that do not parse, and is empty for an answer with none of its own', () => {
    const facts = jainaTurnFactsOf([
      { type: 'data-jaina-route', id: 'route', data: { mode: 'paid' } },
      { type: 'data-jaina-leg', id: 'leg:x', data: { leg: 'x', status: 'done' } },
      { type: 'data-jaina-organic', id: 'organic:bad', data: { type: '' } },
      null,
      'text',
    ]);
    expect(facts).toEqual({ route: null, legs: [], plans: [], organic: [], progress: null });
    expect(jainaTurnFactsOf([{ type: 'text', text: 'paid reload' }]).route).toBeNull();
  });
});

describe('lastLegOf', () => {
  it('is the leg that led a mixed turn, else the one that ran, else the one the plan stopped', () => {
    expect(
      lastLegOf(jainaTurnFactsOf([route(['paid', 'organic']), leg('organic', 'done', 'lead')])),
    ).toBe('organic');
    expect(lastLegOf(jainaTurnFactsOf([route(['organic'])]))).toBe('organic');
    expect(lastLegOf(jainaTurnFactsOf([leg('paid', 'done')]))).toBe('paid');
    expect(lastLegOf(jainaTurnFactsOf([route([], ['organic'])]))).toBe('organic');
    expect(lastLegOf(jainaTurnFactsOf([]))).toBeUndefined();
  });
});

describe('the two-beat progress part', () => {
  it('keeps the latest snapshot and skips one that does not parse', () => {
    const snapshot = (atMs: number, status: string) => ({
      type: 'data-jaina-progress',
      id: 'progress',
      data: {
        atMs,
        items: [
          {
            id: 'analysis:paid',
            kind: 'analysis',
            leg: 'paid',
            label: 'Tu pauta',
            status,
            startedMs: 0,
            etaMs: 50_000,
          },
        ],
      },
    });
    const facts = jainaTurnFactsOf([
      route(['paid']),
      snapshot(6_000, 'working'),
      snapshot(41_000, 'ready'),
    ]);
    expect(facts.progress?.atMs).toBe(41_000);
    expect(facts.progress?.items[0]?.status).toBe('ready');
    expect(jainaTurnFactsOf([snapshot(6_000, 'nonsense')]).progress).toBeNull();
    expect(jainaTurnFactsOf([snapshot(6_000, 'working')]).progress?.items).toHaveLength(1);
  });
});

describe('failedLegsOf', () => {
  it('names the legs that failed, never their error text', () => {
    const facts = jainaTurnFactsOf([
      leg('paid', 'done'),
      leg('organic', 'failed', null, 'organic upstream 503'),
    ]);
    expect(failedLegsOf(facts)).toEqual(['organic']);
  });
});

describe('topics, never agents', () => {
  it('labels a thread by what it read', () => {
    expect(topicOfLegs(['paid'])).toBe('paid');
    expect(topicOfLegs(['organic'])).toBe('organic');
    expect(topicOfLegs(['organic', 'paid'])).toBe('mixed');
    expect(topicOfLegs([])).toBeNull();
    expect(topicLabel('paid', 'es')).toBe('Pauta');
    expect(topicLabel('organic', 'es')).toBe('Orgánico');
    expect(topicLabel('mixed', 'es')).toBe('Pauta y orgánico');
    expect(topicLabel('mixed', 'en')).toBe('Paid and organic');
  });

  it('shows both runtimes as Jaina, and leaves other names as they are', () => {
    expect(agentDisplayName('organic')).toBe('Jaina');
    expect(agentDisplayName('jaina')).toBe('Jaina');
    expect(agentDisplayName('mcp')).toBe('mcp');
  });
});
