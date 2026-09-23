/**
 * Study Planner — pure weekly placement engine.
 *
 * No network, no React. Deterministic given the same input,
 * so we can unit-test the planning fallacy fixes properly:
 *  - buffer left in the week (maxFillRatio)
 *  - urgency + priority scoring
 *  - long tasks chunked into multiple blocks
 *  - personal + class work in the same plan
 *  - peak-hour preference for high-priority study
 *  - guilt-free replan of missed blocks
 */

import {
  DEFAULT_PREFERENCES,
  DAY_NAMES,
  FixedBusySlot,
  PlanBlock,
  PlannerPreferences,
  PlannerTask,
  ProposePlanInput,
  TaskKind,
  WeeklyPlan,
} from './types';

// ---------------------------------------------------------------------------
// Date / time helpers
// ---------------------------------------------------------------------------

/** Parse YYYY-MM-DD as local midnight */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Monday 00:00 of the week containing `date` */
export function weekStartOf(date: Date | string): Date {
  const d = typeof date === 'string' ? parseDay(date.slice(0, 10)) : new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0 Sun … 6 Sat
  const offset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offset);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** "HH:MM" → minutes from midnight */
export function timeToMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

/** minutes from midnight → "HH:MM" */
export function minToTime(min: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Whole days from `from` to `to` (positive if to is later) */
export function daysBetween(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.round((b - a) / 86_400_000);
}

// ---------------------------------------------------------------------------
// Free-slot computation
// ---------------------------------------------------------------------------

interface FreeSlot {
  day: string;
  start: number; // minutes
  end: number;
}

/**
 * Free study windows for each day of the week, after removing fixed busy slots.
 * Weekend uses lighter windows. Monday gets a small recovery buffer in the morning.
 */
export function computeFreeSlots(
  weekStart: Date,
  prefs: PlannerPreferences,
  fixedBusy: FixedBusySlot[] = [],
  now?: Date,
): FreeSlot[] {
  const slots: FreeSlot[] = [];
  const nowMin = now ? now.getHours() * 60 + now.getMinutes() : null;
  const today = now ? formatDay(now) : null;

  for (let i = 0; i < 7; i++) {
    const dayDate = addDays(weekStart, i);
    const day = formatDay(dayDate);
    const weekend = i >= 5;
    const open = timeToMin(weekend ? prefs.weekendStudyStart : prefs.studyStart);
    const close = timeToMin(weekend ? prefs.weekendStudyEnd : prefs.studyEnd);

    let ranges: [number, number][] = [[open, close]];

    for (const busy of fixedBusy) {
      if (busy.day !== day) continue;
      const bs = timeToMin(busy.start);
      const be = timeToMin(busy.end);
      // Subtract busy from each free range
      const next: [number, number][] = [];
      for (const [s, e] of ranges) {
        if (be <= s || bs >= e) {
          next.push([s, e]);
          continue;
        }
        if (bs > s) next.push([s, bs]);
        if (be < e) next.push([be, e]);
      }
      ranges = next;
    }

    // Don't schedule in the past on today
    if (today && day === today && nowMin != null) {
      const next: [number, number][] = [];
      for (const [s, e] of ranges) {
        if (e <= nowMin) continue;
        next.push([Math.max(s, nowMin), e]);
      }
      ranges = next;
    }

    for (const [s, e] of ranges) {
      if (e - s >= prefs.blockMin) {
        slots.push({ day, start: s, end: e });
      }
    }
  }

  return slots;
}

// ---------------------------------------------------------------------------
// Task scoring & chunking
// ---------------------------------------------------------------------------

const PRIORITY_WEIGHT: Record<PlannerTask['priority'], number> = {
  high: 30,
  medium: 18,
  low: 8,
};

const KIND_WEIGHT: Record<TaskKind, number> = {
  exam: 35,
  assignment: 28,
  class: 10,
  study: 15,
  personal: 12,
  review: 8,
  break: 0,
};

/**
 * Higher score = place earlier in the week / better hours.
 * Urgency is the planning-fallacy lever: due-soon work floats up,
 * but we still leave buffer rather than packing every minute.
 */
export function scoreTask(task: PlannerTask, weekStart: Date, now: Date): number {
  let score = PRIORITY_WEIGHT[task.priority] + KIND_WEIGHT[task.kind];

  if (task.dueDate) {
    const due = parseDay(task.dueDate.slice(0, 10));
    const d = daysBetween(now, due);
    // Due within 3 days = huge; due after the week = mild
    if (d <= 3) score += 40;
    else if (d <= 7) score += 28;
    else if (d <= 14) score += 16;
    else score += 6;
    // Never schedule past the due day inside the week
    if (d < 0) score += 50; // overdue — still needs a slot ASAP
  }

  if (task.source === 'personal') score += 6; // classwork alone isn't the whole life

  return score;
}

/**
 * Split long work into focus blocks of blockMaxMin (with implied breaks
 * between them — breaks are not scheduled as blocks, just gaps).
 * Planning fallacy fix: 4-hour "essay" becomes 3× 60-min blocks, not one fantasy block.
 * Chunks are balanced so we never leave a tiny orphan stub.
 */
export function chunkTask(task: PlannerTask, prefs: PlannerPreferences): PlannerTask[] {
  const total = Math.max(prefs.blockMin, task.durationMin);
  if (total <= prefs.blockMaxMin) {
    return [{ ...task, durationMin: total }];
  }

  let count = Math.ceil(total / prefs.blockMaxMin);
  // If balancing would create chunks shorter than blockMin, use fewer/larger pieces
  while (count > 1 && Math.floor(total / count) < prefs.blockMin) {
    count -= 1;
  }

  const sizes: number[] = [];
  let left = total;
  for (let i = 0; i < count; i++) {
    const remainingPieces = count - i;
    const take =
      remainingPieces === 1
        ? left
        : Math.min(prefs.blockMaxMin, Math.ceil(left / remainingPieces));
    // Avoid leaving a stub for the last piece
    if (remainingPieces > 1 && left - take > 0 && left - take < prefs.blockMin) {
      const lastTake = left - take;
      if (take - (prefs.blockMin - lastTake) >= prefs.blockMin) {
        const adjusted = take - (prefs.blockMin - lastTake);
        sizes.push(adjusted);
        left -= adjusted;
        continue;
      }
    }
    sizes.push(take);
    left -= take;
  }
  if (left > 0) sizes[sizes.length - 1] += left;

  return sizes.map((durationMin, index) => ({
    ...task,
    id: index === 0 ? task.id : `${task.id}-p${index + 1}`,
    durationMin,
    title: index === 0 ? task.title : `${task.title} (part ${index + 1})`,
    notes:
      index === 0
        ? task.notes
        : `Part ${index + 1} of planned work for: ${task.title}`,
  }));
}

/** Does `day` fall after the task's due date? (block wouldn't help) */
export function isAfterDue(day: string, dueDate?: string): boolean {
  if (!dueDate) return false;
  return parseDay(day) > parseDay(dueDate.slice(0, 10));
}

// ---------------------------------------------------------------------------
// Placement
// ---------------------------------------------------------------------------

/**
 * Prefer peak window (prefs.peakStart–peakEnd) for high-priority study/exam,
 * otherwise earliest free time that fits (earliest-deadline-first within score order).
 */
function pickSlot(
  slots: FreeSlot[],
  occupiedByDay: Map<string, [number, number][]>,
  durationMin: number,
  preferPeak: boolean,
  prefs: PlannerPreferences,
  dueDate?: string,
): FreeSlot | null {
  const peakS = timeToMin(prefs.peakStart);
  const peakE = timeToMin(prefs.peakEnd);

  const candidates = slots
    .filter((s) => s.end - s.start >= durationMin && !isAfterDue(s.day, dueDate))
    .flatMap((s) => {
      const busy = (occupiedByDay.get(s.day) || [])
        .slice()
        .sort((a, b) => a[0] - b[0]);

      // All free gaps of size >= durationMin inside this window
      const gaps: FreeSlot[] = [];
      let cursor = s.start;
      for (const [bs, be] of busy) {
        if (be <= s.start || bs >= s.end) continue;
        if (bs - cursor >= durationMin) {
          gaps.push({ day: s.day, start: cursor, end: bs });
        }
        cursor = Math.max(cursor, be);
      }
      if (s.end - cursor >= durationMin) {
        gaps.push({ day: s.day, start: cursor, end: s.end });
      }

      // From each gap, consider preferred start times
      const starts: number[] = [];
      for (const gap of gaps) {
        const gapSize = gap.end - gap.start;
        if (gapSize < durationMin) continue;
        if (preferPeak) {
          // Prefer beginning of peak window if it fits in this gap
          const peakFit = Math.max(gap.start, peakS);
          if (peakFit + durationMin <= gap.end) {
            starts.push(peakFit);
          }
          // Also allow natural earliest start as fallback within gap
          if (gap.start !== peakFit) starts.push(gap.start);
        } else {
          starts.push(gap.start);
        }
      }

      return starts.map((start) => {
        const fit: FreeSlot = {
          day: s.day,
          start,
          end: start + durationMin,
        };
        const overlapsPeak = fit.start < peakE && peakS < fit.end;
        let rank = 0;
        if (preferPeak) {
          rank = overlapsPeak ? 0 : 1000 + fit.start;
        } else {
          const dow = parseDay(fit.day).getDay();
          const dayIndex = dow === 0 ? 6 : dow - 1;
          rank = dayIndex * 10_000 + fit.start;
        }
        const freeAfter = s.end - fit.end;
        return { fit, rank, freeAfter };
      });
    })
    .sort((a, b) => a.rank - b.rank || a.freeAfter - b.freeAfter);

  return candidates.length ? candidates[0].fit : null;
}

function markOccupied(
  map: Map<string, [number, number][]>,
  slot: FreeSlot,
): void {
  const list = map.get(slot.day) || [];
  list.push([slot.start, slot.end]);
  map.set(slot.day, list);
}

/**
 * Build a draft weekly plan from tasks + free time.
 * Returns status: 'draft' — the student must approve (AI never ships silently).
 */
export function proposeWeeklyPlan(input: ProposePlanInput): WeeklyPlan {
  const prefs: PlannerPreferences = {
    ...DEFAULT_PREFERENCES,
    ...(input.preferences || {}),
  };
  const now = input.now ? new Date(input.now) : new Date();
  const weekStart = weekStartOf(input.weekOf);
  const weekEnd = addDays(weekStart, 6);
  const idSuffix = input.idSuffix || String(now.getTime());

  // 1. Expand tasks into placeable chunks
  const workItems: PlannerTask[] = [];
  for (const task of input.tasks) {
    if (task.durationMin < 1) continue;
    workItems.push(...chunkTask(task, prefs));
  }

  // 2. Score & order (urgency first — planning-fallacy fix)
  workItems.sort((a, b) => {
    const sa = scoreTask(a, weekStart, now);
    const sb = scoreTask(b, weekStart, now);
    if (sb !== sa) return sb - sa;
    // Tie-break: earlier due date first, then longer tasks
    const da = a.dueDate || '9999-12-31';
    const db = b.dueDate || '9999-12-31';
    if (da !== db) return da < db ? -1 : 1;
    return b.durationMin - a.durationMin;
  });

  // 3. Free slots (reduced by buffer + fixed busy + already occupied)
  const freeSlots = computeFreeSlots(weekStart, prefs, input.fixedBusy || [], now);
  const totalFree = freeSlots.reduce((sum, s) => sum + (s.end - s.start), 0);
  const budget = Math.floor(totalFree * prefs.maxFillRatio);
  const occupied = new Map<string, [number, number][]>();

  // Seed occupied with fixed busy so we don't double-book classes
  for (const busy of input.fixedBusy || []) {
    const list = occupied.get(busy.day) || [];
    list.push([timeToMin(busy.start), timeToMin(busy.end)]);
    occupied.set(busy.day, list);
  }

  const blocks: PlanBlock[] = [];
  let scheduledMin = 0;
  let skippedDueToBuffer = 0;

  for (const item of workItems) {
    if (scheduledMin + item.durationMin > budget) {
      skippedDueToBuffer += 1;
      continue;
    }

    const preferPeak =
      item.priority === 'high' ||
      item.kind === 'exam' ||
      item.kind === 'assignment';

    const slot = pickSlot(
      freeSlots,
      occupied,
      item.durationMin,
      preferPeak,
      prefs,
      item.dueDate,
    );
    if (!slot) {
      skippedDueToBuffer += 1;
      continue;
    }

    markOccupied(occupied, slot);
    scheduledMin += item.durationMin;

    blocks.push({
      id: `blk-${item.id}-${slot.day}-${slot.start}`,
      taskId: item.id,
      day: slot.day,
      start: minToTime(slot.start),
      end: minToTime(slot.start + item.durationMin),
      durationMin: item.durationMin,
      status: 'proposed',
      title: item.title,
      kind: item.kind,
      unitCode: item.unitCode,
      priority: item.priority,
      dueDate: item.dueDate,
    });
  }

  // 4. Stable chronological order for display
  blocks.sort((a, b) =>
    a.day === b.day
      ? timeToMin(a.start) - timeToMin(b.start)
      : a.day < b.day
        ? -1
        : 1,
  );

  // 5. Coach-style summary — honest about buffer, not a hustle monologue
  const classMin = blocks
    .filter((b) => b.kind !== 'personal')
    .reduce((s, b) => s + b.durationMin, 0);
  const personalMin = blocks
    .filter((b) => b.kind === 'personal')
    .reduce((s, b) => s + b.durationMin, 0);
  const freePct = Math.round((1 - scheduledMin / Math.max(totalFree, 1)) * 100);
  const dayCount = new Set(blocks.map((b) => b.day)).size;

  const summaryParts = [
    `Planned ${formatDuration(scheduledMin)} across ${dayCount} day${dayCount === 1 ? '' : 's'}.`,
    classMin > 0 ? `Classwork: ${formatDuration(classMin)}.` : null,
    personalMin > 0 ? `Personal: ${formatDuration(personalMin)}.` : null,
    // Anti-burnout: celebrate the empty space
    `Left ~${freePct}% of your open time empty on purpose — buffer for life happening.`,
    skippedDueToBuffer > 0
      ? `${skippedDueToBuffer} item${skippedDueToBuffer === 1 ? '' : 's'} did not fit this week (over budget or past due) — not dropped, just unqueued.`
      : null,
  ].filter(Boolean);

  return {
    id: `plan-${weekStart.getTime()}-${idSuffix}`,
    weekStart: formatDay(weekStart),
    weekEnd: formatDay(weekEnd),
    status: 'draft',
    blocks,
    summary: summaryParts.join(' '),
    source: 'heuristic',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

export function formatDuration(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

// ---------------------------------------------------------------------------
// Approve / complete / guilt-free replan
// ---------------------------------------------------------------------------

export function approvePlan(plan: WeeklyPlan, now = new Date()): WeeklyPlan {
  return {
    ...plan,
    status: 'active',
    updatedAt: now.toISOString(),
    blocks: plan.blocks.map((b) =>
      b.status === 'proposed' ? { ...b, status: 'accepted' as const } : b,
    ),
  };
}

export function completeBlock(
  plan: WeeklyPlan,
  blockId: string,
  now = new Date(),
): WeeklyPlan {
  return {
    ...plan,
    updatedAt: now.toISOString(),
    blocks: plan.blocks.map((b) =>
      b.id === blockId ? { ...b, status: 'done' as const } : b,
    ),
  };
}

export function skipBlock(
  plan: WeeklyPlan,
  blockId: string,
  now = new Date(),
): WeeklyPlan {
  return {
    ...plan,
    updatedAt: now.toISOString(),
    blocks: plan.blocks.map((b) =>
      b.id === blockId ? { ...b, status: 'skipped' as const } : b,
    ),
  };
}

/**
 * Guilt-free replan: accepted blocks whose time already passed and are not
 * done get their work re-queued into later free slots of the same week.
 * Missed ≠ failure — the plan is a draft of reality, not a contract.
 */
export function replanMissedBlocks(
  plan: WeeklyPlan,
  now = new Date(),
  preferences?: Partial<PlannerPreferences>,
): WeeklyPlan {
  const nowDay = formatDay(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const stillPending: PlannerTask[] = [];
  const kept: PlanBlock[] = [];

  for (const block of plan.blocks) {
    const started = timeToMin(block.start);
    const isPast =
      block.day < nowDay || (block.day === nowDay && started + block.durationMin <= nowMin);

    if (block.status === 'done' || block.status === 'skipped') {
      kept.push(block);
      continue;
    }
    if (block.status === 'accepted' && isPast) {
      // Re-queue the underlying work
      const remainingId = block.taskId.replace(/-p\d+$/, '');
      stillPending.push({
        id: `${remainingId}-re${block.id}`,
        title: block.title.replace(/ \(part \d+\)$/, ''),
        kind: block.kind,
        durationMin: block.durationMin,
        unitCode: block.unitCode,
        dueDate: block.dueDate,
        priority: block.priority,
        source: 'manual',
        notes: `Replanned after missing the original slot.`,
      });
      continue;
    }
    kept.push(block);
  }

  if (stillPending.length === 0) {
    return plan;
  }

  const weekStart = parseDay(plan.weekStart);
  const carry: FixedBusySlot[] = kept.map((b) => ({
    day: b.day,
    start: b.start,
    end: b.end,
  }));

  const proposal = proposeWeeklyPlan({
    weekOf: weekStart,
    tasks: stillPending,
    fixedBusy: carry,
    preferences,
    now,
    idSuffix: `re-${plan.id}`,
  });

  // Keep done/skipped/original future blocks; append only the new requeued ones
  return {
    ...plan,
    status: 'active',
    updatedAt: now.toISOString(),
    blocks: [...kept, ...proposal.blocks],
    summary: `${plan.summary} Replanned ${stillPending.length} missed block${stillPending.length === 1 ? '' : 's'} — no guilt, just the next open slot.`,
  };
}

// ---------------------------------------------------------------------------
// Grouping helpers for UI
// ---------------------------------------------------------------------------

export interface DayPlan {
  day: string;
  label: string;
  dateLabel: string;
  blocks: PlanBlock[];
  totalMin: number;
}

export function groupPlanByDay(plan: WeeklyPlan): DayPlan[] {
  const start = parseDay(plan.weekStart);
  const days: DayPlan[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    const key = formatDay(d);
    const blocks = plan.blocks
      .filter((b) => b.day === key)
      .sort((a, b) => timeToMin(a.start) - timeToMin(b.start));
    days.push({
      day: key,
      label: DAY_NAMES[i],
      dateLabel: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      blocks,
      totalMin: blocks.reduce((s, b) => s + b.durationMin, 0),
    });
  }
  return days;
}

export function planStats(plan: WeeklyPlan): {
  totalMin: number;
  doneMin: number;
  pendingMin: number;
  skippedMin: number;
  personalMin: number;
  classMin: number;
  completionPct: number;
} {
  let totalMin = 0;
  let doneMin = 0;
  let skippedMin = 0;
  let personalMin = 0;
  for (const b of plan.blocks) {
    totalMin += b.durationMin;
    if (b.status === 'done') doneMin += b.durationMin;
    if (b.status === 'skipped') skippedMin += b.durationMin;
    if (b.kind === 'personal') personalMin += b.durationMin;
  }
  return {
    totalMin,
    doneMin,
    pendingMin: totalMin - doneMin - skippedMin,
    skippedMin,
    personalMin,
    classMin: totalMin - personalMin,
    completionPct: totalMin === 0 ? 0 : Math.round((doneMin / totalMin) * 100),
  };
}
