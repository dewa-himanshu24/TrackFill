import { describe, expect, it } from 'vitest';

import { companyKey, companySearchWord, isSimilarJob, titleSimilarity } from './job-similarity.ts';

describe('job similarity', () => {
  it('ignores legal forms, case, punctuation and accents in company names', () => {
    expect(companyKey('Acme Labs Pvt. Ltd.')).toBe('acme labs');
    expect(companyKey('ACME labs')).toBe('acme labs');
    expect(companyKey('Café Inc')).toBe('cafe');
    expect(companySearchWord('Infosys Limited')).toBe('infosys');
    expect(companySearchWord('Pvt Ltd')).toBeUndefined();
  });

  it('scores titles by their significant words, with common abbreviations', () => {
    expect(titleSimilarity('Sr. Backend Engineer', 'Senior Backend Engineer')).toBe(1);
    expect(titleSimilarity('Backend Engineer', 'Senior Backend Engineer')).toBeCloseTo(2 / 3);
    expect(titleSimilarity('C++ Developer', 'C# Developer')).toBeCloseTo(1 / 3);
    expect(titleSimilarity('', 'Engineer')).toBe(0);
  });

  it('calls jobs similar only at the same company with a near-identical title', () => {
    const saved = { company: 'Acme Labs Pvt Ltd', title: 'Sr. Software Engineer, Payments' };
    expect(
      isSimilarJob(saved, { company: 'Acme Labs', title: 'Senior Software Engineer - Payments' }),
    ).toBe(true);
    expect(
      isSimilarJob(saved, { company: 'Acme', title: 'Senior Software Engineer, Payments' }),
    ).toBe(false);
    expect(isSimilarJob(saved, { company: 'Acme Labs', title: 'Software Engineer' })).toBe(false);
    expect(isSimilarJob(saved, { company: 'Ltd', title: saved.title })).toBe(false);
  });
});
