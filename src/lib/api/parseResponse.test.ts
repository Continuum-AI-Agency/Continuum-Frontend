import { expect, test } from 'bun:test';
import { z } from 'zod';
import { parseResponse } from './parseResponse';

const item = z.object({ id: z.string(), kind: z.enum(['a', 'b']) }).strict();
const list = z.object({ items: z.array(item), next: z.string().nullable() }).strict();

test('keys the contract does not know are dropped at every depth, not fatal', () => {
  const body = { items: [{ id: '1', kind: 'a', renderBindingId: 'x' }], next: null, total: 3 };
  expect(parseResponse(list, body)).toEqual({ items: [{ id: '1', kind: 'a' }], next: null });
  expect(body.items[0]).toHaveProperty('renderBindingId');
});

test('a real contract break still throws', () => {
  expect(() => parseResponse(list, { items: [{ id: '1', kind: 'c' }], next: null })).toThrow();
  expect(() => parseResponse(list, { items: [{ kind: 'a', extra: 1 }], next: null })).toThrow();
});

test('a strict union member matches once its unknown key is dropped', () => {
  const union = z.union([z.object({ k: z.literal('a') }).strict(), z.object({ k: z.literal('b'), n: z.number() }).strict()]);
  expect(parseResponse(union, { k: 'a', extra: 1 })).toEqual({ k: 'a' });
});
