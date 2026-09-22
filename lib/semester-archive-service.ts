import { supabase } from "./supabase-client";
import { PushNotificationService } from "./push-notification-service";
import { createClient } from "@supabase/supabase-js";

export type SemesterStatus = {
  activePeriod: {
    id: string;
    name: string;
    sequence: number;
    joining_year?: number | null;
    current_year?: number | null;
    semester?: string | null;
  } | null;
  latestArchivedPeriod: {
    id: string;
    name: string;
    updated_at?: string | null;
  } | null;
  archivedPeriods: Array<{
    id: string;
    name: string;
    updated_at?: string | null;
    sequence?: number | null;
  }>;
  archivedCount: number;
};

export class SemesterArchiveService {
  private static getAdminClient() {
    return createClient(
      process.env.EXPO_PUBLIC_SUPABASE_URL!,
      process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY!,
    );
  }

  private static async notifyClassMembers(
    classId: string,
    title: string,
    body: string,
    data: Record<string, any>,
  ): Promise<void> {
    try {
      const { data: enrollments, error } = await supabase
        .from("class_enrollments")
        .select("user_id")
        .eq("class_id", classId)
        .eq("is_active", true);

      if (error) throw error;

      const userIds = Array.from(new Set((enrollments || []).map((item: any) => item.user_id).filter(Boolean)));
      if (userIds.length === 0) return;

      await PushNotificationService.sendToUsers(userIds, title, body, {
        classId,
        ...data,
      });
    } catch (error) {
      console.error("[SemesterArchive] notifyClassMembers error:", error);
    }
  }

