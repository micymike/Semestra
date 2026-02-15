// Semester Archival Management API
// DEPRECATED: Use Supabase Edge Functions instead
// See: supabase/functions/archival/index.ts

interface ScheduleFreezeRequest {
  semesterId: string;
  scheduledAt: string;
  reason?: string;
}

interface ExecuteFreezeRequest {
  semesterId: string;
  force?: boolean;
}

// Use Supabase Edge Functions instead
// Example usage:
// const { data } = await supabase.functions.invoke('archival', {
//   body: { action: 'schedule', semesterId, scheduledAt }
// })

export class ArchivalAPI {
  static async scheduleFreeze(request: ScheduleFreezeRequest, userId: string): Promise<any> {
    throw new Error('DEPRECATED: Use Supabase Edge Functions instead')
  }

  static async executeFreeze(request: ExecuteFreezeRequest, userId: string): Promise<any> {
    throw new Error('DEPRECATED: Use Supabase Edge Functions instead')
  }

  static async getSemesterStatus(semesterId: string, userId: string): Promise<any> {
    throw new Error('DEPRECATED: Use Supabase Edge Functions instead')
  }

  static async cancelFreeze(semesterId: string, userId: string): Promise<any> {
    throw new Error('DEPRECATED: Use Supabase Edge Functions instead')
  }

  static async getPendingFreezes(userId: string): Promise<any> {
    throw new Error('DEPRECATED: Use Supabase Edge Functions instead')
  }

  static async getEligibleSemesters(userId: string): Promise<any> {
    throw new Error('DEPRECATED: Use Supabase Edge Functions instead')
  }
}
