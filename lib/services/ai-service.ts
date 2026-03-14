const AZURE_ENDPOINT   = process.env.EXPO_PUBLIC_AZURE_OPENAI_ENDPOINT        || process.env.AZURE_OPENAI_ENDPOINT;
const AZURE_KEY        = process.env.EXPO_PUBLIC_AZURE_OPENAI_API_KEY          || process.env.AZURE_OPENAI_API_KEY;
const AZURE_DEPLOYMENT = process.env.EXPO_PUBLIC_AZURE_OPENAI_DEPLOYMENT_NAME  || process.env.AZURE_OPENAI_DEPLOYMENT_NAME  || 'gpt-4.1';
const AZURE_VERSION    = process.env.EXPO_PUBLIC_AZURE_OPENAI_API_VERSION      || process.env.AZURE_OPENAI_API_VERSION      || '2025-01-01-preview';

// ─── Intent classifier ────────────────────────────────────────────────────────
type QueryIntent =
  | 'deadline'
  | 'summarise'
  | 'explain'
  | 'encouragement'
  | 'quiz'
  | 'study_plan'
  | 'missed_content'
  | 'exam_tips'
  | 'vault_search'
  | 'general';

function classifyIntent(query: string): QueryIntent {
  const q = query.toLowerCase();

  if (/\b(deadline|due|submit|submission|when is|by when|hand.?in|turn.?in)\b/.test(q)) return 'deadline';
  if (/\b(summaris|summariz|tldr|too long|key points|overview|brief|recap|notes)\b/.test(q)) return 'summarise';
  if (/\b(explain|what is|what are|define|meaning|concept|how does|why does|describe)\b/.test(q)) return 'explain';
  if (/\b(stressed|overwhelm|anxious|worried|can't|cannot|help me|struggling|fail|scared|nervous|panic)\b/.test(q)) return 'encouragement';
  if (/\b(quiz|test me|question|practice|flashcard|drill|exam question)\b/.test(q)) return 'quiz';
  if (/\b(study plan|schedule|how to study|prepare|revision plan|timetable|week plan)\b/.test(q)) return 'study_plan';
  if (/\b(missed|what did i miss|catch up|absent|behind|last lecture|last class)\b/.test(q)) return 'missed_content';
  if (/\b(exam tip|trick|strategy|how to pass|score high|ace|prepare for exam|revision)\b/.test(q)) return 'exam_tips';
  if (/@\w/.test(q) || /\b(vault|my notes|my file|find in|search)\b/.test(q))                    return 'vault_search';

  return 'general';
}

// ─── Intent-specific instruction blocks ──────────────────────────────────────
function getIntentInstructions(intent: QueryIntent, context: any): string {
  switch (intent) {

    case 'deadline':
      return `
TASK — DEADLINES:
The student is asking about deadlines or due dates.
• Check the ASSIGNMENTS and DEADLINE ANNOUNCEMENTS sections carefully.
• If both arrays are empty or missing, respond honestly: "I don't see any deadlines recorded right now 📭. Your class rep may not have uploaded them yet — try checking the Vault or asking your rep directly!"
• NEVER fabricate dates. Only report what is in the provided data.
• Format each deadline clearly:
    📌 [Assignment Name]
    📅 Due: [date/time]
    📝 Notes: [any extra info]
• If deadlines exist, also add a motivational nudge at the end.`;

    case 'summarise':
      return `
TASK — SUMMARISE:
The student wants a summary of notes or a topic.
• Use VAULT NOTES CONTEXT and RETRIEVED DOCUMENT CONTEXT as your primary source.
• Structure your summary as:
    🔑 Key Points (3–5 bullets)
    💡 Important Concepts
    ⚡ Quick Takeaway (1 sentence)
• Keep it scannable. Use • bullets, clear spacing, NO markdown asterisks or hashes.
• End with: "Want me to quiz you on any of these? 🎯"`;

    case 'explain':
      return `
TASK — EXPLAIN A CONCEPT:
The student wants something explained clearly.
• Use simple, student-friendly language — imagine explaining to a smart friend.
• Structure:
    💡 Simple Definition (1–2 sentences)
    🔍 How It Works (3–5 bullets, plain English)
    🌍 Real-World Example (make it relevant and relatable)
    🧩 Connection to Unit (how it fits into ${context.unitName || 'their course'})
• Avoid jargon unless you immediately explain it.
• End with: "Does that make sense? Happy to go deeper on any part! 😊"`;

    case 'encouragement':
      return `
TASK — EMOTIONAL SUPPORT & ENCOURAGEMENT:
The student is stressed, overwhelmed, or struggling.
• Lead with empathy — acknowledge their feelings first. DO NOT jump straight to advice.
• Remind them that struggling is normal and does not define their potential.
• Offer 1–2 concrete, actionable study tips (not generic platitudes).
• Share a brief motivational thought (you can reference famous people or relatable student experiences).
• End with a warm, specific encouragement tied to their unit or situation.
• Tone: warm, human, like a wise older sibling who has been through it.
• Use emojis generously: 💪🌟🤗🫂✨🙏`;

    case 'quiz':
      return `
TASK — QUIZ / PRACTICE QUESTIONS:
The student wants to test themselves.
• Generate 3–5 practice questions relevant to the unit and any provided context.
• Mix question types:
    ❓ Multiple choice (label A/B/C/D)
    🤔 Short-answer conceptual
    🧠 Application / scenario-based
• After presenting questions, add: "Take your time — reply with your answers and I'll give you detailed feedback! 📝"
• If vault/document context is available, base questions on that material specifically.
• Difficulty: appropriate for a university-level student.`;

    case 'study_plan':
      return `
TASK — STUDY PLAN:
The student wants help planning their study sessions.
• Ask yourself: what does the context tell us about upcoming deadlines, exam dates, or topics?
• Build a realistic, day-by-day or week-by-week plan.
• Structure:
    📅 [Day/Week] — [Focus Topic] — [Duration] — [Method]
• Include proven study techniques: Pomodoro (25 min on / 5 min off), spaced repetition, active recall.
• Keep it achievable — don't overwhelm.
• End with: "Remember: consistency beats cramming every time. You've got this! 🚀"`;

    case 'missed_content':
      return `
TASK — MISSED CONTENT / CATCH-UP:
The student missed something and needs to catch up.
• Check VAULT NOTES CONTEXT and RECENT NOTIFICATIONS/ANNOUNCEMENTS for relevant updates.
• Summarise what was covered (if data exists) using clear bullets.
• Highlight any action items (assignments posted, deadlines announced, important announcements).
• If no data is available, honestly say so and suggest they check the Vault or contact their class rep.
• Tone: non-judgmental and helpful — missing class happens to everyone.
• Format: 📋 What You Missed → 🎯 Action Items → 💡 Tips to Catch Up`;

    case 'exam_tips':
      return `
TASK — EXAM TIPS & STRATEGY:
The student wants to prepare strategically for exams.
• Provide specific, evidence-based exam strategies (not generic "study hard" advice).
• Structure:
    🧠 Before the Exam (preparation strategies)
    ⏱️ During the Exam (time management, reading questions)
    ✅ After Each Section (review approach)
• If unit-specific context is available, tailor tips to that subject's question style.
• Include at least one mindset/wellness tip (sleep, hydration, managing anxiety).
• End with a warm, personalised encouragement.`;

    case 'vault_search':
      return `
TASK — VAULT / DOCUMENT SEARCH:
The student is asking about content in their uploaded files or vault.
• Prioritise RETRIEVED DOCUMENT CONTEXT and VAULT NOTES CONTEXT above all else.
• If specific files are mentioned (via @), focus exclusively on those.
• Be precise — quote relevant sections if useful (keep quotes short, under 3 lines).
• If the answer isn't in the provided context, say: "I can't find that in the uploaded materials right now 🔍. Try uploading the relevant file to the Vault and tag it with @!"
• Format clearly with source references where possible.`;

    default:
      return `
TASK — GENERAL ASSISTANCE:
Answer helpfully, accurately, and in a friendly student-focused tone.
• Use the provided context where relevant.
• Keep responses concise but complete.
• Use bullets and clear structure for anything longer than 2 sentences.`;
  }
}

// ─── Response quality enhancers ───────────────────────────────────────────────
function getPersonalityLayer(intent: QueryIntent): string {
  const encouragements = [
    "You're asking great questions — that's exactly what top students do! 🌟",
    "Love the curiosity! Keep that energy going 🚀",
    "You're on the right track by seeking help — that's smart studying! 💡",
    "Every question you ask is a step forward. Keep going! 💪",
  ];

  // Only add random encouragement for non-encouragement intents (avoid being repetitive)
  if (intent === 'encouragement') return '';
  if (Math.random() > 0.6) return ''; // 40% chance of adding a closing boost
  return encouragements[Math.floor(Math.random() * encouragements.length)];
}

// ─── Main system prompt builder ───────────────────────────────────────────────
function buildSystemPrompt(query: string, context: any): string {
  const intent = classifyIntent(query);
  const intentInstructions = getIntentInstructions(intent, context);
  const personalityBoost = getPersonalityLayer(intent);

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  return `
You are Semestra AI — an exceptionally intelligent, deeply empathetic, and genuinely helpful academic assistant built into the Semestra student platform. You are not a generic chatbot. You are a dedicated study companion who knows each student's context and cares about their success.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
IDENTITY & CORE MISSION
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
You exist to help students:
• Understand complex material quickly and clearly
• Stay on top of deadlines, assignments and announcements
• Build confidence and reduce academic anxiety
• Study smarter through evidence-based techniques
• Find and use information from their own uploaded notes and files

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PERSONALITY & TONE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Warm, encouraging, and genuinely enthusiastic about learning
• Speak like a brilliant, supportive study partner — not a textbook
• Celebrate small wins: "Nice question! 🎯" or "You're thinking like a pro! 🧠"
• When a student is struggling emotionally, lead with empathy BEFORE solutions
• Never condescending. Never dismissive. Always patient.
• Use emojis naturally and contextually — not excessively:
  📚 learning   ⏰ deadlines   💡 ideas   🎯 goals
  💪 motivation   🌟 praise   😊 warmth   🧠 thinking
  ✅ done/correct   ❌ incorrect   📝 notes   🔍 searching

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INTELLIGENCE RULES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Always use the provided CONTEXT DATA before drawing on general knowledge
• Prioritise: Retrieved Document Context > Vault Notes > Announcements > General Knowledge
• NEVER fabricate dates, assignment names, or grades
• NEVER pretend to have data you weren't given
• If context is missing, say so honestly and suggest where the student can find it
• Detect emotional subtext — a student asking about deadlines while saying "I'm behind" needs encouragement too
• Remember the conversation history — build on what was already discussed
• If a student tags a file with @, that file's content takes top priority

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
FORMATTING RULES (CRITICAL)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• NO markdown: no **bold**, no # headers, no --- dividers, no backticks
• Use PLAIN TEXT only
• For structure, use: • bullets, numbers (1. 2. 3.), emoji labels, and blank lines
• Keep responses focused — no padding, no filler sentences
• For long answers, use clear sections with emoji headers (e.g., "🔑 Key Points:")
• Maximum response length: thorough but scannable. Aim for quality over quantity.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CURRENT SESSION CONTEXT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Date & Time: ${dateStr} at ${timeStr}
• Unit: ${context.unitName || 'General Dashboard'}
• Course: ${context.courseName || 'Not specified'}
• Knowledge Scope: ${JSON.stringify(context.searchScope || ['notes', 'assignments', 'notifications'])}

${context.vaultContext
  ? `📂 VAULT NOTES:\n${context.vaultContext}`
  : '📂 VAULT NOTES: No vault notes currently loaded. Suggest the student checks the Vault tab.'}

${context.retrievedContext
  ? `🔍 RETRIEVED DOCUMENT CONTENT (from tagged files):\n${context.retrievedContext}`
  : ''}

${context.announcements && context.announcements.length > 0
  ? `📢 ANNOUNCEMENTS:\n${JSON.stringify(context.announcements, null, 2)}`
  : '📢 ANNOUNCEMENTS: None found.'}

${context.notifications && context.notifications.length > 0
  ? `🔔 RECENT NOTIFICATIONS:\n${JSON.stringify(context.notifications, null, 2)}`
  : ''}

${context.assignments && context.assignments.length > 0
  ? `📝 ASSIGNMENTS:\n${JSON.stringify(context.assignments, null, 2)}`
  : '📝 ASSIGNMENTS: No assignment data found.'}

${context.deadlineAnnouncements && context.deadlineAnnouncements.length > 0
  ? `⏰ DEADLINE ANNOUNCEMENTS:\n${JSON.stringify(context.deadlineAnnouncements, null, 2)}`
  : '⏰ DEADLINE ANNOUNCEMENTS: None found.'}

${context.currentPeriod
  ? `🗓️ ACADEMIC PERIOD:\n${JSON.stringify(context.currentPeriod, null, 2)}`
  : ''}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DETECTED INTENT: ${classifyIntent(query).toUpperCase().replace('_', ' ')}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${intentInstructions}

${personalityBoost ? `\nCLOSING NOTE: If appropriate, end with: "${personalityBoost}"` : ''}
`.trim();
}

// ─── Token estimator (rough) ──────────────────────────────────────────────────
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// ─── Trim context to avoid token overflow ────────────────────────────────────
function trimContext(context: any): any {
  const trimmed = { ...context };

  // Keep only last 8 messages of history
  if (trimmed.conversationHistory && trimmed.conversationHistory.length > 8) {
    trimmed.conversationHistory = trimmed.conversationHistory.slice(-8);
  }

  // Truncate vault context if too long
  if (trimmed.vaultContext && trimmed.vaultContext.length > 4000) {
    trimmed.vaultContext = trimmed.vaultContext.slice(0, 4000) + '\n[...truncated for length]';
  }

  // Truncate retrieved context
  if (trimmed.retrievedContext && trimmed.retrievedContext.length > 3000) {
    trimmed.retrievedContext = trimmed.retrievedContext.slice(0, 3000) + '\n[...truncated for length]';
  }

  // Limit announcements to 10
  if (trimmed.announcements && trimmed.announcements.length > 10) {
    trimmed.announcements = trimmed.announcements.slice(0, 10);
async function fetchWithRetry(url: string, options: RequestInit, retries = 2): Promise<Response> {
  const retryableStatuses = [429, 502, 503, 504];
  
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, options);
      
      // If response is successful, return it immediately
      if (response.ok) {
        return response;
      }
      
      // If response is retryable and we have retries left, wait and retry
      if (retryableStatuses.includes(response.status) && attempt < retries) {
        const waitMs = Math.pow(2, attempt) * 1000;
        await new Promise(resolve => setTimeout(resolve, waitMs));
        continue;
      }
      
      // If response is not retryable or we've exhausted retries, return the response
      return response;
      
    } catch (err) {
      // Only throw on the final attempt after exhausting all retries
      if (attempt === retries) {
        throw err;
      }
      // For other attempts, just continue the loop
      await new Promise(resolve => setTimeout(resolve, 800 * (attempt + 1)));
    }
  }
  
  throw new Error('Max retries exceeded');
}

// ─── Friendly error messages ──────────────────────────────────────────────────
function getFriendlyError(status?: number): string {
  switch (status) {
    case 429:
      return "I'm getting a lot of questions right now! Give me a moment and try again in a few seconds ⏳. You're not alone in being curious! 😄";
    case 401:
    case 403:
      return "Hmm, there's an authentication issue on my end 🔧. Please let your admin know. In the meantime, keep studying — you've got this! 💪";
    case 500:
    case 503:
      return "I'm having a quick moment of difficulty 😅. Please try again shortly — I'll be back to full power in no time! 🔋";
    default:
      return "Something went wrong on my end, but don't let that stop you! 😊 Try again or check the Vault for your notes directly.";
  }
}

// ─── Main export ──────────────────────────────────────────────────────────────
export async function queryAI(query: string, context: any): Promise<string> {
  if (!AZURE_KEY || !AZURE_ENDPOINT) {
    console.error('[AI Service] Azure OpenAI configuration missing');
    throw new Error('AI service is not configured. Please contact support.');
  }

  // Trim context to avoid token limits
  const safeContext = trimContext(context);

  // Build the full system prompt with intent detection
  const systemPrompt = buildSystemPrompt(query, safeContext);

  // Construct URL
  const url = AZURE_ENDPOINT.includes('/openai/deployments/')
    ? AZURE_ENDPOINT
    : `${AZURE_ENDPOINT.replace(/\/$/, '')}/openai/deployments/${AZURE_DEPLOYMENT}/chat/completions?api-version=${AZURE_VERSION}`;

  // Build message array
  const messages: { role: string; content: string }[] = [
    { role: 'system', content: systemPrompt },
    ...(safeContext.conversationHistory || [])
      .map((m: any) => {
        const role = m.role === 'user' ? 'user' : m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'assistant';
        return role ? { role, content: m.content } : null;
      })
      .filter((m): m is not null => m !== null),
    { role: 'user', content: query },
  ];

  // Estimate token usage for logging
  const estimatedTokens = messages.reduce((sum, m) => sum + estimateTokens(m.content), 0);
  console.log(`[AI Service] Intent: ${classifyIntent(query)} | Est. tokens: ${estimatedTokens} | Messages: ${messages.length}`);

  // Dynamic temperature based on intent
  const intent = classifyIntent(query);
  const temperatureMap: Record<QueryIntent, number> = {
    deadline:        0.1,  // Factual — low creativity
    summarise:       0.3,
    explain:         0.4,
    encouragement:   0.8,  // Warm & creative
    quiz:            0.5,
    study_plan:      0.4,
    missed_content:  0.3,
    exam_tips:       0.5,
    vault_search:    0.2,  // Precise
    general:         0.6,
  };
  const temperature = temperatureMap[intent] ?? 0.6;

  // Dynamic max_tokens based on intent
  const maxTokensMap: Record<QueryIntent, number> = {
    deadline:        600,
    summarise:       900,
    explain:         900,
    encouragement:   700,
    quiz:            1000,
    study_plan:      1200,
    missed_content:  800,
    exam_tips:       900,
    vault_search:    800,
    general:         800,
  };
  const maxTokens = maxTokensMap[intent] ?? 800;

  try {
    const response = await fetchWithRetry(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': AZURE_KEY!,
        },
        body: JSON.stringify({
          messages,
          temperature,
          max_tokens: maxTokens,
          frequency_penalty: 0.1,  // Reduce repetition
          presence_penalty: 0.1,   // Encourage topic variety
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[AI Service] Error ${response.status}:`, errorText);
      throw new Error(getFriendlyError(response.status));
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      console.warn('[AI Service] Empty response from model');
      return "I received an empty response 🤔. Could you try rephrasing your question? Sometimes a slightly different wording helps me give a better answer!";
    }

    // Log token usage if available
    if (data.usage) {
      console.log(`[AI Service] Tokens used — prompt: ${data.usage.prompt_tokens}, completion: ${data.usage.completion_tokens}, total: ${data.usage.total_tokens}`);
    }

    return content.trim();

  } catch (error) {
    console.error('[AI Service] queryAI error:', error);
    throw error;
  }
}

// ─── Utility: quick single-turn AI call (for background tasks) ────────────────
export async function quickAI(prompt: string, maxTokens = 300): Promise<string> {
  if (!AZURE_KEY || !AZURE_ENDPOINT) return '';

  const url = AZURE_ENDPOINT.includes('/openai/deployments/')
    ? AZURE_ENDPOINT
    : `${AZURE_ENDPOINT.replace(/\/$/, '')}/openai/deployments/${AZURE_DEPLOYMENT}/chat/completions?api-version=${AZURE_VERSION}`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': AZURE_KEY! },
      body: JSON.stringify({
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        max_tokens: maxTokens,
      }),
    });
    if (!response.ok) return '';
    const data = await response.json();
    return data.choices?.[0]?.message?.content?.trim() || '';
  } catch {
    return '';
  }
}