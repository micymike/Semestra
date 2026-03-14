import { supabase } from './supabase-client';

interface ExtractedDeadline {
  deadlineId: string;
  title: string;
  description: string;
  dueDate: Date;
  dueTime?: string;
  unitId: string;
  announcementId?: string;
  priority: number;
  category: 'assignment' | 'exam' | 'project' | 'meeting' | 'other';
  extractedAt: Date;
  confidence: number; // 0-1 confidence score
}

interface DeadlinePattern {
  pattern: RegExp;
  priority: number;
  category: ExtractedDeadline['category'];
  keywords: string[];
}

export class DeadlineExtractionService {
  private patterns: DeadlinePattern[];

  constructor() {
    this.patterns = [
      // High priority patterns
      {
        pattern: /(?:midterm|final|exam|test|assessment)\s+(?:on|by|due|deadline)?\s*(?:the\s*)?(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s*)?(?:month\s*)?([a-z]+)(?:\s*,?\s*(\d{4}))?/gi,
        priority: 1,
        category: 'exam',
        keywords: ['midterm', 'final', 'exam', 'test', 'assessment']
      },
      {
        pattern: /(?:assignment|project|paper|essay|report)\s+(?:due|deadline|submission)\s*(?:on|by)?\s*(?:the\s*)?(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s*)?(?:month\s*)?([a-z]+)(?:\s*,?\s*(\d{4}))?/gi,
        priority: 1,
        category: 'assignment',
        keywords: ['assignment', 'project', 'paper', 'essay', 'report']
      },
      // Medium priority patterns
      {
        pattern: /(?:quiz|presentation|lab)\s+(?:due|deadline|scheduled)\s*(?:on|by)?\s*(?:the\s*)?(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s*)?(?:month\s*)?([a-z]+)(?:\s*,?\s*(\d{4}))?\s*(?:at\s*)?(\d{1,2}:\d{2})/gi,
        priority: 2,
        category: 'project',
        keywords: ['quiz', 'presentation', 'lab']
      },
      // Meeting patterns
      {
        pattern: /(?:meeting|session|tutorial|review)\s+(?:scheduled|on|at)\s*(?:the\s*)?(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s*)?(?:month\s*)?([a-z]+)(?:\s*,?\s*(\d{4}))?\s*(?:at\s*)?(\d{1,2}:\d{2})/gi,
        priority: 3,
        category: 'meeting',
        keywords: ['meeting', 'session', 'tutorial', 'review']
      }
    ];
  }

