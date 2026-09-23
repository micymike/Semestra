/**
 * Local-first agent types.
 *
 * The LLM never owns state. It only emits ToolCalls.
 * Everything durable lives in AsyncStorage as Commands / DayItems / ChatMessages
 * so reminders and day plans work offline after they've been created.
 */

export type CommandStatus =
  | 'pending'
  | 'scheduled'
  | 'done'
  | 'snoozed'
  | 'cancelled'
  | 'failed';

export type AgentToolName =
  | 'create_reminder'
  | 'update_reminder'
  | 'complete_reminder'
  | 'snooze_reminder'
  | 'list_reminders'
  | 'plan_my_day'
  | 'add_day_item'
  | 'complete_day_item'
  | 'list_day_plan'
  | 'open_week_plan';

/** One durable reminder the OS can fire offline. */
export interface ReminderCommand {
  id: string;
  type: 'reminder';
  /** What the student asked to be reminded about */
  text: string;
  /** Local ISO datetime when it should fire */
  fireAt: string;
  status: CommandStatus;
  /** expo-notifications identifier once scheduled */
  notificationId?: string;
  /** Idempotency key — same intent won't double-schedule */
  dedupeKey: string;
  createdAt: string;
  updatedAt: string;
  /** Latest free-text reply from the notification shade (if any) */
  lastReply?: string;
  sourceText?: string;
}

export interface DayItem {
  id: string;
  title: string;
  durationMin?: number;
  notes?: string;
  status: 'todo' | 'done' | 'skipped';
  /** Optional preferred start HH:MM when the day was planned with times */
  start?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DayPlan {
  /** YYYY-MM-DD */
  date: string;
  items: DayItem[];
  /** Bump when the student re-plans the same day */
  revision: number;
  summary?: string;
  status: 'draft' | 'active';
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  /** Tool calls the model asked for (assistant only) */
  toolCalls?: { name: AgentToolName; args: Record<string, unknown> }[];
  createdAt: string;
}

/** What the LLM returns in one shot (JSON protocol). */
export interface AgentTurn {
  reply: string;
  toolCalls?: {
    name: AgentToolName;
    args: Record<string, unknown>;
  }[];
}

export interface AgentContextSnapshot {
  now: string;
  today: string;
  timezone: string;
  reminders: ReminderCommand[];
  dayPlan: DayPlan | null;
  weekPlanStatus?: string | null;
}

export type AgentToolResult = {
  name: AgentToolName;
  ok: boolean;
  /** Machine-readable payload stored / shown to the model on multi-turn */
  result?: Record<string, unknown>;
  error?: string;
};

export interface AgentNotificationActionOutcome {
  handled: boolean;
  action?: string;
  reply?: string;
  error?: string;
  /** Push into planner chat UI when app comes forward */
  enqueueChat?: boolean;
}
