jest.mock('../lib/supabase-client', () => ({
  supabase: { from: jest.fn() },
}));

import { supabase } from '../lib/supabase-client';
import { deadlineExtractionService } from '../lib/deadline-extraction';

const mockedFrom = supabase.from as unknown as jest.Mock;
const mockUpsert = jest.fn();
const announcements: Record<string, { title: string; content: string }> = {
  'test-announcement-2': {
    title: 'Final exam',
    content: 'Exam on 10th December, 2024',
  },
  ann1: {
    title: 'Important Announcement',
    content: 'Midterm on 15th November, 2024. Please review chapters 1-5.',
  },
  ann2: {
    title: 'Assignment Reminder',
    content: 'Research paper due by 30th October, 2024. Submit via portal.',
  },
};

describe('DeadlineExtractionService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2024-01-01T00:00:00Z'));
    jest.clearAllMocks();
    mockedFrom.mockImplementation((table: string) => {
      if (table === 'announcements') {
        return {
          select: jest.fn(() => ({
            eq: jest.fn((_key: string, id: string) => ({
              single: jest.fn(async () => ({ data: announcements[id] ?? null, error: null })),
            })),
          })),
        };
      }
      return { upsert: mockUpsert.mockResolvedValue({ data: {}, error: null }) };
    });
  });

  afterEach(() => jest.useRealTimers());

  test('extracts an exam deadline and preserves its associated metadata', async () => {
    const unitId = 'test-unit-1';
    const announcementId = 'test-announcement-1';
    const [deadline] = await deadlineExtractionService.extractDeadlinesFromText(
      'Midterm on 15th November, 2024',
      unitId,
      announcementId,
    );

    expect(deadline).toMatchObject({
      deadlineId: expect.any(String),
      title: 'Midterm on 15th November, 2024',
      description: expect.stringContaining('Midterm'),
      dueDate: new Date(2024, 10, 15),
      unitId,
      announcementId,
      priority: 1,
      category: 'exam',
      extractedAt: expect.any(Date),
      confidence: expect.any(Number),
    });
  });

  test('extracts assignment deadlines', async () => {
    const [deadline] = await deadlineExtractionService.extractDeadlinesFromText(
      'Assignment due by 20th October, 2024',
      'test-unit-2',
    );

    expect(deadline).toMatchObject({
      title: 'Assignment due by 20th October, 2024',
      dueDate: new Date(2024, 9, 20),
      priority: 1,
      category: 'assignment',
    });
  });

  test('extracts scheduled meetings with a 24-hour time', async () => {
    const [deadline] = await deadlineExtractionService.extractDeadlinesFromText(
      'Meeting scheduled 5 September, 2024 at 15:00',
      'test-unit-3',
    );

    expect(deadline).toMatchObject({
      dueDate: new Date(2024, 8, 5),
      dueTime: '15:00',
      priority: 3,
      category: 'meeting',
    });
  });

  test('ignores dates that have already passed', async () => {
    await expect(
      deadlineExtractionService.extractDeadlinesFromText('Exam on 10th December, 2023', 'test-unit-4'),
    ).resolves.toHaveLength(0);
  });

  test('removes duplicate deadlines from repeated text', async () => {
    const deadlines = await deadlineExtractionService.extractDeadlinesFromText(
      'Assignment due 20th October, 2024. Assignment due 20th October, 2024.',
      'test-unit-5',
    );
    expect(deadlines).toHaveLength(1);
  });

  test('scores more explicit deadline context above a bare match', async () => {
    const [high] = await deadlineExtractionService.extractDeadlinesFromText(
      'Assignment due by 10th December, 2024; please submit before the deadline.',
      'test-unit-6',
    );
    const [low] = await deadlineExtractionService.extractDeadlinesFromText(
      'Assignment due 10th December, 2024.',
      'test-unit-7',
    );
    expect(high.confidence).toBeGreaterThan(low.confidence);
  });

  test('syncs a processed announcement to the class calendar', async () => {
    await deadlineExtractionService.processAnnouncement('test-announcement-2', 'test-unit-8');
    expect(mockedFrom).toHaveBeenCalledWith('class_calendar');
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.any(String),
        description: expect.any(String),
        dueDate: expect.any(String),
        unitId: 'test-unit-8',
        announcementId: 'test-announcement-2',
        priority: expect.any(Number),
        category: 'exam',
        isAiExtracted: true,
        status: 'active',
      }),
      expect.any(Object),
    );
  });

  test('processes a batch without reaching Supabase', async () => {
    const results = await Promise.allSettled([
      deadlineExtractionService.extractDeadlinesFromText(
        announcements.ann1.content,
        'unit-123',
        'ann1',
      ),
      deadlineExtractionService.extractDeadlinesFromText(
        announcements.ann2.content,
        'unit-123',
        'ann2',
      ),
    ]);
    expect(results.every((result) => result.status === 'fulfilled')).toBe(true);
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);
  });
});
