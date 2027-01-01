import { describe, expect, it } from 'bun:test';
import {
  CLASSIC_HOME_HREF,
  CLASSIC_HOME_LAST_DAY,
  classicHomeLastDayLabel,
  classicHomeOffered,
} from './classicHome';

// Owner decision M11 a: the old Inicio is reachable through 7 February 2027 inclusive, on Mexico
// City's calendar (UTC−6, no daylight saving since 2022). Its last minute is 2027-02-08 05:59 UTC.

describe('classicHomeOffered', () => {
  it('offers the old Inicio through the last second of 7 February in Mexico City', () => {
    expect(classicHomeOffered(new Date('2027-01-08T15:00:00Z'))).toBe(true);
    expect(classicHomeOffered(new Date('2027-02-07T06:00:00Z'))).toBe(true);
    expect(classicHomeOffered(new Date('2027-02-08T05:59:59.999Z'))).toBe(true);
  });

  it('stops at midnight of 8 February in Mexico City, not earlier or later', () => {
    expect(classicHomeOffered(new Date('2027-02-08T06:00:00Z'))).toBe(false);
    expect(classicHomeOffered(new Date('2027-02-09T12:00:00Z'))).toBe(false);
    expect(classicHomeOffered(new Date('2027-03-01T00:00:00Z'))).toBe(false);
  });

  it('reads the Mexico City calendar, not UTC: the 8th in UTC is still the 7th there', () => {
    // 2027-02-08 01:00 UTC is 2027-02-07 19:00 in Mexico City.
    expect(classicHomeOffered(new Date('2027-02-08T01:00:00Z'))).toBe(true);
  });

  it('is offered today, before the launch, for a brand whose home is already Live', () => {
    expect(classicHomeOffered(new Date('2027-01-01T12:00:00Z'))).toBe(true);
  });

  it('keeps one address and one last day', () => {
    expect(CLASSIC_HOME_HREF).toBe('/dashboard/classic');
    expect(CLASSIC_HOME_LAST_DAY).toBe('2027-02-07');
  });
});

describe('classicHomeLastDayLabel', () => {
  it('names the last day in the reader language, whatever the runtime zone', () => {
    expect(classicHomeLastDayLabel('es')).toBe('7 feb');
    expect(classicHomeLastDayLabel('es-MX')).toBe('7 feb');
    expect(classicHomeLastDayLabel('en')).toBe('Feb 7');
    expect(classicHomeLastDayLabel('pt-BR')).toBe('7 de fev.');
  });
});
