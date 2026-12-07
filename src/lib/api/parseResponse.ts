import type { z } from 'zod';

/**
 * Only what parseResponse reads off a schema. Typing the argument as `S extends z.ZodType` and
 * returning `z.output<S>` re-derived every schema's output type at every call: the Frontend
 * typecheck went from 2.4 GB to 5.5 GB and Vercel's 8 GB build was killed. `T` is read off the
 * schema's own `parse` instead.
 */
type ResponseSchema<T> = { parse(data: unknown): T };

const reported = new Set<string>();

/**
 * Parse a Backend response with its contract, dropping keys this copy of the contract does not know
 * yet. The Backend deploys on its own clock and the vendored contracts are `.strict()`, so one new
 * field on the Backend failed every Forge list read (2026-12-03, `renderBindingId`). A dropped key
 * is reported once per path; a missing field, a wrong type or an unknown enum value still throws.
 *
 * Responses only. A request keeps `.strict()`: dropping a key the Frontend sends hides a bug.
 */
export function parseResponse<T>(schema: ResponseSchema<T>, value: unknown): T {
  const zodSchema = schema as unknown as z.ZodType<T>;
  let current = value;
  // A pass strips every unknown key it reports; a union can hide nested ones until a branch matches.
  for (let pass = 0; pass < 8; pass++) {
    const result = zodSchema.safeParse(current);
    if (result.success) return result.data;
    const unknown = result.error.issues.flatMap((issue) =>
      issue.code === 'unrecognized_keys' ? [issue] : [],
    );
    if (unknown.length !== result.error.issues.length) throw result.error;
    current = structuredClone(current);
    for (const issue of unknown) {
      const owner = issue.path.reduce<unknown>(
        (node, key) => (node as Record<PropertyKey, unknown> | undefined)?.[key],
        current,
      ) as Record<string, unknown> | undefined;
      for (const key of issue.keys) {
        if (owner) delete owner[key];
        const where = [...issue.path.filter((part) => typeof part !== 'number'), key].join('.');
        if (!reported.has(where)) {
          reported.add(where);
          console.warn(`[contracts] the Backend sent ${where}, which this Frontend does not know; ignored`);
        }
      }
    }
  }
  return schema.parse(current);
}
