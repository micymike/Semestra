/**
 * Study Planner — Phase 1 types
 *
 * Class work + personal work in one weekly plan.
 * AI proposes; the student always approves.
 */

export type TaskKind =
  | 'class'
  | 'study'
  | 'assignment'
  | 'exam'
  | 'personal'
  | 'review'
  | 'break';

export type TaskPriority = 'high' | 'medium' | 'low';

export type BlockStatus = 'proposed' | 'accepted' | 'done' | 'skipped';

export type PlanSource = 'heuristic' | 'ai' | 'hybrid';

export interface PlannerTask {
  id: string;
  title: string;
  kind: TaskKind;
  /** Total minutes needed (may be split across multiple blocks) */
  durationMin: number;
  unitId?: string;
  unitCode?: string;
  unitName?: string;
  /** ISO date the work is due (if any) */
  dueDate?: string;
  priority: TaskPriority;
  source: 'deadline' | 'personal' | 'unit-review' | 'ai' | 'manual';
  notes?: string;
}

export interface PlanBlock {
  id: string;
  taskId: string;
  /** YYYY-MM-DD */
  day: string;
  /** HH:MM 24h local */
  start: string;
  end: string;
  durationMin: number;
  status: BlockStatus;
  title: string;
  kind: TaskKind;
  unitCode?: string;
  priority: TaskPriority;
  dueDate?: string;
}

export interface WeeklyPlan {
  id: string;
  /** Monday of the planning week, YYYY-MM-DD */
  weekStart: string;
  /** Sunday, YYYY-MM-DD */
  weekEnd: string;
  status: 'draft' | 'active' | 'archived';
  blocks: PlanBlock[];
  /** Short coach-style summary shown at top of plan */
  summary: string;
  source: PlanSource;
  createdAt: string;
  updatedAt: string;
}

/** Recurring busy time that must not be overwritten (classes, work, etc.) */
export interface FixedBusySlot {
  /** YYYY-MM-DD */
  day: string;
  start: string;
  end: string;
  label?: string;
}

export interface PlannerPreferences {
  /** Preferred deep-work window (peak energy) — hard subjects go here */
  peakStart: string;
  peakEnd: string;
  /** Default daily study window used when no fixed classes are known */
  studyStart: string;
  studyEnd: string;
  /** Weekend study windows (lighter) */
  weekendStudyStart: string;
  weekendStudyEnd: string;
  /** 0–1 — leave this fraction of free time empty (buffer) */
  maxFillRatio: number;
  /** Min / max minutes per study block */
  blockMin: number;
  blockMaxMin: number;
  /** Personal commitments to protect (exact titles, case-insensitive) */
  protectedPersonal: string[];
}

export const DEFAULT_PREFERENCES: PlannerPreferences = {
  peakStart: '18:00',
  peakEnd: '21:00',
  studyStart: '16:00',
  studyEnd: '21:00',
  weekendStudyStart: '10:00',
  weekendStudyEnd: '17:00',
  maxFillRatio: 0.7,
  blockMin: 45,
  blockMaxMin: 90,
  protectedPersonal: [],
};

export interface ProposePlanInput {
  /** Any date in the target week — snapped to Monday */
  weekOf: Date | string;
  tasks: PlannerTask[];
  fixedBusy?: FixedBusySlot[];
  preferences?: Partial<PlannerPreferences>;
  /** Used for urgency + "don't plan the past" (default: now) */
  now?: Date;
  /** Deterministic id seed for tests */
  idSuffix?: string;
}

export const DAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;
