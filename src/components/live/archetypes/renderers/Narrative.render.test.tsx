// A narrative's cited figures read as values: a citation marker standing alone where the value
// belongs ("reached [1] this month") is given its figure's value before it, a value already written
// is not doubled, and a headline carries the value without the footnote. Invented figures only.

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveModule, NarrativeData } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { NarrativeView, withCitedValues } from './Narrative';

afterEach(cleanup);

const DATA: NarrativeData = {
  headline: 'Leads reached [1] this month',
  paragraphs: [
    'Leads reached [1] this month, ahead of the pace the goal needs.',
    'Each lead cost [2], with one campaign carrying most of the growth.',
    'Spend held at $25,400 USD[3] across the accounts.',
  ],
  figures: [
    { label: 'Leads', value: 1240, unit: 'count' },
    { label: 'Cost per lead', value: 20.5, unit: 'currency', currency: 'USD' },
    { label: 'Spend', value: 25_400, unit: 'currency', currency: 'USD' },
  ],
};

const MODULE = {
  id: '00000000-0000-4000-8000-0000000000a1',
  archetype: 'narrative',
} as LiveModule;

function draw(data: NarrativeData, locale = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      <NarrativeView data={data} module={MODULE} size="L" />
    </NextIntlClientProvider>,
  );
}

const paragraphsOf = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-archetype="narrative"] > div > p')].map(
    (node) => node.textContent ?? '',
  );

describe('NarrativeView cited figures', () => {
  it('draws each bare marker as its figure value with the reference after it', () => {
    const view = draw(DATA);
    expect(paragraphsOf(view.container)).toEqual([
      'Leads reached 1,2401 this month, ahead of the pace the goal needs.',
      'Each lead cost $20.50 USD2, with one campaign carrying most of the growth.',
      // A value the Backend already wrote is not doubled.
      'Spend held at $25,400 USD3 across the accounts.',
    ]);
    const firstRef = view.getAllByText('1', { selector: 'sup' })[0];
    expect(firstRef?.previousSibling?.textContent?.endsWith('1,240')).toBe(true);
  });

  it('writes the value into the headline and leaves the footnote out of it', () => {
    const view = draw(DATA);
    const headline = view.container.querySelector('[data-archetype="narrative"] > p');
    expect(headline?.textContent).toBe('Leads reached 1,240 this month');
  });

  it('leaves the text alone when the markers do not all name a listed figure', () => {
    const view = draw({ ...DATA, paragraphs: ['Leads reached [4] this month.'] });
    expect(paragraphsOf(view.container)).toEqual(['Leads reached [4] this month.']);
  });
});

describe('withCitedValues', () => {
  const figures = DATA.figures ?? [];

  it('gives a marker at the start or after a space its value', () => {
    expect(withCitedValues('[1] leads', figures, 'en')).toBe('1,240[1] leads');
    expect(withCitedValues('cost ([2])', figures, 'en')).toBe('cost ($20.50 USD[2])');
  });

  it('keeps a marker that already follows a value, and one past the listed figures', () => {
    expect(withCitedValues('1,240[1] and 15%[2]', figures, 'en')).toBe('1,240[1] and 15%[2]');
    expect(withCitedValues('reached [9]', figures, 'en')).toBe('reached [9]');
  });
});
