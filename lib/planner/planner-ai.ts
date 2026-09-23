/**
 * Study Planner — AI plan generation.
 *
 * Design contract (Motion-style automation is NOT what we want):
 *   AI proposes → human approves → optional guilt-free replan.
 *
 * The heuristic engine always produces a valid skeleton first.
 * AI may humanize titles + write the coach summary + nudge times,
 * but it can never invent blocks outside the week or drop buffer rules.
 * On any AI failure we fall back to the heuristic plan untouched.
 */

import { simpleFreeAI } from '../simple-free-ai';
import { formatDay, parseDay, proposeWeeklyPlan } from './planner-service';
import { mergeAiIntoPlan, type AICoachOutput } from './plan-merge';
import type { ProposePlanInput, WeeklyPlan } from './types';

function stripFences(text: string): string {
  let t = text.trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const firstBrace = t.indexOf('{');
  const lastBrace = t.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    t = t.slice(firstBrace, lastBrace + 1);
  }
  return t;
}

function coerceJson(text: string): AICoachOutput | null {
  try {
    const parsed = JSON.parse(stripFences(text));
    if (parsed && typeof parsed === 'object') return parsed as AICoachOutput;
    return null;
  } catch {
    return null;
  }
}

/**
 * Build the deterministic plan, then ask the model to:
 *  1) rewrite titles into concrete next actions ("Draft intro paragraph" not "Essay")
 *  2) write a short coach summary in Semestra's tone
 *  3) optionally nudge block start times within the same free windows
 *
 * Validates every AI suggestion before accepting it.
 */
export async function generateWeeklyPlan(
  input: ProposePlanInput,
): Promise<WeeklyPlan> {
  const skeleton = proposeWeeklyPlan(input);

  if (skeleton.blocks.length === 0) {
    return {
      ...skeleton,
      summary:
        'Nothing to schedule this week yet — add a deadline or a personal task and I will build the plan.',
    };
  }

  try {
    const prefs = input.preferences || {};
    const weekStart = parseDay(skeleton.weekStart);
    const weekEnd = parseDay(skeleton.weekEnd);

    const taskDigest = input.tasks
      .map(
        (t) =>
          `- [${t.kind}${t.unitCode ? ` / ${t.unitCode}` : ''}] ${t.title} — ${t.durationMin}m, priority=${t.priority}${t.dueDate ? `, due ${t.dueDate.slice(0, 10)}` : ''}${t.notes ? `, notes: ${t.notes.slice(0, 120)}` : ''}`,
      )
      .join('\n');

    const blockDigest = skeleton.blocks
      .map(
        (b) =>
          `${b.day} ${b.start}-${b.end} | ${b.kind} | ${b.title}${b.unitCode ? ` (${b.unitCode})` : ''}`,
      )
      .join('\n');

    const system = [
      'You are Semestra Study Planner — an older-brother coach for a Kenyan university student.',
      'Tone: warm, direct, no hustle-culture guilt, no flattery.',
      'Rules:',
      '- NEVER pack every free hour. The plan already leaves buffer; keep it.',
      '- Rewrite vague titles into one concrete next action a tired student can start.',
      '- Class work AND personal work both matter; do not drop personal tasks.',
      '- Summary max 3 short sentences. Coach, not cheerleader.',
      '- Respond with STRICT JSON only. No markdown commentary.',
      'JSON shape:',
      '{"summary": string, "blocks": [{"day": "YYYY-MM-DD", "start": "HH:MM", "title": string}]}',
      'Each blocks[] entry must match an existing planned block (same day).',
      'You may change start times only within the same day, must not overlap other blocks you emit,',
      `and must stay between ${prefs.studyStart || '16:00'}–${prefs.studyEnd || '21:00'} on weekdays (weekends ${prefs.weekendStudyStart || '10:00'}–${prefs.weekendStudyEnd || '17:00'}).`,
      `Week is ${formatDay(weekStart)} (Mon) through ${formatDay(weekEnd)} (Sun).`,
    ].join('\n');

    const user = [
      'TASKS:',
      taskDigest || '(none)',
      '',
      'HEURISTIC PLAN (valid skeleton — improve titles/summary; may nudge times carefully):',
      blockDigest,
      '',
      'Return JSON now.',
    ].join('\n');

    const response = await simpleFreeAI.chatCompletion(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      'study_plan',
      { maxTokens: 2048, temperature: 0.4 },
    );

    const text: string =
      response?.choices?.[0]?.message?.content?.trim() ?? '';
    const ai = coerceJson(text);
    if (!ai) {
      return {
        ...skeleton,
        summary: skeleton.summary || 'Here is your week. Approve when it looks right.',
      };
    }

    return mergeAiIntoPlan(skeleton, ai);
  } catch (err) {
    console.warn('[planner] AI enhance failed, using heuristic plan:', err);
    return skeleton;
  }
}

/** One-shot: load tasks → propose (AI-enhanced) plan. */
export async function buildWeekPlan(
  options: {
    weekOf?: Date | string;
    tasks: ProposePlanInput['tasks'];
    fixedBusy?: ProposePlanInput['fixedBusy'];
    preferences?: ProposePlanInput['preferences'];
    now?: Date;
    enhanceWithAi?: boolean;
  },
): Promise<WeeklyPlan> {
  const input: ProposePlanInput = {
    weekOf: options.weekOf || new Date(),
    tasks: options.tasks,
    fixedBusy: options.fixedBusy,
    preferences: options.preferences,
    now: options.now,
  };

  if (options.enhanceWithAi === false) {
    return proposeWeeklyPlan(input);
  }
  return generateWeeklyPlan(input);
}
