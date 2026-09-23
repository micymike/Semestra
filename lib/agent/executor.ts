/**
 * Executes agent tool calls against local storage + notifications.
 * Pure side-effect boundary — the LLM never writes AsyncStorage itself.
 */

import {
  findDayItem,
  formatLocalDay,
  getDayPlan,
  getReminder,
  loadReminders,
  newId,
  patchDayItem,
  patchReminder,
  reminderDedupeKey,
  upsertReminder,
  writeDayPlan,
} from './command-store';
import {
  cancelReminderNotification,
  scheduleReminderNotification,
  SNOOZE_MINUTES,
} from './notification-agent';
import type {
  AgentToolName,
  AgentToolResult,
  DayItem,
  ReminderCommand,
} from './types';

export interface ExecuteOptions {
  /** Injected for tests */
  now?: Date;
  today?: string;
  openWeekPlan?: () => void;
}

function isFuture(iso: string, now: Date): boolean {
  const t = Date.parse(iso);
  return !Number.isNaN(t) && t > now.getTime();
}

function normalizeIso(input: string): string {
  // Accept "2026-09-23T15:00" or with seconds / Z
  const s = input.trim();
  if (/Z$|[+-]\d{2}:\d{2}$/.test(s)) return new Date(s).toISOString();
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString();
  return s;
}

