/**
 * Study Planner — data sources for the weekly plan.
 *
 * Pulls class work (units + deadlines) and personal work into one
 * PlannerTask[] list. Graceful degradation: empty sources never throw.
 */

import { supabase } from '../supabase-client';
import { deadlineExtractionService } from '../deadline-extraction';
import { storage } from '../storage';
import type { PlannerTask, TaskPriority } from './types';

const PERSONAL_TASKS_KEY = '@semestra_planner_personal_tasks';

export interface PersonalTaskInput {
  title: string;
  durationMin: number;
  dueDate?: string;
  priority?: TaskPriority;
}

// ---------------------------------------------------------------------------
// Class work
// ---------------------------------------------------------------------------

interface UnitRow {
  unit_id?: string;
  id?: string;
  unit_code?: string;
  code?: string;
  unit_name?: string;
  name?: string;
}

function mapPriority(raw: unknown): TaskPriority {
  // deadline-extraction stores numeric priority; personal tasks store strings
  if (typeof raw === 'number') {
    if (raw >= 8) return 'high';
    if (raw >= 5) return 'medium';
    return 'low';
  }
  const p = String(raw ?? '').toLowerCase();
  if (p === 'high' || p === 'critical' || p === 'urgent') return 'high';
  if (p === 'low') return 'low';
  return 'medium';
}

/** Rough duration by category — better a wrong 60m than fantasy 4h (planning fallacy). */
function estimateDurationMin(title: string, category?: string): number {
  const t = `${title} ${category ?? ''}`.toLowerCase();
  if (/\bexam|quiz|test|midterm|final\b/.test(t)) return 90;
  if (/\bassignment|project|lab|report|essay|paper\b/.test(t)) return 90;
  if (/\breading|read|chapter\b/.test(t)) return 45;
  if (/\brevision|review|prep\b/.test(t)) return 60;
  return 60;
}

function kindFromCategory(category?: string, title?: string): PlannerTask['kind'] {
  const c = `${category ?? ''} ${title ?? ''}`.toLowerCase();
  if (/\bexam|quiz|midterm|final\b/.test(c)) return 'exam';
  if (/\bassignment|project|submit|lab|essay\b/.test(c)) return 'assignment';
  if (/\blecture|class|tutorial\b/.test(c)) return 'class';
  return 'study';
}

/**
 * Fetch this week's classwork as PlannerTasks.
 * Uses deadline extraction service (class_calendar) + enrolled units.
 */
export async function fetchClassTasks(daysAhead = 14): Promise<PlannerTask[]> {
  const tasks: PlannerTask[] = [];

  try {
    // Enrolled units (for fallback "light review" slots when no deadlines)
    const { data: units, error: unitErr } = await supabase
      .from('units')
      .select('unit_id, unit_code, unit_name, id, code, name')
      .limit(30);

    if (unitErr) {
      console.warn('[planner] unit fetch failed:', unitErr.message);
    }

    const unitMap = new Map<string, { code?: string; name?: string }>();
    for (const u of (units || []) as UnitRow[]) {
      const id = u.unit_id || u.id || '';
      if (!id) continue;
      unitMap.set(id, { code: u.unit_code || u.code, name: u.unit_name || u.name });
    }

    // Deadlines in the planning window
    const deadlineDays = Math.min(daysAhead, 30);
    for (const unitId of unitMap.keys()) {
      const deadlines = await deadlineExtractionService.getUpcomingDeadlines(
        unitId,
        deadlineDays,
      );
      for (const d of deadlines) {
        const unit = unitMap.get(unitId);
        tasks.push({
          id: `dl-${d.deadlineId ?? 'x'}-${unitId}`,
          title: d.title || 'Upcoming deadline',
          kind: kindFromCategory(d.category, d.title),
          durationMin: estimateDurationMin(d.title || '', d.category),
          unitId,
          unitCode: unit?.code,
          unitName: unit?.name || d.description?.slice(0, 60),
          dueDate: d.dueDate.toISOString(),
          priority: mapPriority(d.priority),
          source: 'deadline',
          notes: d.description || undefined,
        });
      }
    }

    // If nothing extracted yet, seed one light review block per unit
    // so a brand-new student still gets a usable week (setup friction killer).
    if (tasks.length === 0) {
      let i = 0;
      for (const [unitId, unit] of unitMap) {
        if (i >= 5) break;
        tasks.push({
          id: `rev-${unitId}`,
          title: `Review notes — ${unit.code || unit.name || 'unit'}`,
          kind: 'study',
          durationMin: 45,
          unitId,
          unitCode: unit.code,
          unitName: unit.name,
          priority: 'medium',
          source: 'unit-review',
        });
        i += 1;
      }
    }
  } catch (err) {
    console.warn('[planner] class task fetch failed:', err);
  }

  return tasks;
}

// ---------------------------------------------------------------------------
// Personal work
// ---------------------------------------------------------------------------

export async function fetchPersonalTasks(): Promise<PlannerTask[]> {
  try {
    const stored = await storage.getRawData<any>(PERSONAL_TASKS_KEY);
    if (!stored) return [];
    const parsed = Array.isArray(stored) ? stored : [];
    return parsed.map((p: any, index: number) => ({
      id: p.id || `per-${index}-${Date.now()}`,
      title: String(p.title || 'Personal task'),
      kind: 'personal' as const,
      durationMin: Number(p.durationMin) > 0 ? Number(p.durationMin) : 60,
      dueDate: p.dueDate,
      priority: mapPriority(p.priority),
      source: 'personal' as const,
      notes: p.notes,
    }));
  } catch {
    return [];
  }
}

export async function addPersonalTask(input: PersonalTaskInput): Promise<PlannerTask> {
  const task: PlannerTask = {
    id: `per-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: input.title.trim(),
    kind: 'personal',
    durationMin: input.durationMin > 0 ? input.durationMin : 60,
    dueDate: input.dueDate,
    priority: input.priority || 'medium',
    source: 'personal',
  };
  const existing = await fetchPersonalTasks();
  await storage.saveRawData(PERSONAL_TASKS_KEY, [...existing, task]);
  return task;
}

export async function removePersonalTask(taskId: string): Promise<void> {
  const existing = await fetchPersonalTasks();
  await storage.saveRawData(
    PERSONAL_TASKS_KEY,
    existing.filter((t) => t.id !== taskId),
  );
}

// ---------------------------------------------------------------------------
// Combined
// ---------------------------------------------------------------------------

export async function fetchAllPlannerTasks(daysAhead = 14): Promise<PlannerTask[]> {
  const [classTasks, personalTasks] = await Promise.all([
    fetchClassTasks(daysAhead),
    fetchPersonalTasks(),
  ]);
  return [...classTasks, ...personalTasks];
}
