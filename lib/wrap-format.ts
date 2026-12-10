/**
 * Renders a Wrap hero value mid-count-up: every embedded integer is scaled by
 * t (0..1) and comma-grouped, so "12h 30m" counts both numbers together and
 * "1,234" keeps its grouping while it climbs.
 */
export function countUpFrame(value: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  return value.replace(/[\d,]+/g, (match) => {
    const target = Number(match.replace(/,/g, ''));
    if (!Number.isFinite(target)) return match;
    return Math.round(target * clamped).toLocaleString('en-US');
  });
}
