import sharp from 'sharp';
import { WrapSnapshot } from './wrap-story';

export function escapeSvg(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]!));
}

// Only server-approved aggregate labels are exported. No identity, subject,
// titles, transcripts, scores, or public URLs are included.
export function wrapShareSvg(snapshot: WrapSnapshot, square = false): string {
  const height = square ? 1080 : 1920;
  const title = snapshot.persona?.title.replace(/^The /, '') ?? (snapshot.variant === 'welcome' ? 'Your next chapter' : 'A year of showing up');
  const facts = snapshot.facts.slice(0, 3);
  const y = square ? 440 : 760;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="' + height + '" viewBox="0 0 1080 ' + height + '">' +
    '<rect width="1080" height="' + height + '" fill="#073F3A"/><circle cx="1110" cy="100" r="310" fill="#B7AAE8"/>' +
    '<path d="M0 140 L35 130 L55 270 L0 285Z" fill="#F4C76A"/>' +
    '<g font-family="DejaVu Sans, sans-serif"><text x="80" y="' + (square ? 105 : 180) + '" fill="#FFFFFF" font-size="34" font-weight="bold">SEMESTRA WRAP 2026</text>' +
    '<text x="80" y="' + (square ? 235 : 430) + '" fill="#F4C76A" font-size="28">YOUR YEAR OF SHOWING UP</text>' +
    '<text x="80" y="' + (square ? 325 : 555) + '" fill="#FFFFFF" font-size="52" font-weight="bold">' + escapeSvg(title) + '</text>' +
    facts.map((fact, i) => '<text x="80" y="' + (y + i * (square ? 140 : 220)) + '" fill="#FFFFFF" font-size="66" font-weight="bold">' + fact.value.toLocaleString('en-US') + '</text><text x="80" y="' + (y + i * (square ? 140 : 220) + 48) + '" fill="#D1E9DF" font-size="28">' + escapeSvg(fact.label) + '</text>').join('') +
    '<text x="80" y="' + (height - 130) + '" fill="#D1E9DF" font-size="25">' + (snapshot.period.preview ? '2026 so far · ' : '2026 · ') + 'Based on retained recorded activity</text>' +
    '<text x="80" y="' + (height - 75) + '" fill="#FFFFFF" font-size="30" font-weight="bold">semestra.co.ke</text></g></svg>';
}

export async function renderWrapPng(snapshot: WrapSnapshot, square = false): Promise<Buffer> {
  return sharp(Buffer.from(wrapShareSvg(snapshot, square))).png().toBuffer();
}
