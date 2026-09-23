/**
 * Offline-first command / day-plan / chat persistence (AsyncStorage).
 *
 * Idempotency lives here: same semantic intent → same record, no double fire.
 */

import { storage } from '../storage';
import type {
  ChatMessage,
  DayItem,
  DayPlan,
  ReminderCommand,
} from './types';

const REMINDERS_KEY = '@semestra_agent_reminders';
const DAY_PLANS_KEY = '@semestra_agent_day_plans';
const CHAT_KEY = '@semestra_agent_chat';
const PENDING_KEY = '@semestra_agent_pending_turns';

const MAX_CHAT = 80;
const MAX_REMINDERS = 200;

export function formatLocalDay(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Stable key so "remind me at 3pm X" twice does not double-schedule. */
export function reminderDedupeKey(text: string, fireAt: string): string {
  const norm = text.trim().toLowerCase().replace(/\s+/g, ' ');
  const t = fireAt.slice(0, 16); // minute precision
  return `rem|${norm}|${t}`;
}

function dayKey(d: string): string {
  return d.slice(0, 10);
}

// ─── Reminders ───────────────────────────────────────────────────────────────

export async function loadReminders(): Promise<ReminderCommand[]> {
  const list = await storage.getRawData<ReminderCommand[]>(REMINDERS_KEY);
  return Array.isArray(list) ? list : [];
}

export async function saveReminders(list: ReminderCommand[]): Promise<void> {
  await storage.saveRawData(REMINDERS_KEY, list.slice(-MAX_REMINDERS));
}

export async function upsertReminder(
  reminder: ReminderCommand,
): Promise<{ reminder: ReminderCommand; created: boolean; existing?: ReminderCommand }> {
  const list = await loadReminders();
  const idx = list.findIndex(
    (r) => r.id === reminder.id || r.dedupeKey === reminder.dedupeKey,
  );
  if (idx >= 0) {
    const existing = list[idx];
    // Same dedupe + already scheduled/done → no-op create
    if (
      existing.dedupeKey === reminder.dedupeKey &&
      existing.id !== reminder.id &&
      (existing.status === 'scheduled' ||
        existing.status === 'snoozed' ||
        existing.status === 'done')
    ) {
      return { reminder: existing, created: false, existing };
    }
    const merged: ReminderCommand = {
      ...existing,
      ...reminder,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = merged;
    await saveReminders(list);
    return { reminder: merged, created: false, existing };
  }
  list.push(reminder);
  await saveReminders(list);
  return { reminder, created: true };
}

export async function getReminder(id: string): Promise<ReminderCommand | null> {
  const list = await loadReminders();
  return list.find((r) => r.id === id) || null;
}

export async function patchReminder(
  id: string,
  patch: Partial<ReminderCommand>,
): Promise<ReminderCommand | null> {
  const list = await loadReminders();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  list[idx] = {
    ...list[idx],
    ...patch,
    id,
    updatedAt: new Date().toISOString(),
  };
  await saveReminders(list);
  return list[idx];
}

// ─── Day plans ───────────────────────────────────────────────────────────────

export async function loadDayPlans(): Promise<Record<string, DayPlan>> {
  const map = await storage.getRawData<Record<string, DayPlan>>(DAY_PLANS_KEY);
  return map && typeof map === 'object' ? map : {};
}

export async function saveDayPlans(map: Record<string, DayPlan>): Promise<void> {
  await storage.saveRawData(DAY_PLANS_KEY, map);
}

export async function getDayPlan(date: string): Promise<DayPlan | null> {
  const map = await loadDayPlans();
  return map[dayKey(date)] || null;
}

export function newDayItem(
  input: Omit<DayItem, 'id' | 'createdAt' | 'updatedAt' | 'status'> & {
    status?: DayItem['status'];
  },
): DayItem {
  const now = new Date().toISOString();
  return {
    id: newId('item'),
    status: input.status || 'todo',
    title: input.title,
    durationMin: input.durationMin,
    notes: input.notes,
    start: input.start,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Merge or replace a day plan. Completed items survive replace.
 * Existing plan → revision++. Already-scheduled day is never blindly deleted.
 */
export async function writeDayPlan(input: {
  date: string;
  items: {
    title: string;
    durationMin?: number;
    notes?: string;
    start?: string;
    status?: DayItem['status'];
    id?: string;
  }[];
  summary?: string;
  mode?: 'replace' | 'merge';
  status?: DayPlan['status'];
}): Promise<DayPlan> {
  const key = dayKey(input.date);
  const map = await loadDayPlans();
  const prev = map[key];
  const mode = input.mode || 'merge';
  const now = new Date().toISOString();

  const incoming = input.items.map((raw) => {
    if (raw.id && prev) {
      const hit = prev.items.find((i) => i.id === raw.id);
      if (hit) {
        return {
          ...hit,
          ...raw,
          id: hit.id,
          createdAt: hit.createdAt,
          updatedAt: now,
        };
      }
    }
    return newDayItem({
      title: raw.title,
      durationMin: raw.durationMin,
      notes: raw.notes,
      start: raw.start,
      status: raw.status,
    });
  });

  // Dedupe incoming by normalized title (same day)
  const seen = new Set<string>();
  const dedupedIncoming = incoming.filter((i) => {
    const k = i.title.trim().toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  let items: DayItem[];
  if (!prev) {
    items = dedupedIncoming;
  } else if (mode === 'replace') {
    const keepDone = prev.items.filter((i) => i.status === 'done');
    const keepMap = new Map(keepDone.map((i) => [i.title.trim().toLowerCase(), i]));
    items = dedupedIncoming.map((i) => {
      const done = keepMap.get(i.title.trim().toLowerCase());
      return done ? { ...i, id: done.id, status: 'done' as const } : i;
    });
    // done items that vanished from replace list still kept if title matches nothing — drop extras
  } else {
    const byTitle = new Map<string, DayItem>();
    for (const i of prev.items) byTitle.set(i.title.trim().toLowerCase(), i);
    for (const i of dedupedIncoming) {
      const k = i.title.trim().toLowerCase();
      const old = byTitle.get(k);
      if (old && old.status === 'done') {
        byTitle.set(k, { ...i, id: old.id, status: 'done' });
      } else if (old) {
        byTitle.set(k, { ...i, id: old.id, status: old.status });
      } else {
        byTitle.set(k, i);
      }
    }
    items = Array.from(byTitle.values());
  }

  const plan: DayPlan = {
    date: key,
    items,
    revision: (prev?.revision || 0) + (prev ? 1 : 0) || 1,
    summary: input.summary || prev?.summary,
    status: input.status || (prev?.status === 'active' ? 'active' : 'draft'),
    createdAt: prev?.createdAt || now,
    updatedAt: now,
  };
  // First write revision should be 1
  if (!prev) plan.revision = 1;

  map[key] = plan;
  await saveDayPlans(map);
  return plan;
}

export async function patchDayItem(
  date: string,
  itemId: string,
  patch: Partial<DayItem>,
): Promise<DayPlan | null> {
  const map = await loadDayPlans();
  const key = dayKey(date);
  const plan = map[key];
  if (!plan) return null;
  const items = plan.items.map((i) =>
    i.id === itemId
      ? { ...i, ...patch, id: itemId, updatedAt: new Date().toISOString() }
      : i,
  );
  map[key] = { ...plan, items, updatedAt: new Date().toISOString() };
  await saveDayPlans(map);
  return map[key];
}

/** Find item by id across all days (LLM may omit date). */
export async function findDayItem(
  itemId: string,
): Promise<{ date: string; item: DayItem } | null> {
  const map = await loadDayPlans();
  for (const [date, plan] of Object.entries(map)) {
    const item = plan.items.find((i) => i.id === itemId);
    if (item) return { date, item };
  }
  return null;
}

// ─── Chat ────────────────────────────────────────────────────────────────────

export async function loadChat(): Promise<ChatMessage[]> {
  const list = await storage.getRawData<ChatMessage[]>(CHAT_KEY);
  return Array.isArray(list) ? list : [];
}

export async function appendChat(msg: ChatMessage): Promise<ChatMessage[]> {
  const list = await loadChat();
  list.push(msg);
  const next = list.slice(-MAX_CHAT);
  await storage.saveRawData(CHAT_KEY, next);
  return next;
}

export async function setChat(list: ChatMessage[]): Promise<void> {
  await storage.saveRawData(CHAT_KEY, list.slice(-MAX_CHAT));
}

// ─── Offline queue (LLM needed but network down) ────────────────────────────

export interface PendingTurn {
  id: string;
  text: string;
  createdAt: string;
}

export async function loadPendingTurns(): Promise<PendingTurn[]> {
  const list = await storage.getRawData<PendingTurn[]>(PENDING_KEY);
  return Array.isArray(list) ? list : [];
}

export async function enqueuePendingTurn(text: string): Promise<PendingTurn> {
  const turn: PendingTurn = {
    id: newId('pend'),
    text,
    createdAt: new Date().toISOString(),
  };
  const list = await loadPendingTurns();
  list.push(turn);
  await storage.saveRawData(PENDING_KEY, list);
  return turn;
}

export async function clearPendingTurns(): Promise<void> {
  await storage.saveRawData(PENDING_KEY, []);
}
