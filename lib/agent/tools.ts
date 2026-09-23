/**
 * LLM tool schemas — vocabulary-free.
 *
 * The model sees free-text student language and picks tools + JSON args.
 * We do NOT pre-classify with regex; the model is the NLU.
 */

import type { AgentToolName } from './types';

export interface AgentToolSchema {
  name: AgentToolName;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export const AGENT_TOOLS: AgentToolSchema[] = [
  {
    name: 'create_reminder',
    description:
      'Schedule a local one-shot reminder. Resolve relative times ("in 2 hours", "at 3pm", "tomorrow morning") to an absolute ISO datetime using the provided current time and timezone. Fire even when the app is closed.',
    parameters: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'Short reminder body as the student would want to read it',
        },
        fireAt: {
          type: 'string',
          description:
            'ISO 8601 local datetime e.g. 2026-09-23T15:00:00. Must be in the future.',
        },
        sourceText: {
          type: 'string',
          description: 'The original student message (for audit/dedupe)',
        },
      },
      required: ['text', 'fireAt'],
    },
  },
  {
    name: 'update_reminder',
    description: 'Change text and/or fire time of an existing reminder by id.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        text: { type: 'string' },
        fireAt: { type: 'string', description: 'New ISO datetime' },
      },
      required: ['id'],
    },
  },
  {
    name: 'complete_reminder',
    description: 'Mark a reminder done and cancel its notification.',
    parameters: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'snooze_reminder',
    description: 'Push a reminder later by N minutes (default 60) and reschedule.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        minutes: { type: 'number', description: 'Minutes from now (default 60)' },
      },
      required: ['id'],
    },
  },
  {
    name: 'list_reminders',
    description: 'List upcoming and recent reminders. Use when the student asks what is scheduled.',
    parameters: {
      type: 'object',
      properties: {
        includeDone: { type: 'boolean', description: 'Default false' },
      },
    },
  },
  {
    name: 'plan_my_day',
    description:
      'Create or revise today\'s (or a given date\'s) to-do day plan from a list of things the student wants to achieve. If a plan already exists for that date, items are merged as a new revision — never silently wipe done items without include them or marking replace.',
    parameters: {
      type: 'object',
      properties: {
        date: {
          type: 'string',
          description: 'YYYY-MM-DD. Omit for today (use context.today).',
        },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              durationMin: { type: 'number' },
              notes: { type: 'string' },
              start: { type: 'string', description: 'Optional HH:MM' },
            },
            required: ['title'],
          },
        },
        summary: { type: 'string', description: 'One short coach sentence' },
        mode: {
          type: 'string',
          enum: ['replace', 'merge'],
          description:
            'replace = new list is the full day (keep completed). merge = add to existing. Default merge.',
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'add_day_item',
    description: 'Add one item to an existing day plan (creates the day if missing).',
    parameters: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'YYYY-MM-DD optional, default today' },
        title: { type: 'string' },
        durationMin: { type: 'number' },
        notes: { type: 'string' },
        start: { type: 'string', description: 'HH:MM optional' },
      },
      required: ['title'],
    },
  },
  {
    name: 'complete_day_item',
    description: 'Mark a day-plan item done.',
    parameters: {
      type: 'object',
      properties: {
        date: { type: 'string' },
        itemId: { type: 'string' },
      },
      required: ['itemId'],
    },
  },
  {
    name: 'list_day_plan',
    description: 'Read the day plan for a date (default today).',
    parameters: {
      type: 'object',
      properties: { date: { type: 'string', description: 'YYYY-MM-DD optional' } },
    },
  },
  {
    name: 'open_week_plan',
    description:
      'Use only if the student wants the full weekly schedule / buffer-aware week plan UI.',
    parameters: { type: 'object', properties: {} },
  },
];

export function toolsJsonForPrompt(): string {
  return JSON.stringify(AGENT_TOOLS, null, 2);
}
