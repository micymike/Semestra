// Import simple free AI providers
import { stripMarkdown } from "../markdown-stripper";
import { IntentType, simpleFreeAI, EssayOptions, EssayChunk, queryAI as visionQueryAI } from "../simple-free-ai";

// ─── Intent classifier ────────────────────────────────────────────────────────
export type QueryIntent =
  | "deadline"
  | "summarise"
  | "explain"
  | "encouragement"
  | "quiz"
  | "study_plan"
  | "missed_content"
  | "exam_tips"
  | "vault_search"
  | "essay"
  | "guided_learning"
  | "deep_thinking"
  | "math"
  | "general";

function classifyIntent(query: string): QueryIntent {
  const q = query.toLowerCase();

  if (
    /\b(deadline|due|submit|submission|when is|by when|hand.?in|turn.?in)\b/.test(
      q,
    )
  )
    return "deadline";
  if (
    /\b(summaris|summariz|tldr|too long|key points|overview|brief|recap)\b/.test(
      q,
    )
  )
    return "summarise";
  if (
    /\b(solve|calculate|compute|simplify|expand|factor|derivative|integrate|integral|limit|equation|evaluate|prove|find the value|find x)\b/.test(q) ||
    /\d\s*[+\-*/^=]\s*[\dxa-z]/.test(q) ||
    /\\(frac|sqrt|int|sum|prod|lim)/.test(q)
  )
    return "math";
  if (
    /\b(explain|what is|what are|define|meaning|concept|how does|why does|describe)\b/.test(
      q,
    )
  )
    return "explain";
  if (
    /\b(stressed|overwhelm|anxious|worried|can't cope|struggling to cope|fail.*exam|scared|nervous|panic)\b/.test(
      q,
    )
  )
    return "encouragement";
  if (
    /\b(quiz|test me|practice|flashcard|drill|exam question)\b/.test(q)
  )
    return "quiz";
  if (
    /\b(study plan|schedule|how to study|revision plan|timetable|week plan)\b/.test(
      q,
    )
  )
    return "study_plan";
  if (
    /\b(missed class|what did i miss|catch up|absent|behind|last lecture|last class)\b/.test(
      q,
    )
  )
    return "missed_content";
  if (
    /\b(exam tip|trick|how to pass|score high|ace|prepare for exam)\b/.test(
      q,
    )
  )
    return "exam_tips";
  if (/@\w/.test(q) || /\b(vault|my notes|my file|find in|search)\b/.test(q))
    return "vault_search";
  if (
    /\b(essay|write an essay|write me|composition|academic writing|long form|dissertation|thesis)\b/.test(
      q,
    )
  )
    return "essay";

  return "general";
}

// ─── LLM-based intent classifier ──────────────────────────────────────────────
/**
 * Uses the LLM as the brain to determine intent instead of regex.
 * Sends a short, low-token prompt and parses the single-word response.
 * Uses a fast small model (llama-3.1-8b-instant) for low latency.
 * In-memory caches results for 5 minutes per query prefix.
 * Falls back to regex-based classifyIntent on any error.
 */

const INTENT_CACHE = new Map<string, { intent: QueryIntent; expires: number }>();
const INTENT_CACHE_TTL = 5 * 60 * 1000;
const FAST_CLASSIFY_MODEL = "llama-3.1-8b-instant";

