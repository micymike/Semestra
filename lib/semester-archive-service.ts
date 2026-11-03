import { supabase } from "./supabase-client";
import { PushNotificationService } from "./push-notification-service";
import { createClient } from "@supabase/supabase-js";
import {
  classifyUnitsForDeletion,
  isDeletionBlocked,
  isValidationFailure,
  validatePeriodEditPatch,
  type PeriodEditPatch,
} from "./semester-manage-rules";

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

/** Row as delivered to the manage-semesters UI (dates are DB strings). */
export type ManagedPeriodView = {
  id: string;
  name: string;
  slug: string;
  sequence: number;
  joiningYear: number | null;
  currentYear: number | null;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  isArchived: boolean;
};

function toManagedPeriodView(row: any): ManagedPeriodView {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    sequence: row.sequence,
    joiningYear: row.joining_year ?? null,
    currentYear: row.current_year ?? null,
    startDate: row.start_date ?? null,
    endDate: row.end_date ?? null,
    isActive: !!row.is_active,
    isArchived: !!row.is_archived,
  };
}

export class SemesterArchiveService {
  private static getAdminClient() {
    if (!process.env.EXPO_PUBLIC_SUPABASE_URL) {
      throw new Error('Missing environment variable EXPO_PUBLIC_SUPABASE_URL');
    }
    if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
      throw new Error('Missing environment variable EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY');
    }
    return createClient(
      process.env.EXPO_PUBLIC_SUPABASE_URL,
      process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY,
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

      // Build filter: this class's own rows plus TRUE orphans (legacy periods
      // with no class_id). Never pull another class's periods — same course,
      // different class (e.g. COM264) must not leak into this class's list.
      const periodFilter = courseId
        ? `class_id.eq.${classId},and(class_id.is.null,course_id.eq.${courseId})`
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
      if (userData?.role !== "class_rep" && userData?.role !== "super_admin" && (userData as any)?.role !== "admin") {
        return { success: false, error: "Only class representatives can end a semester." };
      }

      const isStaffBypass = userData?.role === "super_admin" || (userData as any)?.role === "admin";
      if (!isStaffBypass) {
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
      if (userData?.role !== "class_rep" && userData?.role !== "super_admin" && (userData as any)?.role !== "admin") {
        return { success: false, error: "Only class representatives can create a new semester." };
      }

      const isStaffBypassCreate = userData?.role === "super_admin" || (userData as any)?.role === "admin";
      if (!isStaffBypassCreate) {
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

  // ── Semester management (edit / delete / set-current) ─────────────────────

  /** Map a write-path failure to something a rep can act on. A 401 here
   *  means the service-role key baked into the app is stale — no amount of
   *  retrying will fix it; the app bundle needs republishing with a good key. */
  private static friendlyWriteError(operation: string, error: unknown): string {
    const msg = error instanceof Error ? error.message : "Failed.";
    if (/unauthorized/i.test(msg) || /401/.test(msg)) {
      return (
        "Couldn't verify access to delete or edit (app keys out of date). " +
        "Update Semestra to the latest version and try again. If it persists, " +
        "ask support to refresh the app keys."
      );
    }
    return error instanceof Error ? error.message : `Failed to ${operation}.`;
  }
  private static toStepError(step: string, err: any): Error {
    const raw = err?.message || (typeof err === "string" ? err : JSON.stringify(err));
    if (/unauthorized/i.test(raw) || (err as any)?.code === "401" || (err as any)?.status === 401) {
      return new Error(
        "Couldn't verify access (session or app keys expired). Pull down to retry, or sign out and sign back in, then update the app.",
      );
    }
    return new Error(`${step}: ${raw}`);
  }

  /**
   * Same authorization model as archiveCurrentSemester: the caller must be an
   * active class representative enrolled in this class. Returns null when
   * authorized; otherwise a friendly error string.
   *
   * Uses the anon client (same as every other working read in this file).
   * The service-role key lives in the app bundle and 401s when stale — it
   * must never gate a read path.
   */
  private static async getClassRepError(
    classId: string,
    userId: string,
    action: string,
  ): Promise<string | null> {
    try {
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (userError) throw this.toStepError("Checking your role", userError);
      if (userData?.role !== "class_rep" && userData?.role !== "super_admin" && (userData as any)?.role !== "admin") {
        return `Only class representatives can ${action}.`;
      }

      // Super admins test every class — skip the per-class enrollment requirement.
      if (userData?.role === "super_admin" || (userData as any)?.role === "admin") {
        return null;
      }

      const { data: enrollment, error: enrollmentError } = await supabase
        .from("class_enrollments")
        .select("role")
        .eq("user_id", userId)
        .eq("class_id", classId)
        .eq("is_active", true)
        .maybeSingle();

      if (enrollmentError) throw this.toStepError("Checking your class enrollment", enrollmentError);
      if (!enrollment) {
        return `You are not the class representative for this class, so you cannot ${action}.`;
      }

      return null;
    } catch (error) {
      console.error("[SemesterArchive] getClassRepError error:", { classId, userId, error });
      throw error instanceof Error ? error : new Error("Couldn't verify access. Please retry.");
    }
  }

  /** Fetch one class period scoped to the class (or legacy course link), or null. */
  private static async fetchManagedPeriod(classId: string, periodId: string) {
    const { data, error } = await supabase
      .from("academic_periods")
      .select(
        "id, class_id, course_id, name,semester, slug, sequence, joining_year, intake_month, current_year, start_date, end_date, is_active, is_archived, created_at",
      )
      .eq("id", periodId)
      .maybeSingle();

    if (error) throw this.toStepError("Loading that semester", error);
    if (!data) return null;
    // Scope check here (not in SQL) so legacy course-linked periods still resolve.
    if ((data as any).class_id && (data as any).class_id !== classId) return null;
    return data;
  }

  /**
   * List every period of a class for the management screen: the active period
   * plus archived ones and any accidental duplicates in between. Ordered so
   * the active period leads, then unarchived, then archived by sequence.
   *
   * Reads via the anon client with the same class_id OR course_id fallback
   * as getSemesterStatus, so legacy (2023-era) periods without class_id
   * still show up instead of "no semesters yet".
   */
  static async getManagedPeriods(classId: string, userId: string): Promise<{
    success: boolean;
    periods?: ManagedPeriodView[];
    error?: string;
  }> {
    try {
      const authError = await this.getClassRepError(classId, userId, "manage semesters");
      if (authError) return { success: false, error: authError };

      const { data: classData, error: classError } = await supabase
        .from("classes")
        .select("course_name")
        .eq("id", classId)
        .maybeSingle();
      if (classError) throw this.toStepError("Loading your class", classError);

      let courseId: string | null = null;
      if (classData?.course_name) {
        const { data: courseData, error: courseError } = await supabase
          .from("courses")
          .select("id")
          .eq("name", classData.course_name)
          .maybeSingle();
        if (courseError) throw this.toStepError("Loading your course", courseError);
        courseId = courseData?.id || null;
      }

      // Same rule as getSemesterStatus: own rows + true orphans only.
      // Another class's periods (same course, e.g. COM264) must never appear
      // here — that produced two CURRENT badges and cross-class edit attempts.
      const periodFilter = courseId
        ? `class_id.eq.${classId},and(class_id.is.null,course_id.eq.${courseId})`
        : `class_id.eq.${classId}`;

      const { data: periods, error } = await supabase
        .from("academic_periods")
        .select(
          "id, name, slug, sequence, joining_year, current_year, start_date, end_date, is_active, is_archived, created_at",
        )
        .or(periodFilter)
        .order("sequence", { ascending: true });

      if (error) throw this.toStepError("Loading semesters", error);

      const managed: ManagedPeriodView[] = (periods || [])
        .map(toManagedPeriodView)
        .sort((a, b) => {
          if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
          if (a.isArchived !== b.isArchived) return a.isArchived ? 1 : -1;
          return a.sequence - b.sequence;
        });

      return { success: true, periods: managed };
    } catch (error) {
      console.error("[SemesterArchive] getManagedPeriods error:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : "Failed to load semesters.",
      };
    }
  }

  /**
   * Edit a period: rename (regenerating slug + the legacy `semester` column),
   * renumber semester/year of study, or adjust start/end dates.
   *
   * Guardrails:
   * - name/numbers/dates validated by the pure rules in semester-manage-rules.
   * - Renaming to a name already used by another period of the class is
   *   refused case-insensitively (two periods readable as identical is exactly
   *   the confusion this screen exists to clean up).
   */
  static async updatePeriod(
    classId: string,
    periodId: string,
    userId: string,
    patch: PeriodEditPatch,
  ): Promise<{ success: boolean; period?: ManagedPeriodView; error?: string }> {
    try {
      const authError = await this.getClassRepError(classId, userId, "edit a semester");
      if (authError) return { success: false, error: authError };

      const existing = await this.fetchManagedPeriod(classId, periodId);
      if (!existing) {
        return { success: false, error: "That semester does not belong to your class." };
      }

      // If the patch does not carry a name, validate against the current one.
      const value = validatePeriodEditPatch(patch, { requireName: patch.name !== undefined });
      if (isValidationFailure(value)) return { success: false, error: value.error };

      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (patch.name !== undefined) {
        updates.name = value.normalized.name;
        updates.slug = value.normalized.slug;
        updates.semester = value.normalized.semester;
      }
      if (value.normalized.sequence !== undefined) updates.sequence = value.normalized.sequence;
      if (value.normalized.currentYear !== undefined) updates.current_year = value.normalized.currentYear;
      if (value.normalized.startDate !== undefined) updates.start_date = value.normalized.startDate;
      if (value.normalized.endDate !== undefined) updates.end_date = value.normalized.endDate;

      if (updates.name) {
        const adminClient = this.getAdminClient();
        const { data: siblings, error: siblingsError } = await adminClient
          .from("academic_periods")
          .select("id, name")
          .eq("class_id", classId)
          .neq("id", periodId);

        if (siblingsError) throw new Error(siblingsError.message || JSON.stringify(siblingsError));
        const clash = (siblings || []).some(
          (row: any) => String(row.name || "").trim().toLowerCase() === String(updates.name).toLowerCase(),
        );
        if (clash) {
          return { success: false, error: `Another semester in this class is already named "${updates.name}".` };
        }
      }

      const adminClient = this.getAdminClient();
      const { data: updated, error: updateError } = await adminClient
        .from("academic_periods")
        .update(updates)
        .eq("id", periodId)
        .eq("class_id", classId)
        .select(
          "id, name, slug, sequence, joining_year, current_year, start_date, end_date, is_active, is_archived",
        )
        .single();

      if (updateError) throw new Error(updateError.message || JSON.stringify(updateError));

      return { success: true, period: toManagedPeriodView(updated) };
    } catch (error) {
      console.error("[SemesterArchive] updatePeriod error:", error);
      return {
        success: false,
        error: this.friendlyWriteError("update the semester.", error),
      };
    }
  }

  /**
   * Delete a period outright — for semesters that should never have existed
   * (accidental "create next semester" taps, wrong years created by replayed
   * requests). This is HARD delete for the period row itself, but deliberately
   * refuses to run while real work references it.
   *
   * Guardrails:
   * - Only the class rep may delete.
   * - Real units block deletion (their enrollments/units stay untouched).
   * - Announcements or channels scoped to the period block deletion.
   * - The auto-created General unit is removed together with its enrollment
   *   rows and the student info pointer is detached, otherwise the DB foreign
   *   keys would wedge the delete.
   * - When a deleted period was the active one, the latest remaining
   *   unarchived period is promoted (un-archived if needed) and student
   *   academic info is re-pointed, removing the class from "hypothetical year X"
   *   state created by the duplicate.
   */
  static async deletePeriod(
    classId: string,
    periodId: string,
    userId: string,
  ): Promise<{
    success: boolean;
    deletedPeriodName?: string;
    removedGeneralUnits?: number;
    restoredActivePeriodName?: string | null;
    error?: string;
  }> {
    try {
      const authError = await this.getClassRepError(classId, userId, "delete a semester");
      if (authError) return { success: false, error: authError };

      const existing = await this.fetchManagedPeriod(classId, periodId);
      if (!existing) {
        return { success: false, error: "That semester does not belong to your class." };
      }

      const adminClient = this.getAdminClient();

      // Class code makes the auto-created General unit recognizable: "GEN" or
      // "GEN-<classCode>".
      const { data: classData, error: classError } = await adminClient
        .from("classes")
        .select("code")
        .eq("id", classId)
        .maybeSingle();

      if (classError) throw new Error(classError.message || JSON.stringify(classError));
      const classCode = classData?.code || "";

      const { data: units, error: unitsError } = await adminClient
        .from("units")
        .select("id, code, name")
        .eq("period_id", periodId);

      if (unitsError) throw new Error(unitsError.message || JSON.stringify(unitsError));
      const readiness = classifyUnitsForDeletion(units || [], classCode);
      if (isDeletionBlocked(readiness)) return { success: false, error: readiness.reason };

      const [{ count: announcementCount, error: announcementError }, { count: channelCount, error: channelError }] =
        await Promise.all([
          adminClient.from("announcements").select("id", { count: "exact", head: true }).eq("period_id", periodId),
          adminClient.from("channels").select("id", { count: "exact", head: true }).eq("period_id", periodId),
        ]);

      if (announcementError) throw new Error(announcementError.message || JSON.stringify(announcementError));
      if (channelError) throw new Error(channelError.message || JSON.stringify(channelError));
      if ((announcementCount || 0) > 0) {
        return {
          success: false,
          error: `This semester has ${announcementCount} announcement${announcementCount === 1 ? '' : 's'} attached. Announcements must be removed first — deleting would lose student-facing history silently.`,
        };
      }
      if ((channelCount || 0) > 0) {
        return {
          success: false,
          error: `This semester has ${channelCount} discussion channel${channelCount === 1 ? '' : 's'} attached. Delete its channels first.`,
        };
      }

      // Detach students first (student_academic_info.current_period_id is a FK).
      const { error: detachError } = await adminClient
        .from("student_academic_info")
        .update({ current_period_id: null, updated_at: new Date().toISOString() })
        .eq("current_period_id", periodId);
      if (detachError) throw new Error(detachError.message || JSON.stringify(detachError));

      // Remove the General unit scaffolding. NOTE: there is no unit_enrollments
      // table and enrollments is class-level (no unit_id) — the scaffold units
      // have no dependent rows, so delete them directly. Only GEN scaffolding
      // ever reaches here: real units are blocked by classifyUnitsForDeletion.
      if (units && units.length > 0) {
        const unitIds = units.map((unit: any) => unit.id);
        const { error: unitDeleteError } = await adminClient
          .from("units")
          .delete()
          .in("id", unitIds);
        if (unitDeleteError) throw new Error(unitDeleteError.message || JSON.stringify(unitDeleteError));
      }

      const { error: periodDeleteError } = await adminClient
        .from("academic_periods")
        .delete()
        .eq("id", periodId)
        .eq("class_id", classId);

      if (periodDeleteError) {
        // Safety net: any dependent row we did not anticipate wedges here with
        // FK code 23503. Never surface a raw Postgres error to a student.
        if ((periodDeleteError as any).code === "23503") {
          return {
            success: false,
            error: "This semester still has content attached, so it cannot be deleted. Archive it instead or contact support.",
          };
        }
        throw periodDeleteError;
      }

      // If the class lost its only active period, promote the latest remaining
      // unarchived one so the class is not left in "Long Holiday" by accident.
      let restoredActivePeriodName: string | null = null;
      if (existing.is_active && !existing.is_archived) {
        const { data: remaining, error: remainingError } = await adminClient
          .from("academic_periods")
          .select("id, name, sequence, current_year, is_active, is_archived")
          .eq("class_id", classId)
          .order("sequence", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (remainingError) throw new Error(remainingError.message || JSON.stringify(remainingError));

        if (remaining) {
          const promote: Record<string, unknown> = { is_active: true, updated_at: new Date().toISOString() };
          if (remaining.is_archived) promote.is_archived = false;

          const { error: promoteError } = await adminClient
            .from("academic_periods")
            .update(promote)
            .eq("id", remaining.id);
          if (promoteError) {
            console.warn("[SemesterArchive] deletePeriod promote warning:", promoteError.message);
          } else {
            restoredActivePeriodName = remaining.name;
          }

          const { error: reattachError } = await adminClient
            .from("student_academic_info")
            .update({
              current_period_id: remaining.id,
              current_year: remaining.current_year || existing.current_year || 1,
              updated_at: new Date().toISOString(),
            })
            .eq("course_id", classId)
            .eq("is_archived", false);

          if (reattachError) {
            console.warn("[SemesterArchive] deletePeriod reattach warning:", reattachError.message);
          }
        }
      }

      return {
        success: true,
        deletedPeriodName: existing.name,
        removedGeneralUnits: readiness.generalUnitCount,
        restoredActivePeriodName,
      };
    } catch (error) {
      console.error("[SemesterArchive] deletePeriod error:", error);
      return {
        success: false,
        error: this.friendlyWriteError("delete the semester.", error),
      };
    }
  }

  /**
   * Point the class back at a different period — the recovery action for the
   * duplicate-semester scenario: the wrong "next semester" went active and the
   * real one was force-archived by createNextSemester. Deletes are blocked in
   * that case (real units), while this action simply makes the correct period
   * current again. Also un-archives the target.
   *
   * The partial unique index `academic_periods_one_active_per_class` is
   * satisfied by deactivating all class periods first.
   */
  static async setActivePeriod(
    classId: string,
    periodId: string,
    userId: string,
  ): Promise<{ success: boolean; periodName?: string; error?: string }> {
    try {
      const authError = await this.getClassRepError(classId, userId, "change the current semester");
      if (authError) return { success: false, error: authError };

      const target = await this.fetchManagedPeriod(classId, periodId);
      if (!target) {
        return { success: false, error: "That semester does not belong to your class." };
      }

      const adminClient = this.getAdminClient();
      const now = new Date().toISOString();

      const { error: deactivateError } = await adminClient
        .from("academic_periods")
        .update({ is_active: false, updated_at: now })
        .eq("class_id", classId);
      if (deactivateError) throw new Error(deactivateError.message || JSON.stringify(deactivateError));

      const { data: activated, error: activateError } = await adminClient
        .from("academic_periods")
        .update({
          is_active: true,
          is_archived: false,
          end_date: null,
          updated_at: now,
        })
        .eq("id", periodId)
        .eq("class_id", classId)
        .select("name")
        .single();

      if (activateError) throw new Error(activateError.message || JSON.stringify(activateError));

      const { error: reattachError } = await adminClient
        .from("student_academic_info")
        .update({
          current_period_id: periodId,
          current_year: target.current_year || 1,
          updated_at: now,
        })
        .eq("course_id", classId)
        .eq("is_archived", false);

      if (reattachError) {
        console.warn("[SemesterArchive] setActivePeriod reattach warning:", reattachError.message);
      }

      return { success: true, periodName: activated?.name || target.name };
    } catch (error) {
      console.error("[SemesterArchive] setActivePeriod error:", error);
      return {
        success: false,
        error: this.friendlyWriteError("switch the current semester.", error),
      };
    }
  }
}
