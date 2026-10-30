import { storage } from './storage';
import { supabase } from './supabase-client';

// ─── Import prompt for users to paste into ChatGPT/Gemini/Claude ─────────────

export const IMPORT_PROMPT = `I'd like you to create a structured personality profile based on our conversation history and/or memory. This will be used by another AI assistant to understand my communication preferences, learning style, and personality.

Please respond with EXACTLY this format (no extra text before or after):

---START PROFILE---
MY NAME: [Your full name or preferred name]

PERSONALITY: [Describe your preferred AI personality - e.g., casual, formal, encouraging, direct,幽默, etc.]

COMMUNICATION STYLE: [How you prefer to communicate - e.g., brief answers, detailed explanations, bullet points, visual examples, etc.]

VIBE & HUMOR: [What makes an AI feel enjoyable to talk to - e.g., cheerful, calm, playful, gently sassy, occasional jokes, emoji preference. If unclear from our chats, say "not specified" rather than guessing.]

LEARNING PREFERENCES: [How you learn best - e.g., step-by-step, big picture first, examples, analogies, etc.]

INTERESTS & TOPICS: [Main subjects/topics you frequently discuss or study]

STRENGTHS: [What you're good at or confident in]

WEAKNESS AREAS: [Topics or skills you struggle with]

GOALS: [What you're working toward or trying to achieve]

PREFERRED TONE: [How the AI should talk to you - e.g., supportive, challenging, neutral, etc.]

ADDITIONAL NOTES: [Any other preferences, quirks, or important context about yourself]
---END PROFILE---`;

// ─── Parse imported profile text ─────────────────────────────────────────────

export interface ParsedProfile {
  persona: string;
  memory: string;
  raw: string;
}

export function parseImportedProfile(text: string): ParsedProfile | null {
  // Try to extract structured profile
  const startMarker = '---START PROFILE---';
  const endMarker = '---END PROFILE---';

  const startIdx = text.indexOf(startMarker);
  const endIdx = text.indexOf(endMarker);

  if (startIdx !== -1 && endIdx !== -1) {
    const profileBlock = text.substring(startIdx + startMarker.length, endIdx).trim();
    const lines = profileBlock.split('\n').filter(l => l.trim());

    const sections: Record<string, string> = {};
    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0) {
        const key = line.substring(0, colonIdx).trim().toUpperCase();
        const value = line.substring(colonIdx + 1).trim();
        sections[key] = value;
      }
    }

    // Build persona from name + personality + communication style + preferred tone
    const personaParts = [
      sections['MY NAME'] && `The user's name is ${sections['MY NAME']}. Always address them by this name.`,
      sections['PERSONALITY'] && `Personality: ${sections['PERSONALITY']}`,
      sections['COMMUNICATION STYLE'] && `Communication: ${sections['COMMUNICATION STYLE']}`,
      sections['VIBE & HUMOR'] && `Vibe and humor preference: ${sections['VIBE & HUMOR']}`,
      sections['PREFERRED TONE'] && `Tone: ${sections['PREFERRED TONE']}`,
    ].filter(Boolean);

    // Build memory from learning preferences, interests, strengths, weaknesses, goals
    const memoryParts = [
      sections['MY NAME'] && `Name: ${sections['MY NAME']}`,
      sections['LEARNING PREFERENCES'] && `Learning style: ${sections['LEARNING PREFERENCES']}`,
      sections['INTERESTS & TOPICS'] && `Interests: ${sections['INTERESTS & TOPICS']}`,
      sections['STRENGTHS'] && `Strengths: ${sections['STRENGTHS']}`,
      sections['WEAKNESS AREAS'] && `Weaknesses: ${sections['WEAKNESS AREAS']}`,
      sections['GOALS'] && `Goals: ${sections['GOALS']}`,
      sections['ADDITIONAL NOTES'] && `Notes: ${sections['ADDITIONAL NOTES']}`,
    ].filter(Boolean);

    return {
      persona: personaParts.join('\n'),
      memory: memoryParts.join('\n'),
      raw: text,
    };
  }

  // Fallback: if user pasted unstructured text, use it as-is for memory
  if (text.trim().length > 20) {
    return {
      persona: '',
      memory: text.trim(),
      raw: text,
    };
  }

  return null;
}

// ─── Storage helpers ─────────────────────────────────────────────────────────

const KEYS = {
  persona: '@semestra_ai_persona',
  memory: '@semestra_ai_memory_import',
  customInstructions: '@semestra_ai_custom_instructions',
};