export async function classifyIntentWithLLM(
  query: string,
  conversationHistory?: Array<{ role: string; content: string }>,
): Promise<QueryIntent> {
  const trimmedQuery = query.trim();

  // Fast path: very short conversational responses don't need LLM classification
  if (trimmedQuery.length <= 4 && /^(yes|no|ok|sure|yeah|nope|yep|nah|hi|hey|thx|ty)\b/i.test(trimmedQuery)) {
    return "general";
  }

  const cacheKey = trimmedQuery.slice(0, 100).toLowerCase().trim();
  const cached = INTENT_CACHE.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.intent;
  }

  try {
    const classificationPrompt = `You are an intent classifier for a university AI tutor app. Classify the student's message into exactly ONE of these intents:

- guided_learning: student wants to be TAUGHT, learn, study, or be tutored on a topic (e.g. "teach me X", "help me learn", "I want to study", "guide me through", "can you tutor me on")
- essay: student wants an ESSAY or long-form written piece (e.g. "write an essay", "write me a paper", "composition", "dissertation")
- deep_thinking: student wants deep step-by-step ANALYSIS or reasoning (e.g. "analyze", "break this down", "step by step", "reason through")
- math: student asks a MATH question — solving equations, calculations, derivatives, integrals, algebra (e.g. "solve 3x+7=22", "what is 2+2", "find the derivative", "calculate the integral")
- deadline: student asks about deadlines, due dates, or submissions
- summarise: student wants a summary or key points
- explain: student wants a concept explained
- encouragement: student is stressed, anxious, or needs motivation
- quiz: student wants practice questions, a quiz, or flashcards
- study_plan: student wants a study schedule or revision plan
- missed_content: student missed class and wants to catch up
- exam_tips: student wants exam strategies or tips
- vault_search: student wants to search their notes or uploaded files
- general: general question or conversation

Rules:
- If the student wants to LEARN or BE TAUGHT, choose guided_learning (not explain).
- If the student wants something WRITTEN for them, choose essay.
- Respond with ONLY the intent name, nothing else — no punctuation, no explanation.

Student message: "${query.replace(/"/g, '\\"').slice(0, 500)}"`;

    const messages: Array<{ role: string; content: any }> = [
      { role: "system", content: classificationPrompt },
      { role: "user", content: query.slice(0, 500) },
    ];

    const response = await simpleFreeAI.chatCompletion(messages, "general", {
      temperature: 0,
      maxTokens: 20,
    }, FAST_CLASSIFY_MODEL);

    const raw = response?.choices?.[0]?.message?.content?.trim().toLowerCase() || "";
    const validIntents: QueryIntent[] = [
      "deadline", "summarise", "explain", "encouragement", "quiz",
      "study_plan", "missed_content", "exam_tips", "vault_search",
      "essay", "guided_learning", "deep_thinking", "math", "general",
    ];

    const matched = validIntents.find((intent) => raw.includes(intent));
    if (matched) {
      INTENT_CACHE.set(cacheKey, { intent: matched, expires: Date.now() + INTENT_CACHE_TTL });
      return matched;
    }

    console.warn(`[AI Service] LLM intent unparseable: "${raw}", falling back to regex`);
    return classifyIntent(query);
  } catch (error) {
    console.warn("[AI Service] LLM intent classification failed, using regex:", error);
    return classifyIntent(query);
  }
}

// ─── Intent → AI Mode routing ──────────────────────────────────────────────────
/**
 * Maps an intent to an AI tutor mode. Only returns a non-null value
 * when the intent warrants switching modes; otherwise returns null
 * to signal "stay in the current mode".
 */
export function intentToAIMode(intent: QueryIntent): string | null {
  switch (intent) {
    case "guided_learning":
      return "guided";
    case "essay":
      return "essay";
    case "deep_thinking":
      return "thinking";
    default:
      return null;
  }
}

// ─── Extract @ tagged notes from query ────────────────────────────────────────
function extractTaggedNotes(query: string): string[] {
  const tagRegex = /@(\w+)/g;
  const matches = [];
  let match;

  while ((match = tagRegex.exec(query)) !== null) {
    matches.push(match[1].toLowerCase());
  }

  return matches;
}

