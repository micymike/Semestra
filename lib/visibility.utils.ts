/**
 * Visibility Utils
 *
 * Centralises the "what can this student see?" logic.
 * The core rule: a student can see content for all academic periods
 * at or BEFORE their current period's sequence number within their cohort.
 *
 * Usage:
 *   const ids = await getVisiblePeriodIds(userId)
 *   supabase.from('units').in('period_id', ids)
 */

import { supabase } from "./supabase-client";

export interface VisibilityContext {
  courseId: string;
  joiningYear: number;
  currentPeriodId: string | null;
  currentSequence: number;
  visiblePeriodIds: string[];
}

/**
 * Derive the full visibility context for a student.
 * Returns null if the user has no active academic info (needs setup).
 */
export async function getVisibilityContext(
  userId: string,
): Promise<VisibilityContext | null> {
  try {
    // 1. Fetch active (non-archived) academic info
    const { data: info, error: infoErr } = await supabase
      .from("student_academic_info")
      .select("course_id, joining_year, current_period_id")
      .eq("user_id", userId)
      .eq("is_archived", false)
      .maybeSingle();

    if (infoErr) throw infoErr;
    if (!info) return null;

    const { course_id, joining_year, current_period_id } = info;

    // 2. Determine the current period to use
    let effectiveCurrentPeriodId = current_period_id;
    let effectiveCurrentSequence = 0;

    if (!current_period_id) {
      // Fallback: find the most recent active period for this course and joining year
      const { data: activePeriod, error: activeErr } = await supabase
        .from("academic_periods")
        .select("id, sequence")
        .eq("course_id", course_id)
        .eq("joining_year", joining_year)
        .eq("is_active", true)
        .order("sequence", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (activeErr) throw activeErr;
      if (activePeriod) {
        effectiveCurrentPeriodId = activePeriod.id;
        effectiveCurrentSequence = activePeriod.sequence;
      } else {
        // No active period found, return empty context
        return {
          courseId: course_id,
          joiningYear: joining_year,
          currentPeriodId: null,
          currentSequence: 0,
          visiblePeriodIds: [],
        };
      }
    } else {
      // 3. Get the sequence number of the current period
      const { data: currentPeriod, error: periodErr } = await supabase
        .from("academic_periods")
        .select("sequence")
        .eq("id", current_period_id)
        .single();

      if (periodErr) throw periodErr;
      if (!currentPeriod) {
        // Current period doesn't exist, fallback to active period
        const { data: activePeriod, error: activeErr } = await supabase
          .from("academic_periods")
          .select("id, sequence")
          .eq("course_id", course_id)
          .eq("joining_year", joining_year)
          .eq("is_active", true)
          .order("sequence", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (activeErr) throw activeErr;
        if (activePeriod) {
          effectiveCurrentPeriodId = activePeriod.id;
          effectiveCurrentSequence = activePeriod.sequence;
        } else {
          return null;
        }
      } else {
        effectiveCurrentSequence = currentPeriod.sequence;
      }
    }

    // 4. Get all periods in this cohort with sequence <= effectiveCurrentSequence
    const { data: periods, error: periodsErr } = await supabase
      .from("academic_periods")
      .select("id")
      .eq("course_id", course_id)
      .eq("joining_year", joining_year)
      .lte("sequence", effectiveCurrentSequence)
      .order("sequence", { ascending: true });

    if (periodsErr) throw periodsErr;

    const visiblePeriodIds = (periods || []).map((p: any) => p.id);

    return {
      courseId: course_id,
      joiningYear: joining_year,
      currentPeriodId: effectiveCurrentPeriodId,
      currentSequence: effectiveCurrentSequence,
      visiblePeriodIds,
    };
  } catch (error) {
    console.error("[visibility] getVisibilityContext error:", error);
    return null;
  }
}

/**
 * Shorthand: just get the list of visible period IDs.
 * Returns [] if user has no academic info or no current period set.
 */
export async function getVisiblePeriodIds(userId: string): Promise<string[]> {
  const ctx = await getVisibilityContext(userId);
  return ctx?.visiblePeriodIds ?? [];
}

/**
 * Validate that a requested viewing period ID is within the student's
 * allowed visibility range. Used to prevent client-side future-content manipulation.
 *
 * Returns true if the period is allowed, false if it's a future or foreign period.
 */
export async function isViewingPeriodAllowed(
  userId: string,
  viewingPeriodId: string,
): Promise<boolean> {
  const ctx = await getVisibilityContext(userId);
  if (!ctx) return false;
  return ctx.visiblePeriodIds.includes(viewingPeriodId);
}

/**
 * Get visible units for a student.
 * Optionally override with a specific viewing period (e.g. archive viewer).
 * If viewingPeriodId is provided, it must be within the allowed range.
 */
export async function getVisibleUnits(
  userId: string,
  viewingPeriodId?: string | null,
): Promise<any[]> {
  try {
    const ctx = await getVisibilityContext(userId);
    if (!ctx || ctx.visiblePeriodIds.length === 0) return [];

    let targetPeriodIds = ctx.visiblePeriodIds;

    // If viewing a specific period from the archive, scope to that one only
    // (but validate it's within range first)
    if (viewingPeriodId) {
      if (!ctx.visiblePeriodIds.includes(viewingPeriodId)) {
        console.warn(
          "[visibility] Blocked access to out-of-range viewingPeriodId",
        );
        return [];
      }
      targetPeriodIds = [viewingPeriodId];
    }

    const { data, error } = await supabase
      .from("units")
      .select(
        `
        id,
        code,
        name,
        description,
        lecturer_id,
        period_id,
        course_id,
        academic_periods!period_id (
          id,
          name,
          sequence,
          is_active,
          joining_year
        )
      `,
      )
      .in("period_id", targetPeriodIds)
      .eq("course_id", ctx.courseId)
      .order("code", { ascending: true });

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("[visibility] getVisibleUnits error:", error);
    return [];
  }
}

/**
 * Get visible files for a specific unit.
 * Validates the unit's period is within the student's visibility range.
 */
export async function getVisibleFilesForUnit(
  userId: string,
  unitId: string,
): Promise<any[]> {
  try {
    const ctx = await getVisibilityContext(userId);
    if (!ctx) return [];

    // Validate the unit belongs to a visible period
    const { data: unit, error: unitErr } = await supabase
      .from("units")
      .select("period_id, course_id")
      .eq("id", unitId)
      .single();

    if (unitErr || !unit) return [];

    if (!ctx.visiblePeriodIds.includes(unit.period_id)) {
      console.warn(
        "[visibility] Blocked access to files in out-of-range period",
      );
      return [];
    }

    const { data, error } = await supabase
      .from("files")
      .select(
        `
        id,
        title,
        description,
        file_url,
        file_type,
        file_size,
        category,
        tags,
        public_id,
        processing_status,
        is_starred,
        star_type,
        is_pinned,
        pin_type,
        ownership_scope,
        original_uploader_role,
        created_at,
        updated_at,
        uploader_id,
        uploader:users!files_uploader_id_public_fkey (
          full_name,
          role
        )
      `,
      )
      .eq("unit_id", unitId)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("[visibility] getVisibleFilesForUnit error:", error);
    return [];
  }
}

/**
 * Get visible announcements for a student.
 * Shows:
 *  - Course-wide announcements (period_id IS NULL) for the active course
 *  - Period-scoped announcements for period_ids within the visible range
 */
export async function getVisibleAnnouncements(userId: string): Promise<any[]> {
  try {
    const ctx = await getVisibilityContext(userId);
    if (!ctx) return [];

    const { data, error } = await supabase
      .from("announcements")
      .select(
        `
        id,
        title,
        content,
        course_id,
        unit_id,
        period_id,
        author_id,
        priority,
        is_pinned,
        created_at,
        updated_at,
        image_url,
        author:users!announcements_author_id_public_fkey (
          full_name,
          role
        )
      `,
      )
      .eq("course_id", ctx.courseId)
      .or(`period_id.is.null,period_id.in.(${ctx.visiblePeriodIds.join(",")})`)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("[visibility] getVisibleAnnouncements error:", error);
    return [];
  }
}
