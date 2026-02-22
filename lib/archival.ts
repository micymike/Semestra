import { Course } from './storage';

export interface AcademicLevel {
  year: number;
  semester: number;
  status: 'current' | 'archived';
}

export interface ContentItem {
  id: string;
  title: string;
  content: any;
  type: 'bulletin' | 'assignment' | 'note' | 'resource' | 'discussion';
  courseYear: number;
  courseSemester: number;
  createdAt: Date;
  isArchived: boolean;
}

export class ArchivalSystem {
  // Get current academic level
  static getCurrentLevel(course: Course | null): AcademicLevel {
    if (!course) {
      return {
        year: 2024,
        semester: 1,
        level: 'current'
      };
    }

    const courseYear = parseInt(course.name.match(/\d{4}/)?.[0] || '2024');
    const courseSemester = course.name.toLowerCase().includes('semester 2') ? 2 : 1;
    
    return {
      year: courseYear,
      semester: courseSemester,
      level: this.calculateLevel(courseYear, courseSemester)
    };
  }

  // Calculate if content should be archived
  static calculateLevel(contentYear: number, contentSemester: number): 'current' | 'archived' {
    // Get current active level from context (this would be injected)
    const currentYear = 2024; // This would come from context
    const currentSemester = 1; // This would come from context
    
    // If content is from same year but higher semester, it's archived
    if (contentYear === currentYear && contentSemester > currentSemester) {
      return 'archived';
    }
    
    // If content is from a later year, it's archived
    if (contentYear > currentYear) {
      return 'archived';
    }
    
    return 'current';
  }

  // Filter content based on academic level
  static filterContentByLevel<T extends ContentItem>(
    items: T[],
    currentLevel: AcademicLevel
  ): { current: T[], archived: T[] } {
    const current: T[] = [];
    const archived: T[] = [];
    
    items.forEach(item => {
      const itemStatus = this.calculateLevel(item.courseYear, item.courseSemester);
      
      if (itemStatus.status === 'current' && !item.isArchived) {
        current.push(item);
      } else {
        archived.push(item);
      }
    });
    
    return { current, archived };
  }

  // Archive content when user moves to new level
  static archiveContent<T extends ContentItem>(
    items: T[],
    currentLevel: AcademicLevel
  ): T[] {
    return items.map(item => ({
      ...item,
      isArchived: this.calculateLevel(item.courseYear, item.courseSemester).status !== 'current'
    }));
  }

  // Restore content from archive
  static restoreContent<T extends ContentItem>(
    items: T[],
    itemIds: string[]
  ): T[] {
    return items.map(item => 
      itemIds.includes(item.id) 
        ? { ...item, isArchived: false }
        : item
    );
  }
}

// Helper function to determine if content should be shown
export function shouldShowContent(
  contentStatus: AcademicLevel,
  targetStatus: 'current' | 'archived' = 'current'
): boolean {
  return contentStatus.status === targetStatus;
}
