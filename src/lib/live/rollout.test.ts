import { describe, expect, it } from 'bun:test';
import { classicHomeLastDay, classicHomeOpen } from './rollout';

// The 2027-01-08 flip sets the old Inicio's end to 2027-02-08 00:00 in Mexico City (06:00 UTC):
// offered through 7 February, gone from the first minute of the 8th.
const END = '2027-02-08T06:00:00.000Z';

describe('classicHomeOpen', () => {
  it('offers the old Inicio until its end, and not a moment after', () => {
    expect(classicHomeOpen(END, new Date('2027-01-08T20:00:00Z'))).toBe(true);
    expect(classicHomeOpen(END, new Date('2027-02-08T05:59:59Z'))).toBe(true);
    expect(classicHomeOpen(END, new Date('2027-02-08T06:00:00Z'))).toBe(false);
  });

  it('offers nothing before the switch sets a date, or when the date is unreadable', () => {
    expect(classicHomeOpen(null, new Date('2027-01-08T20:00:00Z'))).toBe(false);
    expect(classicHomeOpen('soon', new Date('2027-01-08T20:00:00Z'))).toBe(false);
  });
});

describe('classicHomeLastDay', () => {
  it('names the last day it is offered, in the reader language', () => {
    expect(classicHomeLastDay(END, 'es', 'short')).toBe('7 feb');
    expect(classicHomeLastDay(END, 'es', 'long')).toBe('7 de febrero');
    expect(classicHomeLastDay(END, 'en', 'short')).toBe('Feb 7');
    expect(classicHomeLastDay(END, 'en', 'long')).toBe('February 7');
  });
});
