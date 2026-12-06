import sharp from 'sharp';
import { WrapSnapshot } from './wrap-story';

export function escapeSvg(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]!));
}

/** A collectible poster, using only owner-approved, server-computed facts. */
export function wrapShareSvg(snapshot: WrapSnapshot, square = false): string {
  const height = square ? 1080 : 1920;
  const name = snapshot.persona?.title.replace(/^The /, '');
  const title = name ? name.split(' ') : snapshot.variant === 'welcome' ? ['Your next', 'plot twist.'] : ['Plot twist:', 'you showed up.'];
  const personaSource = name === 'Note Architect' ? 'notes' : name === 'Audio Explorer' ? 'podcasts' : name === 'Conversation Starter' ? 'messages' : undefined;
  const priority = (id: string) => id === 'appTime' ? 0 : id === personaSource ? 1 : id === 'visits' ? 2 : 3;
  const facts = [...snapshot.facts].sort((a, b) => priority(a.id) - priority(b.id)).slice(0, 3);
  const y = square ? 440 : 840;
  const spacing = square ? 135 : 230;
  const headlineY = square ? 230 : 430;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="' + height + '">' +
    '<rect width="1080" height="' + height + '" fill="#073F3A"/>' +
    '<path d="M800 0H1080V' + height + 'H1030Z" fill="#0C544C"/>' +
    '<g font-family="DejaVu Sans, sans-serif">' +
    '<text x="80" y="100" fill="#FFFFFF" font-size="32" font-weight="bold">SEMESTRA WRAP 2026</text>' +
    '<text x="680" y="' + (square ? 305 : 580) + '" fill="#B7AAE8" opacity="0.22" font-size="280" font-weight="bold" transform="rotate(12 850 250)">26</text>' +
    '<text x="80" y="' + (headlineY - 65) + '" fill="#F4C76A" font-size="23" font-weight="bold">YOUR STUDY ALTER EGO</text>' +
    title.map((line, i) => '<text x="80" y="' + (headlineY + i * 85) + '" fill="#FFFFFF" font-size="72" font-weight="bold">' + escapeSvg(line) + '</text>').join('') +
    '<g transform="translate(80 ' + (square ? 365 : 660) + ') rotate(-3)"><rect width="305" height="46" rx="8" fill="#F4C76A"/><text x="20" y="31" fill="#073F3A" font-size="22" font-weight="bold">CERTIFIED YOU ✦</text></g>' +
    facts.map((fact, i) => '<g transform="translate(80 ' + (y + i * spacing) + ')"><rect width="920" height="' + (square ? 112 : 184) + '" rx="20" fill="' + ['#F4C76A', '#B7AAE8', '#F9F5E9'][i] + '"/><text x="28" y="' + (square ? 55 : 90) + '" fill="#073F3A" font-size="' + (square ? 47 : 66) + '" font-weight="bold">' + escapeSvg(fact.displayValue ?? fact.value.toLocaleString('en-US')) + '</text><text x="28" y="' + (square ? 88 : 138) + '" fill="#073F3A" font-size="25">' + escapeSvg(fact.label) + '</text><text x="840" y="' + (square ? 70 : 110) + '" fill="#073F3A" font-size="45">✦</text></g>').join('') +
    '<text x="80" y="' + (height - 130) + '" fill="#D1E9DF" font-size="23">' + (snapshot.period.preview ? '2026 so far · ' : '2026 · ') + 'Based on retained recorded activity</text>' +
    '<text x="80" y="' + (height - 75) + '" fill="#FFFFFF" font-size="30" font-weight="bold">semestra.co.ke</text></g></svg>';
}
export async function renderWrapPng(snapshot: WrapSnapshot, square = false): Promise<Buffer> {
  return sharp(Buffer.from(wrapShareSvg(snapshot, square))).png().toBuffer();
}
