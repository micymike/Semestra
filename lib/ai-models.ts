import { storage } from '@/lib/storage';

export interface TutorAIModel {
  id: string;
  label: string;
  blurb: string;
  multimodal: boolean;
}

export const TUTOR_MODEL_KEY = '@semestra_tutor_model';

/**
 * Models offered in the AI tutor picker. Must stay in sync with
 * AZURE_CHAT_DEPLOYMENTS in backend/src/ai/ai-gateway.service.ts — the
 * gateway re-validates every id, so drift fails safe to default routing.
 * Multimodal flags: Claude Haiku verified live (Nov 2026); the rest per
 * deployment docs — re-verify with scripts/probe-azure-vision.js (needs
 * Azure credentials).
 */
/**
 * Pseudo-model for image generation. It is NOT a chat deployment (the
 * gateway would fail-safe it to default routing) — the tutor intercepts this
 * id and switches to image mode instead. See ai-tutor model picker.
 */
export const IMAGE_CREATOR_ID = 'image-creator';

export const TUTOR_AI_MODELS: TutorAIModel[] = [
  { id: IMAGE_CREATOR_ID, label: 'Image Creator', blurb: 'Generate diagrams, posters & art', multimodal: false },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku', blurb: 'Default tutor · warm and sharp', multimodal: true },
  { id: 'gpt-6-luna', label: 'Luna', blurb: 'Deep reasoning', multimodal: true },
  { id: 'gpt-5-mini', label: 'GPT-5 mini', blurb: 'Capable all-rounder', multimodal: true },
  { id: 'gpt-5-nano', label: 'GPT-5 nano', blurb: 'Fastest, lightest', multimodal: true },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', blurb: 'Fast all-rounder', multimodal: true },
  { id: 'gpt-4.1-mini-2', label: 'Semestra 2.0', blurb: 'Fine-tuned Semestra model', multimodal: true },
  { id: 'Phi-4-multimodal-instruct', label: 'Phi-4 Multimodal', blurb: 'Compact Microsoft model', multimodal: true },
  { id: 'DeepSeek-V4-Flash', label: 'DeepSeek V4 Flash', blurb: 'Fast open-weights chat', multimodal: false },
  { id: 'DeepSeek-V3.2', label: 'DeepSeek V3.2', blurb: 'Open-weights chat', multimodal: false },
];

export function getTutorModel(id: string | null | undefined): TutorAIModel | undefined {
  if (!id) return undefined;
  return TUTOR_AI_MODELS.find((m) => m.id === id);
}

export function getTutorModelLabel(id: string | null | undefined): string {
  return getTutorModel(id)?.label ?? 'Auto';
}

export async function loadSelectedTutorModel(): Promise<string | null> {
  try {
    const v = await storage.getRawData<string>(TUTOR_MODEL_KEY);
    return typeof v === 'string' && v ? v : null;
  } catch {
    return null;
  }
}

export async function saveSelectedTutorModel(id: string | null): Promise<void> {
  try {
    await storage.saveRawData(TUTOR_MODEL_KEY, id);
  } catch {
    // persistence is best-effort; the selection still applies this session
  }
}
