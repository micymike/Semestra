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
      const [{ data: activePeriod, error: activeError }, { data: archivedPeriods, error: archivedError }] =
        await Promise.all([
          supabase
            .from("academic_periods")
            .select("id, name, sequence, joining_year, current_year, semester")
            .or(`class_id.eq.${classId},course_id.eq.${classId}`)
            .eq("is_active", true)
            .eq("is_archived", false)
            .order("sequence", { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from("academic_periods")
            .select("id, name, updated_at, sequence")
            .or(`class_id.eq.${classId},course_id.eq.${classId}`)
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

  static async archiveCurrentSemester(classId: string, userId: string): Promise<{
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
        return { success: false, error: "Archive the current semester before creating a new one." };
      }

      const { data: classData, error: classError } = await supabase
        .from("classes")
        .select("id, name, course_name")
        .eq("id", classId)
        .maybeSingle();

      if (classError) throw classError;

      const { data: previousPeriods, error: previousError } = await supabase
        .from("academic_periods")
        .select("id, sequence, joining_year, current_year, semester, intake_month")
        .or(`class_id.eq.${classId},course_id.eq.${classId}`)
        .order("sequence", { ascending: false })
        .limit(1);

      if (previousError) throw previousError;

      const previous = previousPeriods?.[0];
      const previousSemester = previous?.semester || (previous?.sequence && previous.sequence % 2 === 0 ? "Second Semester" : "First Semester");
      const nextSemester = previousSemester === "First Semester" ? "Second Semester" : "First Semester";
      const nextYear = previousSemester === "Second Semester" ? (previous?.current_year || 1) + 1 : (previous?.current_year || 1);
      const nextSequence = (previous?.sequence || 0) + 1;
      const joiningYear = previous?.joining_year || new Date().getFullYear();
      const intakeMonth = previous?.intake_month || null;
      const name = `${classData?.name || classData?.course_name || "Class"} - Year ${nextYear} - ${nextSemester}`;
      const slug = `${joiningYear}-year-${nextYear}-${nextSemester.toLowerCase().replace(/\s+/g, "-")}`;
      const now = new Date().toISOString();
      const adminClient = this.getAdminClient();

      const { data: period, error: periodError } = await adminClient
        .from("academic_periods")
        .insert({
          class_id: classId,
          course_id: classId,
          joining_year: joiningYear,
          current_year: nextYear,
          semester: nextSemester,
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

      await this.notifyClassMembers(
        classId,
        "New Semester Opened",
        `${period.name} is now open. Units and materials will appear as your class representative adds them.`,
        {
          type: "semester_created",
          periodId: period.id,
          periodName: period.name,
        },
      );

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
