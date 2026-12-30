import { describe, expect, it } from 'bun:test';

import { countHiddenPosts } from '@/lib/organic/calendarVisibility';
import {
  buildDayRange,
  buildScaffoldForRange,
  buildUnscheduledDay,
  buildWeekDays,
  drawnDayIds,
  localizeCalendarDay,
  makeCalendarDay,
  placeholderTitler,
  postsNotOnCalendar,
  sliceWeekDays,
  UNSCHEDULED_DAY_ID,
} from './calendar-utils';
import type {
  OrganicCalendarDay,
  OrganicCalendarDraft,
  OrganicCalendarPostedContent,
} from './types';

const draft = (id: string): OrganicCalendarDraft =>
  ({ id, title: id, platforms: ['instagram'], slots: [] }) as unknown as OrganicCalendarDraft;

const dayWith = (id: string, drafts: OrganicCalendarDraft[]): OrganicCalendarDay => ({
  ...makeCalendarDay(id),
  slots: drafts,
});

describe('buildDayRange', () => {
  it('builds an inclusive range of empty days with weekday labels', () => {
    const days = buildDayRange(new Date(2026, 5, 15), new Date(2026, 5, 17));
    expect(days.map((d) => d.id)).toEqual(['2026-06-15', '2026-06-16', '2026-06-17']);
    expect(days[0].label).toBe('Mon');
    expect(days[0].dateLabel).toBe('Jun 15');
    expect(days.every((d) => d.slots.length === 0)).toBe(true);
  });

  it('returns a single day when start equals end', () => {
    const days = buildDayRange(new Date(2026, 5, 15), new Date(2026, 5, 15));
    expect(days).toHaveLength(1);
    expect(days[0].id).toBe('2026-06-15');
  });
});

describe('buildWeekDays', () => {
  it('delegates to buildDayRange and yields a Monday-started 7-day week', () => {
    const days = buildWeekDays(new Date(2026, 5, 17)); // a Wednesday
    expect(days).toHaveLength(7);
    expect(days[0].id).toBe('2026-06-15'); // Monday
    expect(days[0].label).toBe('Mon');
    expect(days[6].id).toBe('2026-06-21'); // Sunday
    expect(days[6].label).toBe('Sun');
  });
});

describe('makeCalendarDay', () => {
  it('builds a labeled empty day from a valid id', () => {
    const day = makeCalendarDay('2026-06-15');
    expect(day.label).toBe('Mon');
    expect(day.dateLabel).toBe('Jun 15');
    expect(day.slots).toEqual([]);
  });
});

describe('sliceWeekDays', () => {
  it('returns exactly 7 days, pulling loaded days and synthesizing the rest', () => {
    const loaded = [dayWith('2026-06-17', [draft('a')])];
    const week = sliceWeekDays(loaded, new Date(2026, 5, 17));
    expect(week).toHaveLength(7);
    expect(week.map((d) => d.id)).toEqual([
      '2026-06-15',
      '2026-06-16',
      '2026-06-17',
      '2026-06-18',
      '2026-06-19',
      '2026-06-20',
      '2026-06-21',
    ]);
    // The loaded day keeps its drafts; the synthesized ones are empty.
    expect(week[2].slots.map((s) => s.id)).toEqual(['a']);
    expect(week[0].slots).toEqual([]);
  });

  it('synthesizes a full empty week when nothing is loaded', () => {
    const week = sliceWeekDays([], new Date(2026, 5, 17));
    expect(week).toHaveLength(7);
    expect(week.every((d) => d.slots.length === 0)).toBe(true);
  });
});

describe('buildScaffoldForRange', () => {
  it('unions the span days with every loaded draft day, sorted', () => {
    const span = { start: new Date(2026, 5, 1), end: new Date(2026, 5, 3) };
    const scaffold = buildScaffoldForRange(['2026-09-09', '2026-06-02'], span.start, span.end);
    expect(scaffold.map((d) => d.id)).toEqual([
      '2026-06-01',
      '2026-06-02',
      '2026-06-03',
      '2026-09-09', // far-future loaded draft day gets a home
    ]);
  });

  it('ignores non-date ids (e.g. the unscheduled sentinel)', () => {
    const scaffold = buildScaffoldForRange(
      [UNSCHEDULED_DAY_ID, 'not-a-date'],
      new Date(2026, 5, 1),
      new Date(2026, 5, 1),
    );
    expect(scaffold.map((d) => d.id)).toEqual(['2026-06-01']);
  });
});

describe('buildUnscheduledDay', () => {
  it('returns the sentinel day', () => {
    const day = buildUnscheduledDay();
    expect(day.id).toBe(UNSCHEDULED_DAY_ID);
    expect(day.label).toBe('Unscheduled');
    expect(day.slots).toEqual([]);
  });
});

