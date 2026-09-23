/**
 * Safe merge of AI coach suggestions into a heuristic plan skeleton.
 * Pure — no network. Kept separate from planner-ai so unit tests
 * never pull in Supabase / the AI transport.
 */

import { formatDay, parseDay, timeToMin } from './planner-service';
import type { PlanBlock, WeeklyPlan } from './types';

export interface AICoachOutput {
  summary?: string;
  blocks?: {
    day?: string;
    start?: string;
    title?: string;
  }[];
}

/**
 * - Summary: take if non-empty and < 400 chars
 * - Titles: take if 3..160 chars
 * - Starts: only if same day as the block being matched, no overlap,
 *   parseable time, still inside the week
 */
export function mergeAiIntoPlan(
  skeleton: WeeklyPlan,
  ai: AICoachOutput,
): WeeklyPlan {
  const weekStart = parseDay(skeleton.weekStart);
  const validDays = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    validDays.add(formatDay(d));
  }

  // Index AI suggestions by day (order-preserving list per day)
  const byDay = new Map<string, { start?: string; title?: string }[]>();
  for (const s of ai.blocks || []) {
    if (!s || !s.day || !validDays.has(s.day)) continue;
    const list = byDay.get(s.day) || [];
    list.push(s);
    byDay.set(s.day, list);
  }

  const dayOrder: string[] = [];
  for (const b of skeleton.blocks) {
    if (!dayOrder.includes(b.day)) dayOrder.push(b.day);
  }

  const finalBlocks: PlanBlock[] = skeleton.blocks.map((b) => ({ ...b }));

  for (const day of dayOrder) {
    const dayBlockIds = finalBlocks.filter((b) => b.day === day).map((b) => b.id);
    const suggestions = byDay.get(day) || [];
    const usedSlots: [number, number][] = dayBlockIds.map((id) => {
      const b = finalBlocks.find((fb) => fb.id === id)!;
      return [timeToMin(b.start), timeToMin(b.end)];
    });

    for (let i = 0; i < dayBlockIds.length; i++) {
      const block = finalBlocks.find((fb) => fb.id === dayBlockIds[i]);
      if (!block) continue;
      const sug = suggestions[i];
      if (!sug) continue;

      if (typeof sug.title === 'string') {
        const t = sug.title.trim();
        if (t.length >= 3 && t.length <= 160) {
          block.title = t;
        }
      }

      if (typeof sug.start === 'string' && /^\d{1,2}:\d{2}$/.test(sug.start)) {
        const [hh, mm] = sug.start.split(':').map(Number);
        if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
          const newStart = hh * 60 + mm;
          const newEnd = newStart + block.durationMin;
          const others = usedSlots.filter((_, oi) => oi !== i);
          const ok =
            newEnd <= 24 * 60 &&
            !others.some(([s, e]) => newStart < e && s < newEnd);
          if (ok) {
            block.start = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
            const eh = Math.floor(newEnd / 60);
            const em = newEnd % 60;
            block.end = `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
            usedSlots[i] = [newStart, newEnd];
          }
        }
      }
    }
  }

  finalBlocks.sort((a, b) =>
    a.day === b.day
      ? timeToMin(a.start) - timeToMin(b.start)
      : a.day < b.day
        ? -1
        : 1,
  );

  const summary =
    typeof ai.summary === 'string' &&
    ai.summary.trim().length > 0 &&
    ai.summary.trim().length <= 400
      ? ai.summary.trim()
      : skeleton.summary;

  return {
    ...skeleton,
    blocks: finalBlocks,
    summary,
    source: 'hybrid',
    updatedAt: new Date().toISOString(),
  };
}
