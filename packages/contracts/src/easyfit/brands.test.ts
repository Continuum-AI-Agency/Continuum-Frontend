import { describe, expect, test } from 'bun:test';
import {
  EASYFIT_BRAND_IDS,
  EASYFIT_DATASET_BRAND_ID,
  easyfitDatasetBrandFor,
  isEasyfitBrand,
} from './brands';

// The real ids stay in brands.ts until the gate moves to data the Backend serves; the test
// reads them from there so this public file never repeats them.
const MARCA_UNO_2026 = EASYFIT_DATASET_BRAND_ID;
const MARCAUNO_AGENCIADEMO_AGENCY = [...EASYFIT_BRAND_IDS].find((id) => id !== EASYFIT_DATASET_BRAND_ID) ?? '';

describe('the Marca Uno dataset owner', () => {
  test('both Marca Uno brands read the one dataset stored under Marca Uno 2026', () => {
    expect(EASYFIT_BRAND_IDS).toHaveLength(2);
    expect(MARCAUNO_AGENCIADEMO_AGENCY).toMatch(/^[0-9a-f-]{36}$/);
    expect(easyfitDatasetBrandFor(MARCA_UNO_2026)).toBe(MARCA_UNO_2026);
    expect(easyfitDatasetBrandFor(MARCAUNO_AGENCIADEMO_AGENCY)).toBe(MARCA_UNO_2026);
    expect([...EASYFIT_BRAND_IDS].sort()).toEqual([MARCAUNO_AGENCIADEMO_AGENCY, MARCA_UNO_2026].sort());
  });

  test('any other brand has no Marca Uno dataset', () => {
    expect(easyfitDatasetBrandFor('11111111-1111-4111-8111-111111111111')).toBeNull();
    expect(easyfitDatasetBrandFor('')).toBeNull();
    expect(easyfitDatasetBrandFor(null)).toBeNull();
    expect(easyfitDatasetBrandFor(undefined)).toBeNull();
  });

  test('isEasyfitBrand offers the Dashboard on exactly the two Marca Uno brands', () => {
    expect(isEasyfitBrand(MARCA_UNO_2026)).toBe(true);
    expect(isEasyfitBrand(MARCAUNO_AGENCIADEMO_AGENCY)).toBe(true);
    expect(isEasyfitBrand('brand-1')).toBe(false);
    expect(isEasyfitBrand(null)).toBe(false);
  });
});