  static async getSemesterStatus(classId: string): Promise<SemesterStatus> {
    try {
      // Look up the course_id for this class so we can find periods linked by either
      const { data: classData } = await supabase
        .from("classes")
        .select("course_name")
        .eq("id", classId)
        .maybeSingle();

      let courseId: string | null = null;
      if (classData?.course_name) {
        const { data: courseData } = await supabase
          .from("courses")
          .select("id")
          .eq("name", classData.course_name)
          .maybeSingle();
        courseId = courseData?.id || null;
      }

      // Build filter: match by class_id OR course_id (for legacy periods)
      const periodFilter = courseId
        ? `class_id.eq.${classId},course_id.eq.${courseId}`
        : `class_id.eq.${classId}`;

      const [{ data: activePeriod, error: activeError }, { data: archivedPeriods, error: archivedError }] =
        await Promise.all([
          supabase
            .from("academic_periods")
            .select("id, name, sequence, joining_year, current_year, semester")
            .or(periodFilter)
            .eq("is_active", true)
            .eq("is_archived", false)
            .order("sequence", { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from("academic_periods")
            .select("id, name, updated_at, sequence")
            .or(periodFilter)
            .eq("is_archived", true)
            .order("updated_at", { ascending: false }),
        ]);

      if (activeError) throw activeError;
      if (archivedError) throw archivedError;

      return {
        activePeriod: activePeriod || null,
        latestArchivedPeriod: archivedPeriods?.[0] || null,
        archivedPeriods: archivedPeriods || [],
        archivedCount: archivedPeriods?.length || 0,
      };
    } catch (error) {
      console.error("[SemesterArchive] getSemesterStatus error:", error);
      return {
        activePeriod: null,
        latestArchivedPeriod: null,
        archivedPeriods: [],
        archivedCount: 0,
      };
    }
  }

  static async archiveCurrentSemester(classId: string, userId: string, silent: boolean = false): Promise<{
    success: boolean;
    archivedPeriodName?: string;
    error?: string;
  }> {
    try {
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (userError) throw userError;
      if (userData?.role !== "class_rep") {
        return { success: false, error: "Only class representatives can end a semester." };
      }

      const { data: enrollment, error: enrollmentError } = await supabase
        .from("class_enrollments")
        .select("role")
        .eq("user_id", userId)
        .eq("class_id", classId)
        .eq("is_active", true)
        .maybeSingle();

      if (enrollmentError) throw enrollmentError;
      if (!enrollment) {
        return { success: false, error: "You are not the class representative for this class." };
      }

      const { activePeriod } = await this.getSemesterStatus(classId);
      if (!activePeriod) {
        return { success: false, error: "There is no active semester to archive." };
      }

      const now = new Date().toISOString();
      const adminClient = this.getAdminClient();

      const { error: periodError } = await adminClient
        .from("academic_periods")
        .update({
          is_active: false,
          is_archived: true,
          end_date: now.slice(0, 10),
          updated_at: now,
        })
        .eq("id", activePeriod.id);

      if (periodError) throw periodError;

      const { error: unitError } = await adminClient
        .from("units")
        .update({
          is_active: false,
          updated_at: now,
        })
        .eq("period_id", activePeriod.id);

      if (unitError) throw unitError;

      const { error: academicInfoError } = await adminClient
        .from("student_academic_info")
        .update({
          current_period_id: null,
          updated_at: now,
        })
        .eq("course_id", classId)
        .eq("current_period_id", activePeriod.id)
        .eq("is_archived", false);

      if (academicInfoError) throw academicInfoError;

      // Only notify students if this is a manual "End Semester" action (not a transition)
      if (!silent) {
        await this.notifyClassMembers(
          classId,
          "Semester Ended",
          `${activePeriod.name} has ended. You can still access it from archived semesters in Config.`,
          {
            type: "semester_archived",
            periodId: activePeriod.id,
            periodName: activePeriod.name,
          },
        );
      }

      return {
        success: true,
        archivedPeriodName: activePeriod.name,
      };
    } catch (error) {
      console.error("[SemesterArchive] archiveCurrentSemester error:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : "Failed to archive semester.",
      };
    }
  }

  static async createNextSemester(classId: string, userId: string): Promise<{
    success: boolean;
    period?: {
      id: string;
      name: string;
    };
    error?: string;
  }> {
    try {
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (userError) throw userError;
      if (userData?.role !== "class_rep") {
        return { success: false, error: "Only class representatives can create a new semester." };
      }

      const { data: enrollment, error: enrollmentError } = await supabase
        .from("class_enrollments")
        .select("id")
        .eq("user_id", userId)
        .eq("class_id", classId)
        .eq("is_active", true)
        .maybeSingle();

      if (enrollmentError) throw enrollmentError;
      if (!enrollment) {
        return { success: false, error: "You are not enrolled as a class representative for this class." };
      }

      const { activePeriod } = await this.getSemesterStatus(classId);
      if (activePeriod) {
        // Silent=true: don't notify students about the old semester ending during a transition
        const archiveResult = await this.archiveCurrentSemester(classId, userId, true);
        if (!archiveResult.success) {
          return { success: false, error: archiveResult.error || "Failed to archive the current semester." };
        }
      }

      // SAFEGUARD: Force-archive any remaining active periods for this class
      // This prevents duplicate active periods which cause units to go to the wrong semester
      const forceArchiveNow = new Date().toISOString();
      const forceArchiveClient = this.getAdminClient();
      
      const { error: forceArchiveError } = await forceArchiveClient
        .from("academic_periods")
        .update({
          is_active: false,
          is_archived: true,
          end_date: forceArchiveNow.slice(0, 10),
          updated_at: forceArchiveNow,
        })
        .eq("class_id", classId)
        .eq("is_active", true);

      if (forceArchiveError) {
        console.warn("[createNextSemester] Force-archive warning:", forceArchiveError.message);
        // Don't throw — continue with creation
      }

      // Also force-deactivate any units linked to stale active periods
      const { error: forceUnitDeactivate } = await forceArchiveClient
        .from("units")
        .update({ is_active: false, updated_at: forceArchiveNow })
        .eq("class_id", classId)
        .eq("is_active", true);

      if (forceUnitDeactivate) {
        console.warn("[createNextSemester] Force-deactivate units warning:", forceUnitDeactivate.message);
      }

      const { data: classData, error: classError } = await supabase
        .from("classes")
        .select("id, name, course_name")
        .eq("id", classId)
        .maybeSingle();

      if (classError) throw classError;
      if (!classData) {
        return { success: false, error: "Class not found." };
      }

      const { data: courseData, error: courseError } = await supabase
        .from("courses")
        .select("id")
        .eq("name", classData.course_name)
        .maybeSingle();

      if (courseError) throw courseError;
      if (!courseData) {
        return {
          success: false,
          error: "This class is not linked to a course yet. Ask an administrator to link it before creating a semester.",
        };
      }

      const courseId = courseData.id;

      // SAFEGUARD: Also force-archive any active periods linked only by course_id (legacy periods without class_id)
      const { error: forceArchiveCourseError } = await forceArchiveClient
        .from("academic_periods")
        .update({
          is_active: false,
          is_archived: true,
          end_date: forceArchiveNow.slice(0, 10),
          updated_at: forceArchiveNow,
        })
        .eq("course_id", courseId)
        .eq("is_active", true);

      if (forceArchiveCourseError) {
        console.warn("[createNextSemester] Force-archive by course_id warning:", forceArchiveCourseError.message);
      }

      // Fetch ALL periods for this class/course to determine the semester system
      const { data: allPeriods, error: previousError } = await supabase
        .from("academic_periods")
        .select("id, sequence, joining_year, current_year, semester, intake_month, name")
        .or(`class_id.eq.${classId},course_id.eq.${courseId}`)
        .order("sequence", { ascending: false });

      if (previousError) throw previousError;

      const latest = allPeriods?.[0];
      
      // Parse the latest semester number from the name (e.g., "Year 2 Semester 2" -> 2)
      const parseSemesterNum = (name: string | null): number => {
        if (!name) return 1;
        const match = name.match(/Semester\s+(\d+)/i);
        return match ? parseInt(match[1]) : 1;
      };
      
      const parseYearNum = (name: string | null): number => {
        if (!name) return 1;
        const match = name.match(/Year\s+(\d+)/i);
        return match ? parseInt(match[1]) : 1;
      };

      const latestSemesterNum = parseSemesterNum(latest?.name || null);
      const latestYear = latest?.current_year || parseYearNum(latest?.name || null) || 1;

      // Determine max semesters used in this course by checking all existing periods
      const allSemesterNums = (allPeriods || []).map(p => parseSemesterNum(p.name)).filter(n => n > 0);
      const maxSemester = allSemesterNums.length > 0 ? Math.max(...allSemesterNums) : 2;

      // Calculate next semester: increment, or roll over to next year
      let nextSemesterNum: number;
      let nextYear: number;
      
      if (latestSemesterNum >= maxSemester) {
        // Roll over to next year, semester 1
        nextSemesterNum = 1;
        nextYear = latestYear + 1;
      } else {
        // Same year, next semester
        nextSemesterNum = latestSemesterNum + 1;
        nextYear = latestYear;
      }

      const nextSequence = (latest?.sequence || 0) + 1;
      const joiningYear = latest?.joining_year || new Date().getFullYear();
      const intakeMonth = latest?.intake_month || null;
      const name = `Year ${nextYear} Semester ${nextSemesterNum}`;
      const slug = `year-${nextYear}-semester-${nextSemesterNum}`;
      const now = new Date().toISOString();
      const adminClient = this.getAdminClient();

      const { data: period, error: periodError } = await adminClient
        .from("academic_periods")
        .insert({
          class_id: classId,
          course_id: courseId,
          joining_year: joiningYear,
          current_year: nextYear,
          semester: name, // Store full name
          intake_month: intakeMonth,
          name,
          slug,
          sequence: nextSequence,
          is_active: true,
          is_archived: false,
          created_by: userId,
          updated_at: now,
        })
        .select("id, name")
        .single();

      if (periodError) throw periodError;

      const { error: academicInfoError } = await adminClient
        .from("student_academic_info")
        .update({
          current_year: nextYear,
          current_period_id: period.id,
          updated_at: now,
        })
        .eq("course_id", classId)
        .eq("is_archived", false);

      if (academicInfoError) throw academicInfoError;

      // NOTE: Notification is intentionally NOT sent here.
      // The class rep needs time to add units before students see the new semester.
      // Notification will be sent when the first unit is added, or the class rep
      // can manually notify via a "Publish Semester" action.

      return {
        success: true,
        period,
      };
    } catch (error) {
      console.error("[SemesterArchive] createNextSemester error:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : "Failed to create new semester.",
      };
    }
  }
}
