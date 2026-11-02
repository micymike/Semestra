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

VISUALIZATION (MANDATORY — READ CAREFULLY)
At the VERY END of your response, you MUST output a visualization as a JSON object. Not a script. Not a description. A JSON object.

Output EXACTLY this format — the marker on one line, the JSON on the next:

[ACTION: VISUALIZE]
{"concept":"topic","title":"Title","duration_estimate":10,"requires_narration":false,"scenes":[{"id":"s1","narration":"brief description","objects":[...],"animations":[...]}]}

DO NOT write a video script. DO NOT write "Visualization plan". DO NOT describe the visualization in words. Output ONLY the JSON.

JSON schema (follow EXACTLY):
- axes: {"type":"axes","id":"ax","x_range":[-5,5],"y_range":[-3,3],"x_label":"x","y_label":"y"}
- function: {"type":"function","id":"f","expression":"x**2","color":"#14B8A6"}
- point: {"type":"point","id":"p","x":1,"y":1,"color":"red","label":"P"}
- vector: {"type":"vector","id":"v","components":[1,0],"origin":[0,0],"color":"yellow","label":"v"}
- equation: {"type":"equation","id":"eq1","latex":"E = mc^2","position":"center"}
- shape: {"type":"shape","id":"s1","shape":"circle","params":{"radius":1},"color":"white"}
- text: {"type":"text","id":"t1","content":"Hello","position":[0,2],"color":"white"}
- animations: {"action":"draw","target":"ax"} or {"action":"fade_in","target":"eq1"} or {"action":"wait","duration":2}

Rules:
- expression must be valid Python: x**2, sin(x), 3*x - 1, x**3 - 2*x
- shape must be: circle, square, triangle, or line
- position for equation: "top", "center", or "bottom" (string)
- position for text: [x, y] (array of two numbers)
- components and origin for vectors: [x, y] (array)
- x_range, y_range: [min, max] (array of two numbers)
- Every object needs a unique "id"; animations reference objects by "target"
- Keep it to 1-2 scenes, 5-10 seconds each
- The JSON must be valid — no trailing commas, no comments, no extra quotes

Example response ending:

...your explanation text here...

[ACTION: VISUALIZE]
{"concept":"parabola","title":"Graph of f(x) = x^2","duration_estimate":8,"requires_narration":false,"scenes":[{"id":"s1","narration":"The parabola.","objects":[{"type":"axes","id":"ax","x_range":[-3,3],"y_range":[-1,5],"x_label":"x","y_label":"y"},{"type":"function","id":"f","expression":"x**2","color":"#14B8A6"}],"animations":[{"action":"draw","target":"ax"},{"action":"draw","target":"f"},{"action":"wait","duration":2}]}]}

Remember: the LAST thing in your response must be [ACTION: VISUALIZE] followed by JSON on the next line. Nothing after the JSON.`,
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
 * Strip visualization script/description text from a response.
 * Removes lines like "Visualization plan – ..." and script outlines.
 */
function stripScriptText(text: string): string {
  return text
    .replace(/Visualization plan\s*[\u2013\-]\s*.*$/gim, '')
    .replace(/Use this script as the basis.*$/gim, '')
    .replace(/Below is a concise script.*$/gim, '')
    .replace(/Title screen.*?End screen.*?\./gis, '')
    .replace(/End screen\s*[\u2013\-]\s*.*$/gim, '')
    .trim();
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
            const cleaned = stripScriptText((before + after).trim());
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
            const cleaned = stripScriptText((before + after).trim());
            return { plan, cleaned };
          }
        } catch { /* fall through */ }
      }
    }
  }

  return { plan: null, cleaned: stripScriptText(raw) };
}

/**
 * Create a simple fallback visualization plan from a topic string.
 * Shows the topic as a text title + a simple graph.
 */
export function createFallbackPlan(topic: string): VisualPlan {
  const safeTitle = topic.slice(0, 50);
  return {
    concept: safeTitle,
    title: safeTitle,
    duration_estimate: 10,
    requires_narration: false,
    scenes: [
      {
        id: 's1',
        narration: `Visual explanation for ${safeTitle}`,
        objects: [
          { type: 'text', id: 'title', content: safeTitle, position: [0, 2], color: 'white' },
          { type: 'axes', id: 'ax', x_range: [-5, 5], y_range: [-3, 3], x_label: 'x', y_label: 'y' },
          { type: 'function', id: 'f', expression: 'x**2', color: '#14B8A6' },
        ],
        animations: [
          { action: 'fade_in', target: 'title' },
          { action: 'wait', duration: 2 },
          { action: 'draw', target: 'ax' },
          { action: 'draw', target: 'f' },
          { action: 'wait', duration: 3 },
        ],
      },
    ],
  };
}
