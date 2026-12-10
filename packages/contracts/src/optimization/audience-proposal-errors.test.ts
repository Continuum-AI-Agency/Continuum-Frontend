import { describe, expect, it } from 'bun:test';
import {
  audienceProposalErrorCodes,
  audienceProposalErrorSchema,
} from './audience-proposal-errors';

describe('audience proposal UI error compatibility', () => {
  it('keeps every known code stable and retains legacy diagnostic fields', () => {
    for (const code of Object.values(audienceProposalErrorCodes)) {
      const error = {
        code,
        message: 'Original provider diagnostic',
        phase: 'execute',
        meta_message: 'Original private detail',
      };
      expect(audienceProposalErrorSchema.parse(error)).toEqual(error);
    }
  });
  it('does not infer an application reason from arbitrary provider prose', () => {
    expect(
      audienceProposalErrorSchema.safeParse({
        code: 'new_provider_code',
        message: 'targeting_changed',
      }).success,
    ).toBe(false);
  });
});