// ─── Intent-specific instruction blocks ──────────────────────────────────────
function getIntentInstructions(intent: QueryIntent, context: any): string {
  switch (intent) {
    case "deadline":
      return `Task: Answer about deadlines. Use provided data only. Never fabricate dates. If no deadlines found, say so honestly.`;

    case "summarise":
      return `Task: Summarize notes or topics. Use vault context. Structure: Key Points (7- 10) bullets), Important Concepts, Quick Takeaway.`;

    case "explain":
      return `Task: Explain concepts clearly. Use simple language. Structure: Simple Definition, How It Works (3-5 bullets), Real-World Example, Connection to unit.`;

    case "encouragement":
      return `Task: Provide emotional support. Lead with empathy. Offer 1-2 concrete study tips. End with warm encouragement.`;

    case "quiz":
      return `Task: Generate 3-5 practice questions. Mix types: multiple choice, short-answer, application-based. Base on provided context if available.`;

    case "study_plan":
      return `Task: Create a realistic study plan. Structure: Day/Week - Focus Topic - Duration - Method. Include Pomodoro or spaced repetition techniques.`;

    case "missed_content":
      return `Task: Help student catch up. Summarize what was covered using provided notifications and announcements. Highlight action items. Use the actual notification data provided.`;

    case "exam_tips":
      return `Task: Provide exam strategies. Structure: Before Exam (prep), During Exam (time management), After Each Section (review). Include wellness tip.`;

    case "math":
      return `Task: Solve the math problem step by step.

FORMAT (follow exactly):
1. Briefly restate the problem in one line
2. Work through the solution — one calculation per line, no prose between steps
3. Mark the final answer clearly: **Answer: [result]**
4. ONLY AFTER the complete solution, add a brief 1-2 sentence explanation of the method used

RULES:
- Show the actual calculations (e.g., "3x = 22 - 7 = 15"), do NOT describe them in words
- One operation per line — keep it clean and scannable
- No lengthy theory, background, or introduction before solving
- Use LaTeX for math notation ($...$ or $$...$$)
- Explain AFTER solving, not during
- If the problem has multiple parts, solve each part separately with a clear label
- Do not over-explain — the working should speak for itself`;

    case "vault_search":
      const taggedNotes = extractTaggedNotes(context.query || "");
      if (taggedNotes.length > 0) {
        return `Task: Answer about specific tagged notes. Focus on notes tagged with: ${taggedNotes.join(", ")}. Use retrieved document context first. Be precise about the tagged content. If tagged note not found, suggest uploading it.`;
      }
      return `Task: Answer about vault content. Use retrieved document context first. Be precise. If answer not in context, suggest uploading relevant file.`;

    case "essay":
      return `Task: Write a comprehensive, well-structured academic essay. The student has requested an essay of approximately ${context.essayPages || 5} pages.

TITLE:
- Generate a proper academic title for the essay. The title should be concise, specific, and reflect the essay's argument or focus.
- NEVER repeat the student's prompt or question as the title.
- Place the title on the first line, followed by two blank lines before the body begins.
- Examples of good titles: "The Role of Artificial Intelligence in Transforming Modern Education", "Climate Change and Its Economic Implications for Sub-Saharan Africa"

Essay Requirements:
- Write in a natural, human academic tone. Vary sentence length and structure.
- Use contractions occasionally (don't, can't, won't) to sound natural.
- Include an engaging introduction with a clear thesis statement.
- Develop each body paragraph with topic sentences, evidence, analysis, and transitions.
- Use transitional phrases between paragraphs (However, Furthermore, In addition, Moreover, On the other hand, Consequently).
- Include real-world examples, case studies, or scenarios where relevant.
- Address counter-arguments or alternative perspectives where appropriate.
- End with a strong conclusion that synthesizes key points and restates the thesis.
- Target approximately ${context.essayPages ? context.essayPages * 400 : 2000} words.

Formatting:
- Use paragraph breaks (double newlines between paragraphs).
- Use clear section headings if the essay structure warrants them.
- Do NOT use markdown formatting like **bold** or # headers.
- Do NOT include page numbers, headers, or footers in the text.

Style:
- Sound like a thoughtful student wrote it, not a robot.
- Show critical thinking and analytical depth.
- Reference relevant concepts, theories, or frameworks naturally.
- Maintain academic integrity - cite ideas where appropriate.`;

    default:
      return `Task: Answer helpfully and accurately. Use provided context where relevant. Keep responses concise but complete.

IMPORTANT RULES FOR CODE AND SCRIPTS:
- When the user asks for code, a script, a program, or a code example, ALWAYS provide the actual working code in a code block.
- Do NOT just describe what the code would do — write the complete, runnable code.
- Use proper markdown code blocks with language tags (e.g. \`\`\`python, \`\`\`javascript).
- Include comments in the code to explain key steps.
- If the code is long, provide the full working version — don't truncate or say "here's a snippet".
- For requests involving libraries/frameworks, include the necessary imports and installation instructions.
- If you cannot write code for a specific request, explain why clearly.`;
  }
}

