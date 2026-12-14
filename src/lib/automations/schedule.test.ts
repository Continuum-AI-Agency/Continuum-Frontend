import { describe, expect, it } from 'bun:test';

import { isValidTimezone, listTimezones } from './schedule';

// Brand Settings saves only a zone this accepts: El Quinto Elemento (Alcaldía de Cali) sat on the
// 'UTC' default with no way to pick America/Bogota.
describe('isValidTimezone', () => {
  it('accepts IANA zones and UTC, refuses anything else', () => {
    expect(isValidTimezone('America/Bogota')).toBe(true);
    expect(isValidTimezone('UTC')).toBe(true);
    expect(isValidTimezone('America/Cali')).toBe(false);
    expect(isValidTimezone('')).toBe(false);
  });

  it('accepts every zone the picker offers', () => {
    expect(listTimezones().every(isValidTimezone)).toBe(true);
  });

  it('offers UTC even on engines whose zone list leaves it out', () => {
    expect(listTimezones()).toContain('UTC');
  });
});
