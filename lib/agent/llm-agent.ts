/**
 * LLM-as-brain agent (text → tool calls).
 *
 * No regex NLU. The model receives free text + tool schemas + local context
 * and returns JSON: { reply, toolCalls[] }. We execute tools locally and
 * persist everything in AsyncStorage.
 *
 * Protocol note: backend `/ai/complete` may not expose native OpenAI `tools`,
 * so we use a strict JSON tool-call protocol in the prompt (same idea as
 * function calling, just transport-compatible with our existing stack).
 */

import { simpleFreeAI } from '../simple-free-ai';
import {
  enqueuePendingTurn,
  formatLocalDay,
  getDayPlan,
  loadChat,
  loadReminders,
  newId,
} from './command-store';
import { executeTool, type ExecuteOptions } from './executor';
import { parseAgentTurn } from './parse-turn';
import { toolsJsonForPrompt } from './tools';
import type {
  AgentContextSnapshot,
  AgentToolResult,
  AgentTurn,
  ChatMessage,
} from './types';

const MAX_TURNS_TO_MODEL = 12;

export async function buildAgentContext(
  opts: { now?: Date } = {},
): Promise<AgentContextSnapshot> {
  const now = opts.now || new Date();
  const [reminders, dayPlan] = await Promise.all([
    loadReminders(),
    getDayPlan(formatLocalDay(now)),
  ]);
  return {
    now: now.toISOString(),
    today: formatLocalDay(now),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Nairobi',
    reminders: reminders.filter((r) => r.status !== 'done').slice(0, 20),
    dayPlan,
    weekPlanStatus: null,
  };
}

function systemPrompt(ctx: AgentContextSnapshot): string {
  return [
    'You are Semestra Study Planner AI — the brain of a local-first student command center.',
    'You receive plain TEXT from the student and respond with STRICT JSON only.',
    '',
    'JSON shape:',
    '{"reply": string, "toolCalls": [{"name": string, "args": object}]}',
    '',
    'Rules:',
    '- Use tools to create/update reminders and day plans. Do not invent that something was scheduled without a tool call.',
    '- Resolve relative times ("in 2 hours", "at 3pm", "tomorrow") using context.now and context.timezone.',
    '- fireAt must be an absolute ISO datetime in the future.',
    '- If an equivalent reminder already exists (same text+time), still call create_reminder — the store dedupes — and say it was already set if the tool result says duplicate (you may not know until after; prefer calling the tool).',
    '- Day plans: prefer plan_my_day for multi-item "plan my day" asks; add_day_item for single adds.',
    '- Merge into an existing day plan unless the student clearly wants a full replace.',
    '- Reply in warm, direct Semestra tone: short, no flattery, no hustle guilt. Coach, not cheerleader.',
    '- Max 2 sentences in reply unless the student asked a question.',
    '- Offline: if you cannot act, still return useful reply; the client queues when network fails.',
    '- Never mention internal tool names to the student unless helpful.',
    '- Text only — student is typing, not speaking.',
    '',
    'TOOLS:',
    toolsJsonForPrompt(),
    '',
    'CONTEXT:',
    JSON.stringify(
      {
        now: ctx.now,
        today: ctx.today,
        timezone: ctx.timezone,
        openReminders: ctx.reminders.map((r) => ({
          id: r.id,
          text: r.text,
          fireAt: r.fireAt,
          status: r.status,
          lastReply: r.lastReply,
        })),
        dayPlan: ctx.dayPlan
          ? {
              date: ctx.dayPlan.date,
              revision: ctx.dayPlan.revision,
              status: ctx.dayPlan.status,
              summary: ctx.dayPlan.summary,
              items: ctx.dayPlan.items.map((i) => ({
                id: i.id,
                title: i.title,
                status: i.status,
                durationMin: i.durationMin,
                start: i.start,
              })),
            }
          : null,
      },
      null,
      2,
    ),
  ].join('\n');
}

async function callModel(
  messages: { role: string; content: string }[],
): Promise<string> {
  const response = await simpleFreeAI.chatCompletion(
    messages as any,
    'study_plan',
    { maxTokens: 2048, temperature: 0.3 },
  );
  const text: string = response?.choices?.[0]?.message?.content?.trim() ?? '';
  if (!text) throw new Error('Empty AI response');
  return text;
}

export interface HandleUserTextResult {
  ok: boolean;
  reply: string;
  toolResults: AgentToolResult[];
  queuedOffline?: boolean;
  error?: string;
  chat: ChatMessage[];
  openedWeekPlan?: boolean;
}

