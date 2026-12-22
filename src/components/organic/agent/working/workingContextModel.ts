import { type AgentMentionReference, agentMentionReferenceSchema } from '@/lib/agent-references';

/** A rectangle on an image, normalized 0..1 from its top-left corner. */
export type ReferenceRegion = { x: number; y: number; width: number; height: number };

type Point = { x: number; y: number };

const MIN_REGION_EDGE = 0.01;
const URL_TEXT = /(?:https?:\/\/|data:|blob:)\S+/gi;
const SECRET_KEY =
  /url|uri|token|secret|signature|password|credential|authorization|cookie|api_?key/i;

// The composer's own identity rule: node ids repeat across Canvas rooms.
export function referenceKey(reference: AgentMentionReference): string {
  return `${reference.type}:${reference.metadata?.roomId ?? ''}:${reference.id}`;
}

export function isLocked(reference: AgentMentionReference): boolean {
  return reference.metadata?.locked === true;
}

export function canLock(reference: AgentMentionReference): boolean {
  return reference.type === 'canvas_node' || reference.type === 'draft';
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const round = (value: number) => Math.round(value * 10_000) / 10_000;

/** Keeps a region inside the image and large enough to point at something. */
export function clampRegion(region: ReferenceRegion): ReferenceRegion {
  const x = clamp(region.x, 0, 1 - MIN_REGION_EDGE);
  const y = clamp(region.y, 0, 1 - MIN_REGION_EDGE);
  return {
    x: round(x),
    y: round(y),
    width: round(clamp(region.width, MIN_REGION_EDGE, 1 - x)),
    height: round(clamp(region.height, MIN_REGION_EDGE, 1 - y)),
  };
}

export function readRegion(reference: AgentMentionReference): ReferenceRegion | null {
  const region = reference.metadata?.region;
  if (!region || typeof region !== 'object') return null;
  const { x, y, width, height } = region as Record<string, unknown>;
  if (![x, y, width, height].every(Number.isFinite)) return null;
  return clampRegion(region as ReferenceRegion);
}

export function pointIn(
  bounds: { left: number; top: number; width: number; height: number },
  clientX: number,
  clientY: number,
): Point {
  return {
    x: bounds.width ? clamp((clientX - bounds.left) / bounds.width, 0, 1) : 0,
    y: bounds.height ? clamp((clientY - bounds.top) / bounds.height, 0, 1) : 0,
  };
}

/** The region between two corners, or null for a click or a sliver. */
export function regionBetween(from: Point, to: Point): ReferenceRegion | null {
  const width = Math.abs(to.x - from.x);
  const height = Math.abs(to.y - from.y);
  if (width < MIN_REGION_EDGE || height < MIN_REGION_EDGE) return null;
  return clampRegion({ x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width, height });
}

/** Sets or, with undefined, removes one metadata field. */
export function withMetadata(
  reference: AgentMentionReference,
  key: 'locked' | 'region' | 'previewUrl',
  value: unknown,
): AgentMentionReference {
  const { [key]: _previous, ...metadata } = reference.metadata ?? {};
  return {
    ...reference,
    metadata: value === undefined ? metadata : { ...metadata, [key]: value },
  };
}

function durableValue(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(URL_TEXT, '').trim() || undefined;
  if (Array.isArray(value)) return value.map(durableValue).filter((item) => item !== undefined);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET_KEY.test(key))
        .map(([key, item]) => [key, durableValue(item)])
        .filter(([, item]) => item !== undefined),
    );
  }
  return value ?? undefined;
}

/** A reference whose identity is itself a link cannot be stored without storing the link. */
export function canPin(reference: AgentMentionReference): boolean {
  return `${reference.id} ${reference.label}`.search(URL_TEXT) === -1;
}

function durableReference(reference: AgentMentionReference): AgentMentionReference {
  return {
    ...reference,
    metadata: durableValue(reference.metadata ?? {}) as Record<string, unknown>,
  };
}

/** Empty until the reader, brand and conversation are all known: nothing is shared across them. */
export function pinStorageKey(userId: string, brandId: string, sessionId: string): string {
  if (!userId || !brandId || !sessionId) return '';
  return `organic:working-context:v1:${userId}:${brandId}:${sessionId}`;
}

export function readPins(storageKey: string): AgentMentionReference[] {
  if (!storageKey) return [];
  try {
    const parsed = agentMentionReferenceSchema
      .array()
      .safeParse(JSON.parse(window.localStorage.getItem(storageKey) ?? '[]'));
    return parsed.success ? parsed.data.filter(canPin) : [];
  } catch {
    return [];
  }
}

export function writePins(storageKey: string, pins: readonly AgentMentionReference[]): void {
  if (!storageKey) return;
  try {
    if (pins.length === 0) window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, JSON.stringify(pins.map(durableReference)));
  } catch {
    // Storage is blocked or full: the pins still hold until this tab reloads.
  }
}

/** `references` plus every pin the composer no longer carries. Same array when none is missing. */
export function withPins(
  references: AgentMentionReference[],
  pins: readonly AgentMentionReference[],
): AgentMentionReference[] {
  const present = new Set(references.map(referenceKey));
  const missing = pins.filter((pin) => !present.has(referenceKey(pin)));
  return missing.length ? [...references, ...missing] : references;
}
