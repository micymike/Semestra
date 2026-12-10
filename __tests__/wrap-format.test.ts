import { countUpFrame } from '@/lib/wrap-format';

describe('wrap count-up', () => {
  it('ramps a plain integer from zero to its target', () => {
    expect(countUpFrame('38', 0)).toBe('0');
    expect(countUpFrame('38', 0.5)).toBe('19');
    expect(countUpFrame('38', 1)).toBe('38');
  });
  it('keeps comma grouping while climbing', () => {
    expect(countUpFrame('1,234', 1)).toBe('1,234');
    expect(countUpFrame('1,234', 0.5)).toBe('617');
  });
  it('counts every number in a compound value', () => {
    expect(countUpFrame('12h 30m', 0)).toBe('0h 0m');
    expect(countUpFrame('12h 30m', 1)).toBe('12h 30m');
    expect(countUpFrame('<1m', 1)).toBe('<1m');
  });
  it('clamps progress and leaves numberless text untouched', () => {
    expect(countUpFrame('38', -2)).toBe('0');
    expect(countUpFrame('38', 9)).toBe('38');
    expect(countUpFrame('YOU DID THAT', 0.5)).toBe('YOU DID THAT');
  });
});
