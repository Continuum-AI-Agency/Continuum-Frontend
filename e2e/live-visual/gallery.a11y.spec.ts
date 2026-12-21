import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { svgTextContrastIssues } from '../../src/components/live/__gallery__/svgTextContrast';
import { GALLERY_LOCALES, openGallery, themeOf } from './gallery';

// axe (WCAG 2.1 A/AA: contrast, accessible names, roles…) over every Live gallery item, light and
// dark. Violations are attributed to the gallery item they sit in and reported per item and per
// rule. The run is a ratchet against ./a11y-baseline.json: a violation (item × rule) that is not
// in the baseline fails it; one that disappears is reported so the baseline can shrink.
// `--update-snapshots` rewrites the baseline from this run.
// axe does not judge SVG <text> contrast, so chart labels (a treemap tile's name on its fill) are
// measured by svgTextContrastIssues and reported as the rule `svg-text-contrast`, same ratchet.

type Found = { item: string; rule: string; impact: string; nodes: number };

function readBaseline(file: string): Record<string, string[]> {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, string[]>;
  } catch {
    return {};
  }
}

for (const locale of GALLERY_LOCALES) {
  test(`live gallery (${locale}) axe pass`, async ({ page }, testInfo) => {
    const ids = await openGallery(page, locale, themeOf(testInfo));
    expect(ids.length).toBeGreaterThan(0);
    const results = await new AxeBuilder({ page })
      .include('[data-gallery-locale]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    const found = new Map<string, Found>();
    for (const violation of results.violations) {
      const selectors = violation.nodes.map((node) => String(node.target[node.target.length - 1]));
      const items = await page.evaluate(
        (list) =>
          list.map(
            (selector) =>
              document
                .querySelector(selector)
                ?.closest('[data-gallery-item]')
                ?.getAttribute('data-gallery-item') ?? '(page)',
          ),
        selectors,
      );
      for (const item of items) {
        const key = `${item}|${violation.id}`;
        const held = found.get(key);
        if (held) held.nodes += 1;
        else
          found.set(key, {
            item,
            rule: violation.id,
            impact: violation.impact ?? 'unknown',
            nodes: 1,
          });
      }
    }

    // Chart text, which axe skips: each label against the paint under it (WCAG AA).
    const svgIssues = await page.evaluate(svgTextContrastIssues);
    for (const issue of svgIssues) {
      const key = `${issue.item}|svg-text-contrast`;
      const held = found.get(key);
      if (held) held.nodes += 1;
      else
        found.set(key, {
          item: issue.item,
          rule: 'svg-text-contrast',
          impact: 'serious',
          nodes: 1,
        });
    }
    for (const issue of svgIssues.slice(0, 20))
      console.log(
        `  svg-text-contrast ${issue.item} "${issue.text}" ${issue.ratio} < ${issue.need} (${issue.fill} on ${issue.under})`,
      );

    const rows = [...found.values()].sort(
      (a, b) => a.item.localeCompare(b.item) || a.rule.localeCompare(b.rule),
    );
    const byRule = new Map<string, { items: number; nodes: number }>();
    for (const row of rows) {
      const held = byRule.get(row.rule) ?? { items: 0, nodes: 0 };
      held.items += 1;
      held.nodes += row.nodes;
      byRule.set(row.rule, held);
    }
    const scope = `${testInfo.project.name}.${locale}`;
    console.log(`[live-a11y] ${scope}: ${ids.length} items, ${rows.length} item×rule violations`);
    for (const [rule, { items, nodes }] of [...byRule].sort())
      console.log(`  ${rule}: ${items} items, ${nodes} nodes`);
    for (const row of rows)
      console.log(`  - ${row.item}  ${row.rule} (${row.impact}) ×${row.nodes}`);
    await testInfo.attach(`axe-${scope}.json`, {
      body: JSON.stringify({ items: ids.length, violations: rows }, null, 2),
      contentType: 'application/json',
    });

    const current = rows.map((row) => `${row.item}|${row.rule}`);
    const baselineFile = path.join(path.dirname(testInfo.file), 'a11y-baseline.json');
    const baseline = readBaseline(baselineFile);
    if (
      testInfo.config.updateSnapshots === 'all' ||
      testInfo.config.updateSnapshots === 'changed'
    ) {
      baseline[scope] = current;
      writeFileSync(baselineFile, `${JSON.stringify(baseline, null, 2)}\n`);
      return;
    }
    const allowed = new Set(baseline[scope] ?? []);
    const fixed = [...allowed].filter((entry) => !current.includes(entry));
    if (fixed.length)
      console.log(
        `[live-a11y] ${scope}: ${fixed.length} baseline violations are gone; shrink a11y-baseline.json`,
      );
    expect(
      current.filter((entry) => !allowed.has(entry)),
      'new axe violations (item|rule)',
    ).toEqual([]);
  });
}