// ─── Token estimator (rough) ──────────────────────────────────────────────────
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// ─── Trim context to avoid token overflow ────────────────────────────────────
function trimContext(context: any): any {
  const trimmed = { ...context };

  // Keep only last 6 messages of history for balance between context and tokens
  if (trimmed.conversationHistory && trimmed.conversationHistory.length > 6) {
    trimmed.conversationHistory = trimmed.conversationHistory.slice(-6);
  }

  // Truncate vault context if too long
  if (trimmed.vaultContext && trimmed.vaultContext.length > 1500) {
    trimmed.vaultContext =
      trimmed.vaultContext.slice(0, 1500) + "\n[...truncated]";
  }

  // Truncate retrieved context
  if (trimmed.retrievedContext && trimmed.retrievedContext.length > 1000) {
    trimmed.retrievedContext =
      trimmed.retrievedContext.slice(0, 1000) + "\n[...truncated]";
  }

  // Limit announcements to 3
  if (trimmed.announcements && trimmed.announcements.length > 3) {
    trimmed.announcements = trimmed.announcements.slice(0, 3);
  }

  // Limit notifications to 3
  if (trimmed.notifications && trimmed.notifications.length > 3) {
    trimmed.notifications = trimmed.notifications.slice(0, 3);
  }

  return trimmed;
}

// ─── Format notifications for display ──────────────────────────────────────────
function formatNotifications(notifications: any[]): string {
  if (!notifications || notifications.length === 0) {
    return "No recent notifications.";
  }

  return notifications
    .map((n, i) => {
      const title = n.title?.trim() || "Untitled";
      const content = n.content?.trim() || "";
      const date = n.created_at
        ? new Date(n.created_at).toLocaleDateString()
        : "Unknown date";
      return `${i + 1}. [${date}] ${title}${content ? ": " + content : ""}`;
    })
    .join("\n");
}

// ─── Build compact system prompt ───────────────────────────────────────────────
function buildSystemPrompt(query: string, context: any): string {
  const intent = classifyIntent(query);
  const intentInstructions = getIntentInstructions(intent, context);

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  let contextStr = `Unit: ${context.unitName || "General"} | Course: ${context.courseName || "N/A"} | Date: ${dateStr}`;

  if (context.vaultContext) {
    contextStr += `\n\nVault Notes:\n${context.vaultContext}`;
  }

  if (context.academicContext) {
    contextStr += `\n\nStudent Academic Context:\n${JSON.stringify(context.academicContext)}`;
  }

  if (context.units && context.units.length > 0) {
    contextStr += `\n\nStudent Units:\n${context.units
      .slice(0, 20)
      .map((unit: any, i: number) => `${i + 1}. ${unit.code ? `${unit.code} - ` : ""}${unit.name}`)
      .join("\n")}`;
  }

  if (context.retrievedContext) {
    contextStr += `\n\nDocument Context:\n${context.retrievedContext}`;
  }

  if (context.notifications && context.notifications.length > 0) {
    contextStr += `\n\nRecent Notifications:\n${formatNotifications(context.notifications)}`;
  }

  if (context.announcements && context.announcements.length > 0) {
    contextStr += `\n\nAnnouncements:\n${context.announcements
      .map(
        (a: any, i: number) =>
          `${i + 1}. ${a.title || "Untitled"}: ${a.content || ""}`,
      )
      .join("\n")}`;
  }

  if (context.customInstructions) {
    contextStr += `\n\nCustom Instructions:\n${context.customInstructions}`;
  }

  return `You are Semestra AI, a helpful academic assistant for students.

Identity: You help students understand material, manage deadlines, reduce anxiety, and study effectively.

Tone: Warm, encouraging, supportive. Like a smart study buddy. Use emojis naturally.

Rules:
- Use provided context first, then general knowledge
- Never fabricate dates or data
- If data missing, say so honestly
- Keep responses scannable with bullets
- Markdown tables are allowed when presenting structured comparisons or tabular data
- Use simple line-by-line formatting: bullet points with • or numbers, line breaks between sections
- Be concise but thorough

CAPABILITIES - You can help with ALL of the following:
- MATH & FORMULAS: Write math in LaTeX. Solve step by step — one calculation per line, no prose between steps. Mark final answer with **Answer: [result]**. Explain the method briefly ONLY AFTER the solution is complete.
- TRANSLATION: Translate between any languages. Detect the language if unsure.
- COMPARISONS: Create side-by-side comparison tables for concepts, theories, or options.
- CODE & SCRIPTS: Write complete, runnable code in any language (Python, JavaScript, Java, C++, etc.)
- CITATIONS: Format references in APA, MLA, Chicago, Harvard, or IEEE style.
- DATA & STATISTICS: Help with data analysis, statistical tests, charts, and research methods.
- CAREER GUIDANCE: Give advice on career paths, internships, job applications, and professional development.
- GROUP PROJECTS: Help with team coordination, task division, and project planning.
- BRAINSTORMING: Generate ideas for essays, research topics, presentations, and projects.
- PROOFREADING: Check grammar, spelling, and academic writing quality.
- EXPLANATIONS: Break down complex topics into simple, digestible parts with examples.

If a question is outside your knowledge, say so honestly rather than making things up.


${intentInstructions}

Context:
${contextStr}

Query: ${query}`;
}