export async function executeTool(
  name: AgentToolName,
  args: Record<string, unknown>,
  opts: ExecuteOptions = {},
): Promise<AgentToolResult> {
  const now = opts.now || new Date();
  const today = opts.today || formatLocalDay(now);

  try {
    switch (name) {
      case 'create_reminder': {
        const text = String(args.text || '').trim();
        const fireRaw = String(args.fireAt || '');
        if (!text || !fireRaw) {
          return { name, ok: false, error: 'text and fireAt required' };
        }
        const fireAt = normalizeIso(fireRaw);
        if (!isFuture(fireAt, now)) {
          return { name, ok: false, error: 'fireAt must be in the future' };
        }

        const candidate: ReminderCommand = {
          id: newId('rem'),
          type: 'reminder',
          text,
          fireAt: new Date(fireAt).toISOString(),
          status: 'pending',
          dedupeKey: reminderDedupeKey(text, fireAt),
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
          sourceText:
            typeof args.sourceText === 'string' ? args.sourceText : undefined,
        };

        const { reminder, created, existing } = await upsertReminder(candidate);
        if (!created && existing) {
          return {
            name,
            ok: true,
            result: {
              duplicate: true,
              id: existing.id,
              text: existing.text,
              fireAt: existing.fireAt,
              status: existing.status,
              message: 'Already scheduled — not duplicated',
            },
          };
        }

        const notificationId = await scheduleReminderNotification(reminder);
        const saved = await patchReminder(reminder.id, {
          status: notificationId ? 'scheduled' : 'scheduled',
          notificationId: notificationId || undefined,
        });

        return {
          name,
          ok: true,
          result: {
            duplicate: false,
            id: saved?.id || reminder.id,
            text,
            fireAt: reminder.fireAt,
            status: saved?.status || 'scheduled',
            notificationId,
          },
        };
      }

      case 'update_reminder': {
        const id = String(args.id || '');
        const existing = await getReminder(id);
        if (!existing) return { name, ok: false, error: 'reminder not found' };

        const text =
          typeof args.text === 'string' && args.text.trim()
            ? args.text.trim()
            : existing.text;
        const fireAt =
          typeof args.fireAt === 'string' && args.fireAt
            ? new Date(normalizeIso(args.fireAt)).toISOString()
            : existing.fireAt;

        if (!isFuture(fireAt, now)) {
          return { name, ok: false, error: 'new fireAt must be in the future' };
        }

        await cancelReminderNotification(existing.notificationId);
        const notificationId = await scheduleReminderNotification({
          ...existing,
          text,
          fireAt,
        });
        const saved = await patchReminder(id, {
          text,
          fireAt,
          dedupeKey: reminderDedupeKey(text, fireAt),
          status: 'scheduled',
          notificationId: notificationId || undefined,
        });
        return { name, ok: true, result: { reminder: saved } };
      }

      case 'complete_reminder': {
        const id = String(args.id || '');
        const existing = await getReminder(id);
        if (!existing) return { name, ok: false, error: 'reminder not found' };
        await cancelReminderNotification(existing.notificationId);
        const saved = await patchReminder(id, {
          status: 'done',
          notificationId: undefined,
        });
        return { name, ok: true, result: { reminder: saved } };
      }

      case 'snooze_reminder': {
        const id = String(args.id || '');
        const minutes =
          typeof args.minutes === 'number' && args.minutes > 0
            ? args.minutes
            : SNOOZE_MINUTES;
        const existing = await getReminder(id);
        if (!existing) return { name, ok: false, error: 'reminder not found' };

        await cancelReminderNotification(existing.notificationId);
        const fireAt = new Date(now.getTime() + minutes * 60_000).toISOString();
        const notificationId = await scheduleReminderNotification({
          ...existing,
          fireAt,
        });
        const saved = await patchReminder(id, {
          fireAt,
          status: 'snoozed',
          notificationId: notificationId || undefined,
        });
        return {
          name,
          ok: true,
          result: { reminder: saved, snoozedMinutes: minutes },
        };
      }

      case 'list_reminders': {
        const includeDone = Boolean(args.includeDone);
        const list = (await loadReminders())
          .filter((r) => includeDone || r.status !== 'done')
          .sort((a, b) => (a.fireAt < b.fireAt ? -1 : 1))
          .slice(0, 30);
        return {
          name,
          ok: true,
          result: {
            count: list.length,
            reminders: list.map((r) => ({
              id: r.id,
              text: r.text,
              fireAt: r.fireAt,
              status: r.status,
              lastReply: r.lastReply,
            })),
          },
        };
      }

      case 'plan_my_day': {
        const date =
          typeof args.date === 'string' && args.date
            ? args.date.slice(0, 10)
            : today;
        const rawItems = Array.isArray(args.items) ? args.items : [];
        if (rawItems.length === 0) {
          return { name, ok: false, error: 'items must be non-empty' };
        }
        const mode =
          args.mode === 'replace' || args.mode === 'merge'
            ? args.mode
            : 'merge';

        const items = rawItems.map((raw) => {
          const o = (raw || {}) as Record<string, unknown>;
          return {
            title: String(o.title || '').trim() || 'Untitled',
            durationMin:
              typeof o.durationMin === 'number' ? o.durationMin : undefined,
            notes: typeof o.notes === 'string' ? o.notes : undefined,
            start: typeof o.start === 'string' ? o.start : undefined,
          };
        });

        const plan = await writeDayPlan({
          date,
          items,
          summary: typeof args.summary === 'string' ? args.summary : undefined,
          mode,
          status: 'draft',
        });

        return {
          name,
          ok: true,
          result: {
            date: plan.date,
            revision: plan.revision,
            mode,
            itemCount: plan.items.length,
            items: plan.items.map(publicItem),
            summary: plan.summary,
          },
        };
      }

      case 'add_day_item': {
        const date =
          typeof args.date === 'string' && args.date
            ? args.date.slice(0, 10)
            : today;
        const title = String(args.title || '').trim();
        if (!title) return { name, ok: false, error: 'title required' };

        const plan = await writeDayPlan({
          date,
          mode: 'merge',
          items: [
            {
              title,
              durationMin:
                typeof args.durationMin === 'number'
                  ? args.durationMin
                  : undefined,
              notes: typeof args.notes === 'string' ? args.notes : undefined,
              start: typeof args.start === 'string' ? args.start : undefined,
            },
          ],
          status: 'draft',
        });
        return {
          name,
          ok: true,
          result: { date: plan.date, revision: plan.revision, items: plan.items.map(publicItem) },
        };
      }

      case 'complete_day_item': {
        const itemId = String(args.itemId || '');
        let date =
          typeof args.date === 'string' && args.date
            ? args.date.slice(0, 10)
            : today;
        let hit = await getDayPlan(date);
        if (!hit || !hit.items.some((i) => i.id === itemId)) {
          const found = await findDayItem(itemId);
          if (!found) return { name, ok: false, error: 'day item not found' };
          date = found.date;
          hit = await getDayPlan(date);
        }
        const plan = await patchDayItem(date, itemId, { status: 'done' });
        return {
          name,
          ok: true,
          result: { date, items: plan?.items.map(publicItem) || [] },
        };
      }

      case 'list_day_plan': {
        const date =
          typeof args.date === 'string' && args.date
            ? args.date.slice(0, 10)
            : today;
        const plan = await getDayPlan(date);
        return {
          name,
          ok: true,
          result: plan
            ? {
                date: plan.date,
                revision: plan.revision,
                status: plan.status,
                summary: plan.summary,
                items: plan.items.map(publicItem),
              }
            : { date, items: [], empty: true },
        };
      }

      case 'open_week_plan': {
        opts.openWeekPlan?.();
        return { name, ok: true, result: { opened: true } };
      }

      default:
        return { name, ok: false, error: `Unknown tool ${name}` };
    }
  } catch (err: any) {
    return {
      name,
      ok: false,
      error: err?.message || String(err),
    };
  }
}

function publicItem(i: DayItem) {
  return {
    id: i.id,
    title: i.title,
    status: i.status,
    durationMin: i.durationMin,
    start: i.start,
    notes: i.notes,
  };
}