  /**
   * Extract deadlines from announcement text
   */
  async extractDeadlinesFromText(text: string, unitId: string, announcementId?: string): Promise<ExtractedDeadline[]> {
    const deadlines: ExtractedDeadline[] = [];
    const currentDate = new Date();

    for (const patternConfig of this.patterns) {
      const matches = text.matchAll(patternConfig.pattern);
      
      for (const match of matches) {
        try {
          const day = parseInt(match[1]);
          const month = this.parseMonth(match[2]);
          const year = match[3] ? parseInt(match[3]) : currentDate.getFullYear();
          const time = match[4] || undefined;

          if (day && month && year) {
            const dueDate = new Date(year, month - 1, day);
            
            // Only include future dates
            if (dueDate > currentDate) {
              const confidence = this.calculateConfidence(text, patternConfig, match[0]);
              
              const deadlineItem: ExtractedDeadline = {
                deadlineId: `deadline_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                title: this.generateTitle(text, patternConfig.category),
                description: this.extractDescription(text, match[0]),
                dueDate,
                dueTime: time,
                unitId,
                announcementId,
                priority: this.mapPriority(patternConfig.priority),
                category: patternConfig.category,
                extractedAt: new Date(),
                confidence,
              }

              deadlines.push(deadlineItem);
            }
          }
        } catch (error) {
          console.warn('Failed to parse date match:', error);
        }
      }
    }

    // Remove duplicates and sort by confidence
    const uniqueDeadlines = this.removeDuplicates(deadlines);
    return uniqueDeadlines.sort((a, b) => b.confidence - a.confidence);
  }

  /**
   * Process announcement and sync extracted deadlines
   */
  async processAnnouncement(announcementId: string, unitId: string): Promise<void> {
    try {
      // Get announcement details
      const { data: announcement, error } = await supabase
        .from('announcements')
        .select('content, title')
        .eq('id', announcementId)
        .single();

      if (error || !announcement) {
        console.error('Failed to fetch announcement:', error);
        return;
      }

      // Extract deadlines from announcement content
      const deadlines = await this.extractDeadlinesFromText(
        `${announcement.title} ${announcement.content}`,
        unitId,
        announcementId
      );

      // Sync to Class_Calendar table
      for (const deadline of deadlines) {
        await this.syncToClassCalendar(deadline);
      }

      console.log(`Processed ${deadlines.length} deadlines from announcement ${announcementId}`);
    } catch (error) {
      console.error('Error processing announcement:', error);
    }
  }

  /**
   * Sync extracted deadline to Class_Calendar table
   */
  private async syncToClassCalendar(deadline: ExtractedDeadline): Promise<void> {
    try {
      const { error } = await supabase
        .from('class_calendar')
        .upsert({
          deadlineId: deadline.deadlineId,
          title: deadline.title,
          description: deadline.description,
          dueDate: deadline.dueDate.toISOString(),
          dueTime: deadline.dueTime,
          unitId: deadline.unitId,
          announcementId: deadline.announcementId,
          priority: deadline.priority,
          category: deadline.category,
          extractedAt: deadline.extractedAt.toISOString(),
          confidenceScore: deadline.confidence,
          isAiExtracted: true,
          status: 'active'
        }, {
          onConflict: 'merge'
        });

      if (error) {
        console.error('Failed to sync deadline to calendar:', error);
      }
    } catch (error) {
      console.error('Error syncing to Class_Calendar:', error);
    }
  }

  /**
   * Parse month name to number
   */
  private parseMonth(monthName: string): number {
    const months: Record<string, number> = {
      january: 1, february: 2, march: 3, april: 4,
      may: 5, june: 6, july: 7, august: 8,
      september: 9, october: 10, november: 11, december: 12,
      jan: 1, feb: 2, mar: 3, apr: 4,
      jun: 6, jul: 7, aug: 8, sep: 9, oct: 10,
      nov: 11, dec: 12
    };

    return months[monthName.toLowerCase()] || 0;
  }

  /**
   * Calculate confidence score for extracted deadline
   */
  private calculateConfidence(text: string, pattern: DeadlinePattern, match: string): number {
    let confidence = 0.5; // Base confidence

    // Boost confidence for exact keyword matches
    const keywordMatches = pattern.keywords.filter(keyword => 
      text.toLowerCase().includes(keyword.toLowerCase())
    ).length;
    
    confidence += (keywordMatches / pattern.keywords.length) * 0.3;

    // Boost confidence for context words
    const contextWords = ['due', 'deadline', 'submit', 'by', 'on', 'before'];
    const contextMatches = contextWords.filter(word => 
      text.toLowerCase().includes(word)
    ).length;
    
    confidence += (contextMatches / contextWords.length) * 0.2;

    return Math.min(confidence, 1.0);
  }

  /**
   * Generate title for deadline
   */
  private generateTitle(text: string, category: ExtractedDeadline['category']): string {
    const sentences = text.split(/[.!?]+/);
    const firstSentence = sentences[0]?.trim();
    
    if (firstSentence && firstSentence.length <= 100) {
      return firstSentence;
    }

    // Fallback titles based on category
    const fallbackTitles = {
      assignment: 'Assignment Deadline',
      exam: 'Exam/Assessment',
      project: 'Project/Presentation Due',
      meeting: 'Scheduled Meeting/Session',
      other: 'Important Deadline'
    };

    return fallbackTitles[category] || fallbackTitles.other;
  }

  /**
   * Extract relevant description around the deadline
   */
  private extractDescription(text: string, match: string): string {
    const matchIndex = text.indexOf(match);
    if (matchIndex === -1) return text.substring(0, 200);

    const start = Math.max(0, matchIndex - 100);
    const end = Math.min(text.length, matchIndex + match.length + 100);
    
    return text.substring(start, end).trim();
  }

  /**
   * Map pattern priority to deadline priority
   */
  private mapPriority(patternPriority: number): ExtractedDeadline['priority'] {
    if (patternPriority === 1) return 1;
    if (patternPriority === 2) return 2;
    return 3;
  }

  /**
   * Remove duplicate deadlines
   */
  private removeDuplicates(deadlines: ExtractedDeadline[]): ExtractedDeadline[] {
    const seen = new Set<string>();
    
    return deadlines.filter((deadline: ExtractedDeadline) => {
      const key = `${deadline.dueDate.toDateString()}_${deadline.title}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  /**
   * Batch process multiple announcements
   */
  async processBatchAnnouncements(announcementIds: string[]): Promise<void> {
    const results = await Promise.allSettled(
      announcementIds.map(id => this.processAnnouncement(id, ''))
    );

    const successful = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected').length;

    console.log(`Batch processing complete: ${successful} successful, ${failed} failed`);
  }

  /**
   * Get upcoming deadlines for a unit
   */
  async getUpcomingDeadlines(unitId: string, days: number = 30): Promise<ExtractedDeadline[]> {
    try {
      const startDate = new Date();
      const endDate = new Date();
      endDate.setDate(endDate.getDate() + days);

      const { data, error } = await supabase
        .from('class_calendar')
        .select('*')
        .eq('unit_id', unitId)
        .gte('due_date', startDate.toISOString())
        .lte('due_date', endDate.toISOString())
        .eq('status', 'active')
        .order('due_date', { ascending: true });

      if (error) {
        console.error('Failed to fetch upcoming deadlines:', error);
        return [];
      }

      return data?.map((item: any) => ({
        deadlineId: item.deadline_id,
        id: item.id,
        title: item.title,
        description: item.description,
        dueDate: new Date(item.due_date),
        dueTime: item.due_time,
        unitId: item.unit_id,
        announcementId: item.announcement_id,
        priority: item.priority,
        category: item.category,
        extractedAt: new Date(item.extracted_at),
        confidence: item.confidence_score
      })) || [];
    } catch (error) {
      console.error('Error fetching upcoming deadlines:', error);
      return [];
    }
  }
}

export const deadlineExtractionService = new DeadlineExtractionService();