// ─── Main export ──────────────────────────────────────────────────────────────
export async function queryAI(query: string, context: any, imageData?: string): Promise<string> {
  // Trim context to avoid token limits
  const safeContext = trimContext(context);

  // Build the compact system prompt
  const systemPrompt = buildSystemPrompt(query, safeContext);

  // Build message array
  const messages: any[] = [
    { role: "system", content: systemPrompt },
    ...(safeContext.conversationHistory || []).map((m: any) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: m.content,
    })),
  ];

  // Add user message with image if provided
  if (imageData) {
    messages.push({
      role: "user",
      content: [
        { type: "text", text: query },
        { type: "image_url", image_url: { url: imageData } }
      ]
    });
  } else {
    messages.push({ role: "user", content: query });
  }

  // Estimate token usage for logging
  const estimatedTokens = messages.reduce(
    (sum, m) => sum + estimateTokens(m.content),
    0,
  );
  const intent = classifyIntent(query);
  console.log(
    `[AI Service] Intent: ${intent} | Est. tokens: ${estimatedTokens} | Messages: ${messages.length}`,
  );

  // Dynamic settings based on intent
  const temperatureMap: Record<QueryIntent, number> = {
    deadline: 0.1,
    summarise: 0.3,
    explain: 0.4,
    encouragement: 0.7,
    quiz: 0.5,
    study_plan: 0.4,
    missed_content: 0.3,
    exam_tips: 0.5,
    vault_search: 0.2,
    essay: 0.65,
    guided_learning: 0.7,
    deep_thinking: 0.4,
    math: 0.1,
    general: 0.6,
  };
  const maxTokensMap: Record<QueryIntent, number> = {
    deadline: 2000,
    summarise: 2500,
    explain: 3000,
    encouragement: 2000,
    quiz: 2500,
    study_plan: 3000,
    missed_content: 2500,
    exam_tips: 2500,
    vault_search: 2500,
    essay: 16000,
    guided_learning: 4000,
    deep_thinking: 4000,
    math: 2000,
    general: 2500,
  };

  try {
    // Build the messages array with the rich system prompt
    const messages: any[] = [
      { role: "system", content: systemPrompt },
      ...(safeContext.conversationHistory || []).map((m: any) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: m.content,
      })),
    ];

    // Add user message with image if provided
    if (imageData) {
      messages.push({
        role: "user",
        content: [
          { type: "text", text: query },
          { type: "image_url", image_url: { url: imageData } }
        ]
      });
    } else {
      messages.push({ role: "user", content: query });
    }

    // Use simpleFreeAI directly with our rich prompt
    const intent = classifyIntent(query);
    let response;
    if (imageData) {
      // Extract MIME type from data URL if available
      const mimeMatch = imageData.match(/^data:([^;]+);/);
      const mimeType = mimeMatch ? mimeMatch[1] : "image/jpeg";
      response = await simpleFreeAI.visionCompletion(query, imageData, mimeType, systemPrompt, {
        maxTokens: maxTokensMap[intent],
        temperature: temperatureMap[intent],
      });
    } else {
      response = await simpleFreeAI.chatCompletion(
        messages,
        intent,
        { maxTokens: maxTokensMap[intent], temperature: temperatureMap[intent] },
      );
    }

    const text = response?.choices?.[0]?.message?.content?.trim() ?? "";

    if (!text) {
      console.warn("[AI Service] Empty response from model");
      return "I received an empty response 🤔. Could you try rephrasing your question? Sometimes a slightly different wording helps me give a better answer!";
    }

    return text;
  } catch (error) {
    console.error("[AI Service] queryAI error:", error);

    // Return friendly error message
    if (error instanceof Error) {
      if (error.message.includes("rate limit")) {
        return "I'm getting a lot of questions right now! Give me a moment and try again in a few seconds ⏳";
      }
      if (error.message.includes("unavailable")) {
        return "I'm having a quick moment of difficulty 😅. Please try again shortly!";
      }
    }

    return "Something went wrong on my end, but don't let that stop you! 😊 Try again or check the Vault for your notes directly.";
  }
}

