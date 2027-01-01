import { describe, expect, it } from 'bun:test';
import { auditCopy } from './tiktokCopyAudit';

describe('TikTok Ads copy audit', () => {
  // auditCopy reads every file under src/ synchronously: ~10 s on a quiet machine, over a
  // minute beside other builds. Bun's 5 s default timed the scan out, not the rule.
  it('finds no user-visible line that sells TikTok Ads while it has no connector', () => {
    const selling = auditCopy().filter((hit) => hit.severity === 'FAIL');
    expect(selling.map((hit) => `${hit.file}:${hit.line} ${hit.text}`)).toEqual([]);
  }, 180_000);
});