/**
 * One user text → model → tools → (optional second model polish) → chat.
 */
export async function handleUserText(
  userText: string,
  opts: ExecuteOptions & { history?: ChatMessage[] } = {},
): Promise<HandleUserTextResult> {
  const now = opts.now || new Date();
  const text = userText.trim();
  if (!text) {
    return { ok: false, reply: '', toolResults: [], chat: opts.history || [] };
  }

  let history = opts.history || (await loadChat());
  const userMsg: ChatMessage = {
    id: newId('msg'),
    role: 'user',
    text,
    createdAt: now.toISOString(),
  };
  history = [...history, userMsg];

  let ctx: AgentContextSnapshot;
  try {
    ctx = await buildAgentContext({ now });
  } catch {
    ctx = {
      now: now.toISOString(),
      today: formatLocalDay(now),
      timezone: 'Africa/Nairobi',
      reminders: [],
      dayPlan: null,
    };
  }

  const modelMessages = [
    { role: 'system', content: systemPrompt(ctx) },
    ...history.slice(-MAX_TURNS_TO_MODEL).map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content:
        m.role === 'assistant'
          ? JSON.stringify({ reply: m.text, toolCalls: m.toolCalls || [] })
          : m.text,
    })),
    { role: 'user', content: text },
  ];

  let turn: AgentTurn | null;
  try {
    const raw = await callModel(modelMessages);
    turn = parseAgentTurn(raw);
    if (!turn) {
      // Model returned prose — treat entire body as reply, no tools
      turn = { reply: raw.replace(/^```json?|```$/g, '').trim(), toolCalls: [] };
    }
  } catch (err: any) {
    // Offline / AI down → queue for later, keep durable UX honest
    await enqueuePendingTurn(text);
    const offlineReply =
      "I'm offline so I couldn't run that yet — it's queued. Reminders and day plans already saved still work on your phone.";
    const assistant: ChatMessage = {
      id: newId('msg'),
      role: 'assistant',
      text: offlineReply,
      createdAt: new Date().toISOString(),
    };
    // history already includes userMsg — only append assistant
    history = [...history, assistant];
    return {
      ok: false,
      reply: offlineReply,
      toolResults: [],
      queuedOffline: true,
      error: err?.message || 'offline',
      chat: history,
    };
  }

  const toolResults: AgentToolResult[] = [];
  let openedWeekPlan = false;
  for (const call of turn.toolCalls || []) {
    const result = await executeTool(call.name, call.args, {
      ...opts,
      now,
      openWeekPlan: () => {
        openedWeekPlan = true;
        opts.openWeekPlan?.();
      },
    });
    toolResults.push(result);
  }

  // If tools ran, give the model one chance to phrase a natural confirmation
  let reply = turn.reply;
  if (toolResults.length > 0) {
    try {
      const follow = await callModel([
        { role: 'system', content: systemPrompt(await buildAgentContext({ now })) },
        {
          role: 'user',
          content: JSON.stringify({
            studentSaid: text,
            previousDraftReply: turn.reply,
            toolResults,
            instruction:
              'Tools finished. Return JSON {reply, toolCalls:[]} — one short confirmation for the student. No more tools unless something failed and you must retry once.',
          }),
        },
      ]);
      const polished = parseAgentTurn(follow);
      if (polished?.reply) reply = polished.reply;
      if (polished?.toolCalls?.length) {
        for (const call of polished.toolCalls) {
          const result = await executeTool(call.name, call.args, {
            ...opts,
            now,
          });
          toolResults.push(result);
        }
      }
    } catch {
      // keep draft reply
    }
  }

  if (!reply) reply = 'Done.';
  if (toolResults.some((r) => !r.ok && r.error)) {
    const failed = toolResults.find((r) => !r.ok);
    reply = `${reply} (${failed?.error || 'part of that failed'})`.trim();
  }

  const assistant: ChatMessage = {
    id: newId('msg'),
    role: 'assistant',
    text: reply,
    toolCalls: (turn.toolCalls || []).map((c) => ({
      name: c.name,
      args: c.args,
    })),
    createdAt: new Date().toISOString(),
  };
  history = [...history, assistant];

  return {
    ok: true,
    reply,
    toolResults,
    chat: history,
    openedWeekPlan,
  };
}

/** Process a free-text reply that arrived from a notification action. */
export async function handleNotificationReply(
  commandId: string,
  replyText: string,
  opts: ExecuteOptions = {},
): Promise<HandleUserTextResult> {
  const prefix = `Notification reply for reminder ${commandId}: ${replyText}`;
  return handleUserText(prefix, opts);
}