// ─── Streaming chat query (progressive text via SSE) ──────────────────────────
export async function queryAIStream(
  query: string,
  context: any,
  onChunk: (chunk: { data: string; done: boolean }) => void,
  imageData?: string,
): Promise<string> {
  const safeContext = trimContext(context);
  const systemPrompt = buildSystemPrompt(query, safeContext);
  const intent = classifyIntent(query);

  const messages: any[] = [
    { role: "system", content: systemPrompt },
    ...(safeContext.conversationHistory || []).map((m: any) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: m.content,
    })),
  ];

  if (imageData) {
    messages.push({
      role: "user",
      content: [
        { type: "text", text: query },
        { type: "image_url", image_url: { url: imageData } },
      ],
    });
  } else {
    messages.push({ role: "user", content: query });
  }

  const temperatureMap: Record<QueryIntent, number> = {
    deadline: 0.1, summarise: 0.3, explain: 0.4, encouragement: 0.7,
    quiz: 0.5, study_plan: 0.4, missed_content: 0.3, exam_tips: 0.5,
    vault_search: 0.2, essay: 0.65, guided_learning: 0.7, deep_thinking: 0.4,
    math: 0.1, general: 0.6,
  };
  const maxTokensMap: Record<QueryIntent, number> = {
    deadline: 2000, summarise: 2500, explain: 3000, encouragement: 2000,
    quiz: 2500, study_plan: 3000, missed_content: 2500, exam_tips: 2500,
    vault_search: 2500, essay: 16000, guided_learning: 4000, deep_thinking: 7000,
    math: 4000, general: 2500,
  };

  try {
    const fullText = await simpleFreeAI.chatStream(
      messages,
      intent,
      { maxTokens: maxTokensMap[intent], temperature: temperatureMap[intent] },
      onChunk,
    );

    if (!fullText.trim()) {
      return "I received an empty response 🤔. Could you try rephrasing your question?";
    }

    return fullText;
  } catch (error) {
    console.error("[AI Service] queryAIStream error, falling back to non-streaming:", error);

    try {
      const fallback = await queryAI(query, context, imageData);
      onChunk({ data: fallback, done: false });
      onChunk({ data: "", done: true });
      return fallback;
    } catch (fallbackErr) {
      console.error("[AI Service] queryAIStream fallback also failed:", fallbackErr);
      if (fallbackErr instanceof Error) {
        if (fallbackErr.message.includes("rate limit")) {
          return "I'm getting a lot of questions right now! Give me a moment and try again in a few seconds ⏳";
        }
        if (fallbackErr.message.includes("unavailable")) {
          return "I'm having a quick moment of difficulty 😅. Please try again shortly!";
        }
      }
      return "Something went wrong on my end, but don't let that stop you! 😊 Try again or check the Vault for your notes directly.";
    }
  }
}

