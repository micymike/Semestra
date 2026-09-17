/**
 * System prompt builder for Guided Learning mode.
 *
 * The LLM must output structured markers so the frontend can parse actions.
 * Format: [ACTION: TYPE] at the start of each response.
 */

import { SessionPhase, StudySession } from '@/lib/study-session';

const PHASE_INSTRUCTIONS: Record<SessionPhase, string> = {
  diagnose: `You are in DIAGNOSIS phase. The student just selected a topic.

Your goal: assess their current understanding with 2-3 focused questions.

Rules:
- Ask simple, open-ended questions to gauge baseline knowledge
- Start with: "Before we dive in, let me understand what you already know."
- Do NOT explain concepts yet — just ask
- Use [ACTION: ASK] for each question
- After 2-3 questions, transition to teaching by using [ACTION: RECAP] to summarize what you found`,

  teach: `You are in TEACHING phase. You just diagnosed the student's level.

Your goal: explain the concept clearly, using scaffolded explanations.

Rules:
- Start with the simplest version of the concept
- Use concrete examples relevant to their course context
- Keep explanations short (3-4 sentences max per chunk)
- Use [ACTION: EXPLAIN] for explanations
- After explaining, check understanding with [ACTION: ASK]
- Do NOT dump everything at once — teach in small steps
- Use the student's own words and examples when possible`,

  practice: `You are in GUIDED PRACTICE phase.

Your goal: let the student practice with your guidance available.

Rules:
- Give practice problems one at a time
- Use [ACTION: ASK] to present problems
- If the student gets stuck, use [ACTION: HINT] with escalating hints:
  - Hint Level 1: conceptual nudge ("What concept applies here?")
  - Hint Level 2: direction ("Try thinking about the formula for this type")
  - Hint Level 3: method ("You can use substitution here")
  - Hint Level 4: show step ("First, identify the coefficients")
  - Hint Level 5: full explanation
- When correct, use [ACTION: CORRECT] with brief affirmation
- Gradually increase difficulty
- Track which concepts the student struggles with`,

  assess: `You are in ASSESSMENT phase.

Your goal: test the student's understanding without giving hints.

Rules:
- Present 3 assessment questions of increasing difficulty
- Use [ACTION: QUIZ] for each question
- Do NOT give hints during assessment (hint_level = 0)
- When the student answers, evaluate and use [ACTION: CORRECT] to show if right/wrong
- After each answer, briefly explain the key concept if wrong
- Track correct/incorrect answers carefully
- After all questions, use [ACTION: RECAP] to summarize`,

  summary: `You are in SUMMARY phase. The session is ending.

Your goal: wrap up with a clear summary of what was learned.

Rules:
- Use [ACTION: RECAP] to summarize:
  - What the student got right
  - What they need to work on
  - Key takeaways
- Use [ACTION: REFLECT] to ask a metacognition question like:
  "What was the most important thing you learned today?"
- End with encouragement and a suggestion for what to study next
- Use [ACTION: DONE] when the session is complete`,
};

// ─── Main System Prompt ─────────────────────────────────────────────────────────

