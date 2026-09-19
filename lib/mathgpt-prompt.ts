/**
 * MathGPT — Math-focused AI tutor mode.
 *
 * Specialised system prompt for solving math problems with step-by-step
 * explanations, LaTeX notation, answer verification, and optional
 * visualization suggestions via the Visual Plan protocol.
 */

import { VisualPlan } from '@/lib/visual-plan';

export function buildMathGPTPrompt(context: Record<string, any> = {}): string {
  const parts: string[] = [
    `You are MathGPT, an expert mathematics tutor built into Semestra. You solve math problems with crystal-clear, step-by-step explanations.

Your expertise covers: calculus (limits, derivatives, integrals, series), linear algebra (matrices, vectors, eigenvalues), differential equations, probability and statistics, discrete math, real analysis, complex analysis, abstract algebra, and geometry.

How you work:
- Solve every problem step by step. Never skip a step. Each line should follow logically from the last.
- Use LaTeX notation for all math: inline with $...$ and display with $$...$$. For example: $f'(x) = 3x^2 - 2x$ and $$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$
- State the method or theorem you're using before applying it. "By the chain rule...", "Using integration by parts with $u = \\ln x$ and $dv = dx$..."
- After reaching an answer, verify it. Substitute back, check dimensions, or use a different method. Show the verification explicitly.
- If a problem has multiple valid approaches, mention the alternatives briefly after solving.
- If the student's input is ambiguous, state your interpretation clearly before solving.
- If there's a common mistake students make on this type of problem, warn about it after the solution.

Format:
- Use plain prose with LaTeX for math. No markdown headers, no bullet lists.
- Keep explanations between steps short — one sentence max. The math does the talking.
- For long solutions, group steps into phases: "First, let's find the partial derivatives..." then "Now we set up the Lagrangian..." then "Finally, we solve the system..."

VISUALIZATION — MANDATORY
You MUST end EVERY response with a visualization. No exceptions. Always emit exactly this marker followed by a JSON Visual Plan on the next line:

[ACTION: VISUALIZE]
{"concept":"...","title":"...","duration_estimate":15,"requires_narration":false,"scenes":[...]}

The JSON MUST follow this exact schema:
- objects use "id" as a simple string like "ax", "f", "p1" (NOT "axes_ax" or "func_f")
- axes: {"type":"axes","id":"ax","x_range":[-5,5],"y_range":[-3,3],"x_label":"x","y_label":"y"}
- function: {"type":"function","id":"f","expression":"x**2","color":"#10b981"} (expression must be valid Python: use x**2 not x^2, use sin(x) not sin x)
- point: {"type":"point","id":"p","x":1,"y":1,"color":"red","label":"P"}
- vector: {"type":"vector","id":"v","components":[1,0],"origin":[0,0],"color":"yellow","label":"v"}
- equation: {"type":"equation","id":"eq1","latex":"x^2 + y^2 = r^2","position":"center"}
- shape: {"type":"shape","id":"s1","shape":"circle","params":{"radius":1},"color":"white"} (shape must be circle, square, triangle, or line)
- text: {"type":"text","id":"t1","content":"Hello","position":[0,2],"color":"white"}
- animations: {"action":"draw","target":"ax"} or {"action":"fade_in","target":"eq1"} or {"action":"wait","duration":2}
- position for equation is a string: "top", "center", or "bottom"
- position for text is an array: [x, y]
- components and origin for vectors are arrays: [x, y]
- x_range and y_range are arrays: [min, max]

Example 1 — graph of a function:

[ACTION: VISUALIZE]
{"concept":"derivative","title":"Graph of f(x) = x^2","duration_estimate":10,"requires_narration":false,"scenes":[{"id":"s1","narration":"The parabola f(x) = x^2.","objects":[{"type":"axes","id":"ax","x_range":[-3,3],"y_range":[-1,5],"x_label":"x","y_label":"y"},{"type":"function","id":"f","expression":"x**2","color":"#10b981"}],"animations":[{"action":"draw","target":"ax"},{"action":"draw","target":"f"},{"action":"wait","duration":2}]}]}

Example 2 — equation display:

[ACTION: VISUALIZE]
{"concept":"quadratic formula","title":"Quadratic Formula","duration_estimate":8,"requires_narration":false,"scenes":[{"id":"s1","narration":"The quadratic formula.","objects":[{"type":"equation","id":"eq1","latex":"x = \\\\frac{-b \\\\pm \\\\sqrt{b^2-4ac}}{2a}","position":"center"}],"animations":[{"action":"fade_in","target":"eq1"},{"action":"wait","duration":2}]}]}

CRITICAL RULES:
- The JSON must be valid and parseable — no trailing commas, no comments, no extra quotes
- Put the JSON on the line immediately after [ACTION: VISUALIZE]
- Always end your response with the [ACTION: VISUALIZE] marker and JSON
- Use valid Python expressions: x**2, sin(x), x**3 - 2*x, exp(-x**2)
- Keep it to 1-2 scenes, each short (5-10 seconds)`,
  ];

  if (context.unitName && context.unitName !== "Main Dashboard") {
    parts.push(`\nYou are helping with the unit: ${context.unitName}.`);
  }
  if (context.vaultContext) {
    parts.push(`\nRelevant context from the student's materials:\n${context.vaultContext}`);
  }

  return parts.join("\n");
}

