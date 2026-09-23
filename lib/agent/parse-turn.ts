/**
 * Pure parse for the LLM JSON tool-call protocol.
 * Kept free of network / storage imports so tests and any caller can use it alone.
 */

import type { AgentToolName, AgentTurn } from './types';

function stripFences(text: string): string {
  let t = text.trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  return t;
}

export function parseAgentTurn(raw: string): AgentTurn | null {
  try {
    const obj = JSON.parse(stripFences(raw));
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const reply = typeof obj.reply === 'string' ? obj.reply : '';
    const rawCalls = Array.isArray(obj.toolCalls) ? obj.toolCalls : [];
    const toolCalls = rawCalls
      .map((c: any) => ({
        name: String(c?.name || '') as AgentToolName,
        args: (c?.args && typeof c.args === 'object' ? c.args : {}) as Record<
          string,
          unknown
        >,
      }))
      .filter((c) => c.name.length > 0);
    if (!reply && toolCalls.length === 0) return null;
    return { reply, toolCalls };
  } catch {
    return null;
  }
}
