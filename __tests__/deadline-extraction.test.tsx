import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { deadlineExtractionService } from '../lib/deadline-extraction';

describe('DeadlineExtractionService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('should extract exam deadline correctly', async () => {
    const text = "Midterm exam on November 15th at 2 PM";
    const unitId = 'test-unit-1';
    const announcementId = 'test-announcement-1';

    const deadlines = await deadlineExtractionService.extractDeadlinesFromText(text, unitId, announcementId);

    expect(deadlines).toHaveLength(1);
    expect(deadlines[0]).toMatchObject({
      deadlineId: expect.any(String),
      title: 'Midterm exam',
      description: expect.stringContaining('Midterm exam'),
      dueDate: expect.any(Date),
      dueTime: '2 PM',
      unitId,
      announcementId,
      priority: 'high',
      category: 'exam',
      extractedAt: expect.any(Date),
      confidence: expect.any(Number)
    });
  });

  test('should extract assignment deadline correctly', async () => {
    const text = "Assignment due by October 20th";
    const unitId = 'test-unit-2';

    const deadlines = await deadlineExtractionService.extractDeadlinesFromText(text, unitId);

    expect(deadlines).toHaveLength(1);
    expect(deadlines[0]).toMatchObject({
      deadlineId: expect.any(String),
      title: 'Assignment Deadline',
      description: expect.stringContaining('Assignment'),
      dueDate: expect.any(Date),
      unitId,
      priority: 'high',
      category: 'assignment',
      extractedAt: expect.any(Date),
      confidence: expect.any(Number)
    });
  });

  test('should extract meeting correctly', async () => {
    const text = "Study group meeting scheduled for September 5th at 3 PM";
    const unitId = 'test-unit-3';

    const deadlines = await deadlineExtractionService.extractDeadlinesFromText(text, unitId);

    expect(deadlines).toHaveLength(1);
    expect(deadlines[0]).toMatchObject({
      deadlineId: expect.any(String),
      title: 'Scheduled Meeting/Session',
      description: expect.stringContaining('Study group meeting'),
      dueDate: expect.any(Date),
      dueTime: '3 PM',
      unitId,
      priority: 'low',
      category: 'meeting',
      extractedAt: expect.any(Date),
      confidence: expect.any(Number)
    });
  });

  test('should ignore past dates', async () => {
    const text = "Exam was yesterday";
    const unitId = 'test-unit-4';

    const deadlines = await deadlineExtractionService.extractDeadlinesFromText(text, unitId);

    expect(deadlines).toHaveLength(0);
  });

  test('should remove duplicates', async () => {
    const text = "Assignment due October 20th. Assignment due October 20th.";
    const unitId = 'test-unit-5';

    const deadlines = await deadlineExtractionService.extractDeadlinesFromText(text, unitId);

    expect(deadlines).toHaveLength(1);
  });

  test('should calculate confidence correctly', async () => {
    const highConfidenceText = "Assignment due tomorrow";
    const lowConfidenceText = "Maybe submit work";

    const highDeadlines = await deadlineExtractionService.extractDeadlinesFromText(highConfidenceText, 'test-unit-6');
    const lowDeadlines = await deadlineExtractionService.extractDeadlinesFromText(lowConfidenceText, 'test-unit-7');

    expect(highDeadlines[0].confidence).toBeGreaterThan(lowDeadlines[0].confidence);
  });

  test('should sync to class calendar', async () => {
    const mockSupabase = {
      from: jest.fn().mockReturnValue({
        upsert: jest.fn().mockResolvedValue({ data: {}, error: null })
      })
    };

    // Mock the supabase client
    jest.doMock('../lib/supabase-client', () => mockSupabase);

    const text = "Final exam on December 10th";
    const unitId = 'test-unit-8';
    const announcementId = 'test-announcement-2';

    await deadlineExtractionService.processAnnouncement(announcementId, unitId);

    expect(mockSupabase.from).toHaveBeenCalledWith('class_calendar');
    expect(mockSupabase.from().mock.results[0].upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.any(String),
        description: expect.any(String),
        dueDate: expect.any(String),
        unitId,
        announcementId,
        priority: expect.any(String),
        category: 'exam',
        isAiExtracted: true,
        status: 'active'
      })
    );
  });
});

// Integration test example
describe('DeadlineExtractionService Integration', () => {
  test('should handle real announcement processing workflow', async () => {
    // This would be an integration test that connects to actual Supabase
    // For now, we'll test the workflow logic
    
    const sampleAnnouncements = [
      {
        id: 'ann1',
        title: 'Important Announcement',
        content: 'Midterm examination will be held on November 15th at 2 PM. Please review chapters 1-5.',
        unit_id: 'unit-123'
      },
      {
        id: 'ann2', 
        title: 'Assignment Reminder',
        content: 'Research paper is due by October 30th. Submit via portal.',
        unit_id: 'unit-123'
      }
    ];

    // Test batch processing
    const results = await Promise.allSettled(
      sampleAnnouncements.map(ann => 
        deadlineExtractionService.processAnnouncement(ann.id, ann.unit_id)
      )
    );

    const successful = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected').length;

    expect(successful).toBeGreaterThan(0);
    expect(failed).toBe(0);
  });
});
