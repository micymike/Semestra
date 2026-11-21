jest.mock('@/lib/storage', () => ({ storage: {} }));

import { storage } from '@/lib/storage';
import {
  TUTOR_AI_MODELS,
  getTutorModel,
  getTutorModelLabel,
  loadSelectedTutorModel,
  saveSelectedTutorModel,
} from '@/lib/ai-models';

const mockedStorage = storage as jest.Mocked<typeof storage>;

describe('tutor AI model list', () => {
  it('lists every chat deployment exactly once with required fields', () => {
    const ids = TUTOR_AI_MODELS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('gpt-6-luna');
    expect(ids).toContain('claude-haiku-5-5');
    expect(ids).not.toContain('text-embedding-3-small');
    for (const m of TUTOR_AI_MODELS) {
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.blurb.length).toBeGreaterThan(0);
      expect(typeof m.multimodal).toBe('boolean');
    }
  });

  it('marks the known multimodal deployments', () => {
    const multi = new Set(TUTOR_AI_MODELS.filter((m) => m.multimodal).map((m) => m.id));
    for (const id of [
      'claude-haiku-5-5',
      'gpt-5-mini',
      'gpt-5-nano',
      'gpt-4.1-mini',
      'gpt-4.1-mini-2',
      'Phi-4-multimodal-instruct',
    ]) {
      expect(multi.has(id)).toBe(true);
    }
    expect(multi.has('gpt-6-luna')).toBe(true);
    expect(multi.has('DeepSeek-V3.2')).toBe(false);
    expect(multi.has('DeepSeek-V4-Flash')).toBe(false);
  });

  it('labels Auto for null and unknown selections', () => {
    expect(getTutorModelLabel(null)).toBe('Auto');
    expect(getTutorModelLabel(undefined)).toBe('Auto');
    expect(getTutorModelLabel('nope')).toBe('Auto');
    expect(getTutorModel('gpt-5-mini')?.label).toBe('GPT-5 mini');
  });

  it('persists the selection across sessions', async () => {
    mockedStorage.saveRawData = jest.fn().mockResolvedValue(undefined);
    mockedStorage.getRawData = jest.fn().mockResolvedValue('gpt-5-mini');
    await saveSelectedTutorModel('gpt-5-mini');
    expect(mockedStorage.saveRawData).toHaveBeenCalledWith('@semestra_tutor_model', 'gpt-5-mini');
    await expect(loadSelectedTutorModel()).resolves.toBe('gpt-5-mini');
  });

  it('loads null when nothing was saved', async () => {
    mockedStorage.getRawData = jest.fn().mockResolvedValue(null);
    await expect(loadSelectedTutorModel()).resolves.toBeNull();
  });

  it('lists the default tutor model first', () => {
    const defaultModel = TUTOR_AI_MODELS.find((model) => /default/i.test(model.blurb));
    expect(defaultModel?.id).toBe('claude-haiku-5-5');
    expect(TUTOR_AI_MODELS[0].id).toBe('image-creator');
  });
});