let cachedSupabase: { persona: string; memory: string; customInstructions: string } | null = null;
let cacheTimestamp = 0;
const CACHE_TTL = 30_000; // 30s

// Fetch from Supabase, merge with local (Supabase wins if newer)
async function syncFromSupabase(): Promise<{ persona: string; memory: string; customInstructions: string } | null> {
  // Use cache to avoid double-calling on loadPersona + loadMemory
  if (cachedSupabase && Date.now() - cacheTimestamp < CACHE_TTL) {
    return cachedSupabase;
  }

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from('ai_user_memory')
      .select('persona, memory, custom_instructions, updated_at')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      console.warn('[AIMemory] Supabase fetch failed (table may not exist):', error.message);
      return null;
    }
    if (!data) return null;

    const result = {
      persona: data.persona || '',
      memory: data.memory || '',
      customInstructions: (data as { custom_instructions?: string }).custom_instructions || '',
    };
    cachedSupabase = result;
    cacheTimestamp = Date.now();

    await Promise.all([
      storage.saveRawData(KEYS.persona, result.persona),
      storage.saveRawData(KEYS.memory, result.memory),
      storage.saveRawData(KEYS.customInstructions, result.customInstructions),
    ]);

    return result;
  } catch {
    return null;
  }
}

// Save to both local + Supabase
async function saveToSupabase(persona: string, memory: string, customInstructions = ''): Promise<void> {
  // Invalidate cache so next load fetches fresh data
  cachedSupabase = null;
  cacheTimestamp = 0;

  await Promise.all([
    storage.saveRawData(KEYS.persona, persona),
    storage.saveRawData(KEYS.memory, memory),
    storage.saveRawData(KEYS.customInstructions, customInstructions),
  ]);

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { error } = await supabase
      .from('ai_user_memory')
      .upsert({
        user_id: user.id,
        persona,
        memory,
        custom_instructions: customInstructions,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });

    if (error) console.warn('[AIMemory] Supabase save failed:', error.message);
  } catch (e) {
    console.warn('[AIMemory] Supabase sync failed:', e);
  }
}

export async function loadPersona(): Promise<string> {
  const remote = await syncFromSupabase();
  if (remote) return remote.persona;
  return (await storage.getRawData<string>(KEYS.persona)) || '';
}

export async function savePersona(persona: string): Promise<void> {
  const [memory, customInstructions] = await Promise.all([
    storage.getRawData<string>(KEYS.memory),
    storage.getRawData<string>(KEYS.customInstructions),
  ]);
  await saveToSupabase(persona, memory || '', customInstructions || '');
}

export async function saveMemory(memory: string): Promise<void> {
  const [persona, customInstructions] = await Promise.all([
    storage.getRawData<string>(KEYS.persona),
    storage.getRawData<string>(KEYS.customInstructions),
  ]);
  await saveToSupabase(persona || '', memory, customInstructions || '');
}

export async function loadMemory(): Promise<string> {
  const remote = await syncFromSupabase();
  if (remote) return remote.memory;
  return (await storage.getRawData<string>(KEYS.memory)) || '';
}

export async function loadCustomInstructions(): Promise<string> {
  const remote = await syncFromSupabase();
  if (remote) return remote.customInstructions;
  return (await storage.getRawData<string>(KEYS.customInstructions)) || '';
}

export async function saveCustomInstructions(customInstructions: string): Promise<void> {
  const [persona, memory] = await Promise.all([
    storage.getRawData<string>(KEYS.persona),
    storage.getRawData<string>(KEYS.memory),
  ]);
  await saveToSupabase(persona || '', memory || '', customInstructions);
}

export async function saveMemoryContext(persona: string, memory: string, customInstructions?: string): Promise<void> {
  // Backwards-compat: old callers pass (persona, memory). Preserve stored
  // custom instructions in that case instead of wiping them.
  let next = customInstructions;
  if (next === undefined) {
    const remote = await syncFromSupabase();
    next = remote?.customInstructions
      ?? (await storage.getRawData<string>(KEYS.customInstructions)) ?? '';
  }
  await saveToSupabase(persona, memory, next);
}

export async function clearAllMemory(): Promise<void> {
  await saveToSupabase('', '', '');
}

export async function getMemoryContext(): Promise<{ persona?: string; memory?: string; customInstructions?: string }> {
  const [persona, memory, customInstructions] = await Promise.all([loadPersona(), loadMemory(), loadCustomInstructions()]);
  return {
    persona: persona || undefined,
    memory: memory || undefined,
    customInstructions: customInstructions || undefined,
  };
}
