import { supabase, SupabaseHelper } from './supabase-client';

export class GroupService {
  private static isValidUUID(uuid: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  }

  private static async resolveCourseUuid(courseIdOrCode: string): Promise<string | null> {
    if (!courseIdOrCode) return null;
    if (this.isValidUUID(courseIdOrCode)) return courseIdOrCode;

    const { data, error } = await supabase
      .from('courses')
      .select('id')
      .eq('code', courseIdOrCode)
      .maybeSingle();

    if (error) throw error;
    return (data as any)?.id ?? null;
  }

  static async getCurrentGroupId(): Promise<string | null> {
    const user = await SupabaseHelper.getCurrentUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from('student_group_assignments')
      .select('group_id')
      .eq('student_id', user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (error) throw error;
    return (data as any)?.group_id ?? null;
  }

  static async ensureUserAssignedToGroupByName(params: {
    courseId: string;
    joiningYear: number;
    periodId: string;
    groupName: string;
  }): Promise<string> {
    const user = await SupabaseHelper.getCurrentUser();
    if (!user) throw new Error('User not authenticated');

    const courseUuid = await this.resolveCourseUuid(params.courseId);
    if (!courseUuid) throw new Error('Course not found');

    const groupId = await SupabaseHelper.rpc<string>('ensure_course_group', {
      p_course_id: courseUuid,
      p_joining_year: params.joiningYear,
      p_period_id: params.periodId,
      p_group_name: params.groupName,
    });

    if (!groupId) throw new Error('Failed to ensure course group');

    const assigned = await SupabaseHelper.rpc<boolean>('assign_student_to_group', {
      p_student_id: user.id,
      p_group_id: groupId,
    });

    if (assigned !== true) throw new Error('Failed to assign student to group');

    return groupId;
  }
}