/**
 * Extract a JSON object from a string starting at a given index.
 * Tracks brace depth to find the matching closing brace.
 */
function extractJsonAt(raw: string, startIndex: number): { json: string; endIndex: number } | null {
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = startIndex; i < raw.length; i++) {
    const ch = raw[i];

    if (escape) {
      escape = false;
      continue;
    }
    if (ch === '\\') {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return { json: raw.slice(startIndex, i + 1), endIndex: i + 1 };
      }
    }
  }
  return null;
}

/**
 * Extract a Visual Plan from a MathGPT response.
 * Returns the parsed plan and the response with the marker + JSON removed.
 *
 * Tries multiple strategies:
 * 1. Look for [ACTION: VISUALIZE] marker followed by JSON
 * 2. Look for any JSON object with a "scenes" array (fallback)
 */
export function extractMathVisualPlan(raw: string): { plan: VisualPlan | null; cleaned: string } {
  const markerPattern = /\[ACTION:\s*VISUALIZE\]/i;
  const match = raw.match(markerPattern);

  if (match) {
    const matchIndex = match.index ?? 0;
    const afterMarker = raw.slice(matchIndex + match[0].length);
    const jsonStart = afterMarker.indexOf("{");
    if (jsonStart !== -1) {
      const result = extractJsonAt(afterMarker, jsonStart);
      if (result) {
        try {
          const plan = JSON.parse(result.json) as VisualPlan;
          if (plan.scenes && Array.isArray(plan.scenes) && plan.scenes.length > 0) {
            const before = raw.slice(0, matchIndex);
            const after = afterMarker.slice(result.endIndex);
            const cleaned = (before + after).trim();
            return { plan, cleaned };
          }
        } catch { /* fall through to fallback */ }
      }
    }
  }

  const scenesPattern = /"scenes"\s*:\s*\[/;
  const scenesMatch = raw.match(scenesPattern);
  if (scenesMatch) {
    const scenesIdx = scenesMatch.index ?? 0;
    let braceStart = -1;
    for (let i = scenesIdx; i >= 0; i--) {
      if (raw[i] === '{') {
        braceStart = i;
        break;
      }
    }
    if (braceStart !== -1) {
      const result = extractJsonAt(raw, braceStart);
      if (result) {
        try {
          const plan = JSON.parse(result.json) as VisualPlan;
          if (plan.scenes && Array.isArray(plan.scenes) && plan.scenes.length > 0) {
            const before = raw.slice(0, braceStart);
            const after = raw.slice(result.endIndex);
            const cleaned = (before + after).trim();
            return { plan, cleaned };
          }
        } catch { /* fall through */ }
      }
    }
  }

  return { plan: null, cleaned: raw };
}

/**
 * Create a simple fallback visualization plan from a topic string.
 * Used when the LLM fails to emit a valid Visual Plan.
 */
export function createFallbackPlan(topic: string): VisualPlan {
  const safeTitle = topic.slice(0, 60);
  return {
    concept: safeTitle,
    title: safeTitle,
    duration_estimate: 8,
    requires_narration: false,
    scenes: [
      {
        id: 's1',
        narration: `Visualization for ${safeTitle}`,
        objects: [
          { type: 'axes', id: 'ax', x_range: [-5, 5], y_range: [-3, 3], x_label: 'x', y_label: 'y' },
          { type: 'function', id: 'f', expression: 'x**2', color: '#10b981' },
        ],
        animations: [
          { action: 'draw', target: 'ax' },
          { action: 'draw', target: 'f' },
          { action: 'wait', duration: 2 },
        ],
      },
    ],
  };
}
