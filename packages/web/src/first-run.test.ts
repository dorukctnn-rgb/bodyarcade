import { describe, expect, it } from 'vitest';
import { parseFirstRun, unitsFor } from './app/first-run.ts';

describe('the first-visit window', () => {
  it('starts in feet and pounds only where people measure that way', () => {
    expect(unitsFor('en-US')).toBe('imperial');
    expect(unitsFor('en-GB')).toBe('metric');
    expect(unitsFor('tr-TR')).toBe('metric');
    expect(unitsFor(undefined)).toBe('metric');
  });
  it('reads centimetres and kilograms, a comma too, and keeps empty fields empty', () => {
    expect(parseFirstRun('metric', { cm: '172', kg: '68,5' })).toEqual({ heightCm: 172, weightKg: 68.5 });
    expect(parseFirstRun('metric', { cm: '', kg: '' })).toEqual({ heightCm: null, weightKg: null });
    expect(parseFirstRun('metric', { cm: '180', kg: '' })).toEqual({ heightCm: 180, weightKg: null });
  });
  it('turns feet, inches and pounds into centimetres and kilograms', () => {
    expect(parseFirstRun('imperial', { ft: '5', inch: '9', lb: '160' })).toEqual({ heightCm: 175, weightKg: 72.6 });
  });
  it('refuses what is not a number or out of range', () => {
    expect(parseFirstRun('metric', { cm: 'abc', kg: '70' })).toBe('bad');
    expect(parseFirstRun('metric', { cm: '17', kg: '70' })).toBe('bad');
    expect(parseFirstRun('metric', { cm: '170', kg: '700' })).toBe('bad');
    expect(parseFirstRun('imperial', { ft: '5', inch: 'x', lb: '150' })).toBe('bad');
  });
});
