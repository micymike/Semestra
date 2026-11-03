/**
 * Display-safe file names. Uploads sometimes arrive with URL-encoded titles
 * (%20 for spaces etc.) when the name was taken from an encoded URL or picker
 * URI instead of the raw filename. Decode (repeatedly — %2520 happens) and
 * fall back to the original on any error so we never blank a title.
 */
export function formatFileName(name: string | null | undefined): string {
  if (!name) return '';
  let cur = name;
  try {
    for (let i = 0; i < 5; i++) {
      const next = decodeURIComponent(cur);
      if (next === cur) break;
      cur = next;
    }
  } catch {
    return name;
  }
  return cur;
}
