// Spanish screens write their numbers the Mexican way (owner 2026-12-29: "1,200 · 12,000"), and
// that includes the numbers inside messages: ICU `#` and `{n, number}`. next-intl formats those
// with the screen's bare "es" tag, which Intl writes Spain's way ("12.000 publicaciones"), and no
// next-intl option sets the locale a number is written in (`formats` only carries Intl options).
// Every translation, on the server and in the browser, reaches its formatter through use-intl's
// `use-intl/format-message` import. next.config.ts points that import here, and this module hands
// next-intl's precompiled formatter number formats in the tag `intlNumberLocale` gives. Plural
// rules and dates keep "es". bun-test-setup.ts wires the same wrapper around the runtime formatter
// the tests use, so a Spanish test reads what a Spanish screen shows.
import formatPrecompiled from 'use-intl/format-message/format-only';
import { intlNumberLocale } from '@/lib/format/numberLocale';

type Options = Parameters<typeof formatPrecompiled>[3];
type Formatters = Options['formatters'];
// The precompiled and the runtime formatter differ only in the message they take.
type MessageFormatter = ((
  key: string,
  message: never,
  values: never,
  options: Options,
) => unknown) & {
  raw: boolean;
};

const marked = new WeakMap<Formatters, Formatters>();

/** The same formatters, with every number written in the screen's marks. */
export function withScreenNumberMarks(formatters: Formatters): Formatters {
  let screen = marked.get(formatters);
  if (!screen) {
    screen = {
      ...formatters,
      getNumberFormat: (locale, options) =>
        formatters.getNumberFormat(
          typeof locale === 'string' ? intlNumberLocale(locale) : locale,
          options,
        ),
    };
    marked.set(formatters, screen);
  }
  return screen;
}

/** A use-intl message formatter whose numbers come out in the screen's marks. */
export function inScreenNumberMarks<Format extends MessageFormatter>(format: Format): Format {
  const screen = ((key, message, values, options) =>
    format(key, message, values, {
      ...options,
      formatters: withScreenNumberMarks(options.formatters),
    })) as Format;
  // use-intl reads this flag to allow `t.raw`, which only the runtime formatter supports.
  screen.raw = format.raw;
  return screen;
}

export default inScreenNumberMarks(formatPrecompiled);