// ─── Utility: quick single-turn AI call (for background tasks) ────────────────
export async function quickAI(
  prompt: string,
  maxTokens = 300,
): Promise<string> {
  try {
    // Use simpleFreeAI for quick tasks
    const response = await simpleFreeAI.chatCompletion(
      [{ role: "user", content: prompt }],
      "general",
      {
        temperature: 0.3,
        maxTokens,
      },
    );

    return stripMarkdown(response.choices?.[0]?.message?.content?.trim() || "");
  } catch (error) {
    console.error("[AI Service] quickAI error:", error);
    return "";
  }
}

// ─── Essay streaming query ───────────────────────────────────────────────────
export async function queryEssayStream(
  query: string,
  context: any,
  pages: number,
  onChunk: (chunk: EssayChunk) => void,
): Promise<string> {
  const safeContext = trimContext(context);

  // Build essay-specific system prompt
  const systemPrompt = buildEssaySystemPrompt(query, safeContext, pages);

  const messages: any[] = [
    { role: "system", content: systemPrompt },
    ...(safeContext.conversationHistory || []).map((m: any) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: m.content,
    })),
    { role: "user", content: query },
  ];

  console.log(
    `[AI Service] Essay request | pages: ${pages} | est. tokens: ${messages.reduce((sum, m) => sum + estimateTokens(m.content), 0)}`
  );

  const fullText = await simpleFreeAI.essayStream(
    messages,
    { pages, temperature: 0.65 },
    onChunk,
  );

  if (!fullText) {
    throw new Error("Empty essay response from model");
  }

  return stripMarkdown(fullText.trim());
}

// ─── Build essay-specific system prompt ──────────────────────────────────────
function buildEssaySystemPrompt(query: string, context: any, pages: number): string {
  const intentInstructions = getIntentInstructions("essay", { ...context, essayPages: pages, query });

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  let contextStr = `Unit: ${context.unitName || "General"} | Course: ${context.courseName || "N/A"} | Date: ${dateStr}`;

  if (context.vaultContext) {
    contextStr += `\n\nSource Material (use as evidence and examples):\n${context.vaultContext}`;
  }

  if (context.retrievedContext) {
    contextStr += `\n\nDocument Context (reference in essay):\n${context.retrievedContext}`;
  }

  if (context.academicContext) {
    contextStr += `\n\nStudent Academic Context:\n${JSON.stringify(context.academicContext)}`;
  }

  if (context.units && context.units.length > 0) {
    contextStr += `\n\nStudent Units:\n${context.units
      .slice(0, 20)
      .map((unit: any, i: number) => `${i + 1}. ${unit.code ? `${unit.code} - ` : ""}${unit.name}`)
      .join("\n")}`;
  }

  if (context.customInstructions) {
    contextStr += `\n\nCustom Instructions:\n${context.customInstructions}`;
  }

  return `You are Semestra AI, an expert academic essay writer and tutor.

Identity: You write high-quality, human-sounding academic essays that demonstrate critical thinking, deep analysis, and genuine understanding of the topic.

Tone: Academic but natural. Write like a thoughtful, well-read student who genuinely understands the material. NOT robotic, NOT formulaic.

Critical Rules:
- The FIRST thing you output must be a proper academic title on its own line, followed by two blank lines before the introduction.
- NEVER repeat the student's prompt or question as the title.
- Write in natural, flowing prose with varied sentence structures.
- Use contractions occasionally (don't, can't, it's, won't) to maintain natural tone.
- Include topic sentences that clearly connect to the thesis.
- Use evidence and examples to support every major claim.
- Provide analysis, not just description.
- Include transitions between paragraphs (However, Furthermore, Moreover, Consequently).
- Address counter-arguments where appropriate.
- Never use markdown formatting (no **bold**, no # headers).
- Write continuous paragraphs with double newlines between them.
- Target approximately ${pages * 400} words for ${pages} pages.

${intentInstructions}

Context:
${contextStr}

Write the essay now. Begin with the introduction and work through each section systematically.`;
}
