export interface Database {
  public: {
    Tables: {
      announcements: {
        id: string;
        title: string;
        content: string;
        unit_id: string;
        author_id: string;
        priority: 'high' | 'medium' | 'low';
        category: string;
        created_at: string;
        updated_at: string;
      };
      class_calendar: {
        id: string;
        title: string;
        description: string;
        due_date: string;
        due_time?: string;
        unit_id: string;
        announcement_id?: string;
        priority: 'high' | 'medium' | 'low';
        category: 'assignment' | 'exam' | 'project' | 'meeting' | 'other';
        extracted_at: string;
        confidence_score: number;
        is_ai_extracted: boolean;
        status: 'active' | 'completed' | 'cancelled';
        created_at: string;
        updated_at: string;
      };
      units: {
        id: string;
        name: string;
        code: string;
        description: string;
        lecturer_id: string;
        is_archived: boolean;
        start_date: string;
        end_date: string;
        created_at: string;
        updated_at: string;
      };
    };
  };
}