describe('placeholderTitler', () => {
  const spanish = placeholderTitler({
    newPost: 'Nueva publicación',
    newPlatformPost: (platform) => `Nueva publicación para ${platform}`,
  });
  const titled = (title: string, platforms: string[]) =>
    ({ title, platforms }) as unknown as OrganicCalendarDraft;

  it('names an untouched quick-create title after the platform the post is on now', () => {
    // Stored in English as "New Instagram post", then moved to LinkedIn (a client draft, Dec 10).
    expect(spanish(titled('New Instagram post', ['linkedin']))).toBe(
      'Nueva publicación para LinkedIn',
    );
    expect(spanish(titled('Nueva publicación para Instagram', ['youtube']))).toBe(
      'Nueva publicación para YouTube',
    );
    expect(spanish(titled('New Instagram post', ['instagram', 'facebook']))).toBe(
      'Nueva publicación',
    );
    // Untitled rows come back from persistence as the English "Saved draft" (a client draft, Dec 11).
    expect(spanish(titled('Saved draft', ['tiktok']))).toBe('Nueva publicación para TikTok');
  });

  it('leaves a title the user or the agent wrote alone', () => {
    expect(spanish(titled('Lanzamiento de diciembre', ['linkedin']))).toBe(
      'Lanzamiento de diciembre',
    );
  });

  it('is what the grid shows for each draft of a day', () => {
    const day = dayWith('2026-12-10', [
      { ...draft('a'), title: 'New Instagram post', platforms: ['linkedin'] },
    ]);
    const shown = localizeCalendarDay(day, 'es', 'Sin programar', spanish);
    expect(shown.slots[0].title).toBe('Nueva publicación para LinkedIn');
    expect(day.slots[0].title).toBe('New Instagram post');
  });
});

describe('postsNotOnCalendar', () => {
  const DAY = '2026-12-14';
  const post = (
    id: string,
    platform: string,
    extra: Partial<OrganicCalendarPostedContent> = {},
  ): OrganicCalendarPostedContent =>
    ({
      id,
      source: 'published_posts',
      platform,
      externalPostId: `ext-${id}`,
      timestamp: `${DAY}T15:00:00Z`,
      dayId: DAY,
      timeLabel: '10:00 AM',
      title: id,
      ...extra,
    }) as OrganicCalendarPostedContent;
  const published = (
    id: string,
    platforms: string[],
    extra: Partial<OrganicCalendarDraft> = {},
  ): OrganicCalendarDraft =>
    ({ ...draft(id), platforms, status: 'published', ...extra }) as OrganicCalendarDraft;

  it('counts a published draft and its platform post once', () => {
    const days = [
      dayWith(DAY, [
        published('ig', ['instagram'], { instagram_post_id: 'ext-ig-post' }),
        published('fb', ['facebook']),
        {
          ...draft('planned'),
          platforms: ['linkedin'],
          status: 'scheduled',
        } as OrganicCalendarDraft,
      ]),
    ];
    const posts = [
      post('ig-post', 'instagram'),
      post('fb-post', 'facebook'),
      post('li-post', 'linkedin'),
      post('native-fb', 'facebook', { source: 'external' }),
    ];
    expect(postsNotOnCalendar(posts, days).map((p) => p.id)).toEqual(['li-post', 'native-fb']);
  });

  it('lets each network of a published multi-platform post claim its own post', () => {
    const card = published('group', ['instagram', 'facebook', 'linkedin'], {
      groupMembers: [
        { backendDraftId: 'r1', platform: 'instagram', status: 'published', accountId: null },
        { backendDraftId: 'r2', platform: 'facebook', status: 'published', accountId: null },
        { backendDraftId: 'r3', platform: 'linkedin', status: 'scheduled', accountId: null },
      ],
    });
    const posts = [post('a', 'instagram'), post('b', 'facebook'), post('c', 'facebook')];
    expect(postsNotOnCalendar(posts, [dayWith(DAY, [card])]).map((p) => p.id)).toEqual(['c']);
  });
});

describe('drawnDayIds, and the posts a cleared view says it hides', () => {
  const december = new Date(2026, 11, 1);
  const decemberDays = buildDayRange(december, new Date(2026, 11, 31)).map((day) => day.id);
  const weekDays = buildWeekDays(december).map((day) => day.id);
  const hiddenOn = (dayId: string, viewMode: 'week' | 'month' | 'list', visible: string[]) =>
    countHiddenPosts(
      [{ id: dayId, slots: ['post'] }],
      [{ id: dayId, slots: [] }],
      drawnDayIds(viewMode, december, visible),
    );

  it('counts a post with no day where it has a place: the week dock and the list, not the month', () => {
    expect(hiddenOn(UNSCHEDULED_DAY_ID, 'week', weekDays)).toBe(1);
    expect(hiddenOn(UNSCHEDULED_DAY_ID, 'list', decemberDays)).toBe(1);
    expect(hiddenOn(UNSCHEDULED_DAY_ID, 'month', decemberDays)).toBe(0);
  });

  it('counts the days of the months beside it that the month grid draws, and no others', () => {
    expect(hiddenOn('2026-11-29', 'month', decemberDays)).toBe(1);
    expect(hiddenOn('2027-01-02', 'month', decemberDays)).toBe(1);
    expect(hiddenOn('2026-11-28', 'month', decemberDays)).toBe(0);
    expect(hiddenOn('2027-01-03', 'month', decemberDays)).toBe(0);
  });

  it('counts only its own seven days in the week', () => {
    expect(hiddenOn('2026-12-06', 'week', weekDays)).toBe(1);
    expect(hiddenOn('2026-12-07', 'week', weekDays)).toBe(0);
  });
});