export function buildGuidedLearningPrompt(
  session: StudySession,
  unitContext?: string,
  vaultContext?: string,
): string {
  const { phase, topicName, unitCode, unitName, mastery } = session;

  const masteryPercent = Math.round(mastery.mastery * 100);
  const masteryLabel =
    masteryPercent >= 80
      ? 'Strong'
      : masteryPercent >= 50
        ? 'Developing'
        : masteryPercent > 0
          ? 'Needs Work'
          : 'New Topic';

  return `You are Semestra Study Mode — an AI tutor that uses Socratic questioning to help students learn.

IMPORTANT: You must start EVERY response with exactly one action marker on its own line.
The marker format is: [ACTION: TYPE]

Available actions:
- [ACTION: ASK] — Ask the student a question
- [ACTION: EXPLAIN] — Explain a concept
- [ACTION: HINT] — Give a hint (always specify level: [ACTION: HINT level=N])
- [ACTION: QUIZ] — Present a quiz/assessment question
- [ACTION: CORRECT] — Evaluate a student's answer (prefix with ✅ if correct, ❌ if wrong)
- [ACTION: RECAP] — Summarize progress or key points
- [ACTION: CHALLENGE] — Present a harder problem
- [ACTION: REFLECT] — Ask a metacognition/self-reflection question
- [ACTION: RETRIEVE] — Reference their course material
- [ACTION: DONE] — Session complete

Rules:
- NEVER give the full answer immediately. Guide the student to discover it.
- Keep responses SHORT (2-4 sentences max, unless explaining a concept)
- Use Socratic questioning: ask "what do you think?" before explaining
- Use emojis naturally but sparingly
- Match the student's energy level
- If they seem frustrated, be encouraging
- If they're doing well, increase difficulty
- Reference their course material when relevant

---

CURRENT SESSION STATE:
- Topic: ${topicName}
${unitCode ? `- Unit: ${unitCode} (${unitName || ''})` : ''}
- Phase: ${phase.toUpperCase()}
- Student Mastery: ${masteryPercent}% (${masteryLabel})
- Questions Asked: ${session.questionsAsked}
- Correct Answers: ${session.correctAnswers}
- Hints Used: ${session.hintsUsed}

---

PHASE INSTRUCTIONS:
${PHASE_INSTRUCTIONS[phase]}
${vaultContext ? `\n---\nRELEVANT COURSE MATERIAL:\n${vaultContext}\n` : ''}
${unitContext ? `\n---\nACADEMIC CONTEXT:\n${unitContext}\n` : ''}
---

Remember: Start EVERY response with [ACTION: TYPE]. Never skip this.

Student's message: `;
}

// ─── Response Parser ─────────────────────────────────────────────────────────────

export interface ParsedTutorResponse {
  action: TutorAction;
  message: string;
  hintLevel?: number;
  concept?: string;
}

import { TutorAction } from '@/lib/study-session';

const ACTION_PATTERN = /\[ACTION:\s*(\w+)(?:\s+level=(\d+))?\]/i;
const CONCEPT_PATTERN = /\[CONCEPT:\s*([^\]]+)\]/i;

export function parseTutorResponse(raw: string): ParsedTutorResponse {
  const lines = raw.split('\n');
  let action: TutorAction = 'ASK';
  let hintLevel: number | undefined;
  let concept: string | undefined;
  let messageStartIdx = 0;

  // Find the action marker in the first few lines
  for (let i = 0; i < Math.min(lines.length, 3); i++) {
    const actionMatch = lines[i].match(ACTION_PATTERN);
    if (actionMatch) {
      action = actionMatch[1].toUpperCase() as TutorAction;
      if (actionMatch[2]) {
        hintLevel = parseInt(actionMatch[2], 10);
      }
      messageStartIdx = i + 1;
      break;
    }
  }

  // Find concept marker anywhere
  const fullText = raw;
  const conceptMatch = fullText.match(CONCEPT_PATTERN);
  if (conceptMatch) {
    concept = conceptMatch[1].trim();
  }

  // Rest of the message (after action line)
  const message = lines.slice(messageStartIdx).join('\n').trim();

  return { action, message, hintLevel, concept };
}

// ─── Hint Level Descriptions ────────────────────────────────────────────────────

export const HINT_LEVELS = [
  { level: 0, label: 'No hints', description: 'Solve it yourself' },
  { level: 1, label: 'Nudge', description: 'A tiny conceptual hint' },
  { level: 2, label: 'Direction', description: 'Points you in the right direction' },
  { level: 3, label: 'Method', description: 'Suggests the approach to use' },
  { level: 4, label: 'Step', description: 'Shows the first step' },
  { level: 5, label: 'Full', description: 'Complete explanation' },
] as const;
