/**
 * CourseChangeService
 *
 * The single, safe entry point for all course-change operations.
 * Handles both normal students and class reps with proper:
 *  - Validation
 *  - Transactional archival / soft-reset
 *  - Role downgrade (class rep → student)
 *  - Audit logging
 *
 * NEVER call AcademicConfigService.saveStudentAcademicInfo or
 * AcademicConfigService.enrollUser directly for course changes —
 * always go through this service.
 */

import { withConcurrencyLock } from './concurrency-utils';
import { supabase } from './supabase-client';

// Type declarations for concurrency utils
declare function withConcurrencyLock<T>(
  type: 'course_change' | 'role_update' | 'academic_update',
  userId: string,
  operation: (lockId: string) => Promise<T>,
  timeout?: number
): Promise<{ success: boolean; result?: T; error?: string }> | 'class_rep' | 'lecturer' | 'admin'

export type CourseChangeRole = 'student' | 'class_rep' | 'lecturer' | 'admin'

export interface CourseChangeValidation {
  valid: boolean
  error?: string
  currentRole: CourseChangeRole
  currentCourseId: string
  currentCourseName: string
  currentEnrollmentId: string
}

export interface CourseChangeMeta {
  oldCourseId: string
  oldCourseName: string
  newCourseId: string
  newCourseName: string
  oldRole: CourseChangeRole
  oldJoiningYear: number
}

// ─────────────────────────────────────────────────────────────────────────────

export class CourseChangeService {

  // ── Step 1: Validate ──────────────────────────────────────────────────────

  /**
   * Validate whether a course change is safe to proceed.
   * Call this BEFORE showing the warning modal.
   */
  static async validateCourseChange(
    userId: string,
    newCourseId: string
  ): Promise<CourseChangeValidation> {
    try {
      // Get current active enrollment
      const { data: enrollment, error: enrollErr } = await supabase
        .from('enrollments')
        .select('id, course_id, joining_year, role, courses!enrollments_course_id_fkey(name)')
        .eq('user_id', userId)
        .eq('is_active', true)
        .maybeSingle()

      if (enrollErr) throw enrollErr

      if (!enrollment) {
        return {
          valid: false,
          error: 'No active enrollment found. Please complete onboarding first.',
          currentRole: 'student',
          currentCourseId: '',
          currentCourseName: '',
          currentEnrollmentId: '',
        }
      }

      if (enrollment.course_id === newCourseId) {
        return {
          valid: false,
          error: 'You are already enrolled in this course.',
          currentRole: enrollment.role as CourseChangeRole,
          currentCourseId: enrollment.course_id,
          currentCourseName: (enrollment as any).courses?.name || '',
          currentEnrollmentId: enrollment.id,
        }
      }

      // Confirm new course exists
      const { data: newCourse, error: courseErr } = await supabase
        .from('courses')
        .select('id, name')
        .eq('id', newCourseId)
        .single()

      if (courseErr || !newCourse) {
        return {
          valid: false,
          error: 'Selected course not found.',
          currentRole: enrollment.role as CourseChangeRole,
          currentCourseId: enrollment.course_id,
          currentCourseName: (enrollment as any).courses?.name || '',
          currentEnrollmentId: enrollment.id,
        }
      }

      return {
        valid: true,
        currentRole: enrollment.role as CourseChangeRole,
        currentCourseId: enrollment.course_id,
        currentCourseName: (enrollment as any).courses?.name || '',
        currentEnrollmentId: enrollment.id,
      }
    } catch (error) {
      console.error('[CourseChange] validateCourseChange error:', error)
      return {
        valid: false,
        error: 'Validation failed. Please try again.',
        currentRole: 'student',
        currentCourseId: '',
        currentCourseName: '',
        currentEnrollmentId: '',
      }
    }
  }

  // ── Step 2: Execute ───────────────────────────────────────────────────────

  /**
   * Execute a course change for a normal student.
   * Safe — uses soft archival, never hard deletes.
   * Uses concurrency protection to prevent duplicate operations.
   */
  static async executeStudentCourseChange(
    userId: string,
    newCourseId: string,
    newJoiningYear: number
  ): Promise<{ success: boolean; error?: string | undefined }> {
    return withConcurrencyLock('course_change', userId, async (lockId) => {
      try {
        // Fetch required data before touching anything
        const { data: currentEnrollment } = await supabase
          .from('enrollments')
          .select('id, course_id, joining_year, role, courses!enrollments_course_id_fkey(name)')
          .eq('user_id', userId)
          .eq('is_active', true)
          .maybeSingle()

        if (!currentEnrollment) {
          return { success: false, error: 'No active enrollment found.' }
        }

        const { data: newCourse } = await supabase
          .from('courses')
          .select('id, name, code')
          .eq('id', newCourseId)
          .single()

        if (!newCourse) {
          return { success: false, error: 'Target course not found.' }
        }

        const meta: CourseChangeMeta = {
          oldCourseId: currentEnrollment.course_id,
          oldCourseName: (currentEnrollment as any).courses?.name || '',
          newCourseId,
          newCourseName: newCourse.name,
          oldRole: currentEnrollment.role as CourseChangeRole,
          oldJoiningYear: currentEnrollment.joining_year,
        }

        // ── 1. Soft-end the current enrollment ──
        const { error: endErr } = await supabase
          .from('enrollments')
          .update({
            is_active: false,
            ended_at: new Date().toISOString(),
            ended_reason: 'course_change',
          })
          .eq('id', currentEnrollment.id)

        if (endErr) throw endErr

        // ── 2. Archive the academic info ──
        await this._archiveAcademicInfo(userId)

        // ── 3. Deactivate group assignments + log history ──
        await this._deactivateGroupAssignments(userId, 'course_change')

        // ── 4. Create new enrollment (student role) ──
        const { error: enrollErr } = await supabase
          .from('enrollments')
          .insert({
            user_id: userId,
            course_id: newCourseId,
            joining_year: newJoiningYear,
            role: 'student',
            is_active: true,
          })

        if (enrollErr) throw enrollErr

        // ── 5. Create blank academic info for new course ──
        // current_period_id is NULL — user must complete academic setup
        const { error: infoErr } = await supabase
          .from('student_academic_info')
          .insert({
            user_id: userId,
            course_id: newCourseId,
            course_code: newCourse.code || '',
            course_name: newCourse.name,
            joining_year: newJoiningYear,
            current_year: 1,
            current_period_id: null,
            group_name: 'General Class',
            is_archived: false,
          })

        if (infoErr) throw infoErr

        // ── 6. Audit log ──
        await this._logAuditEvent(userId, 'course_change', {
          ...meta,
          new_role: 'student',
          files_preserved: true,
          lock_id: lockId,
        })

        return { success: true }
      } catch (error: any) {
        console.error('[CourseChange] executeStudentCourseChange error:', error)
        return { success: false, error: error?.message || 'Course change failed.' }
      }
    })
  }

  /**
   * Execute a course change for a class rep.
   * Same as student but also downgrades global role in users table.
   * Uses concurrency protection to prevent duplicate operations.
   */
  static async executeClassRepCourseChange(
    userId: string,
    newCourseId: string,
    newJoiningYear: number
  ): Promise<{ success: boolean; error?: string | undefined }> {
    return withConcurrencyLock('course_change', userId, async (lockId) => {
      // Run the same base flow
      const result = await this.executeStudentCourseChange(userId, newCourseId, newJoiningYear)
      if (!result.success) return result

      try {
        // ── Extra: Downgrade global role in users table ──
        const { error: roleErr } = await supabase
          .from('users')
          .update({ role: 'student', updated_at: new Date().toISOString() })
          .eq('id', userId)

        if (roleErr) throw roleErr

        // ── Extra: Audit log for role downgrade ──
        await this._logAuditEvent(userId, 'role_downgrade_course_change', {
          from_role: 'class_rep',
          to_role: 'student',
          new_course_id: newCourseId,
          context: 'class_rep changed course — downgraded globally to student',
          lock_id: lockId,
        })

        return { success: true }
      } catch (error: any) {
        console.error('[CourseChange] executeClassRepCourseChange role-downgrade error:', error)
        // The enrollment/archival already happened — flag this to the user
        return {
          success: false,
          error: 'Course was changed but role downgrade failed. Contact support.',
        }
      }
    })
  }

  // ── Internals ────────────────────────────────────────────────────────────

  private static async _archiveAcademicInfo(userId: string): Promise<void> {
    const { error } = await supabase
      .from('student_academic_info')
      .update({
        is_archived: true,
        archived_at: new Date().toISOString(),
        archived_reason: 'course_change',
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('is_archived', false)

    if (error) {
      console.error('[CourseChange] _archiveAcademicInfo error:', error)
      // Non-fatal — continue
    }
  }

  private static async _deactivateGroupAssignments(
    userId: string,
    reason: string
  ): Promise<void> {
    // Get active assignments first for history logging
    const { data: active } = await supabase
      .from('student_group_assignments')
      .select('id, group_id')
      .eq('student_id', userId)
      .eq('is_active', true)

    if (!active || active.length === 0) return

    // Deactivate all
    const { error } = await supabase
      .from('student_group_assignments')
      .update({ is_active: false })
      .eq('student_id', userId)
      .eq('is_active', true)

    if (error) {
      console.error('[CourseChange] _deactivateGroupAssignments error:', error)
      return
    }

    // Log each to history
    const historyRows = active.map((a: any) => ({
      student_id: userId,
      group_id: a.group_id,
      action: 'unassigned',
      previous_group_id: a.group_id,
      reason,
      performed_by: userId,
    }))

    await supabase.from('group_enrollment_history').insert(historyRows)
  }

  private static async _logAuditEvent(
    userId: string,
    action: string,
    meta: Record<string, any>
  ): Promise<void> {
    const { error } = await supabase.from('audit_logs').insert({
      user_id: userId,
      action,
      table_name: 'enrollments',
      new_values: meta,
    })

    if (error) {
      // Audit failures are non-fatal but should be visible in logs
      console.error('[CourseChange] _logAuditEvent error:', error)
    }
  }

  // ── Utility ───────────────────────────────────────────────────────────────

  /**
   * Get the current active enrollment for a user.
   * Use this instead of raw DB calls to ensure consistent filtering.
   */
  static async getActiveEnrollment(userId: string) {
    const { data, error } = await supabase
      .from('enrollments')
      .select('id, course_id, joining_year, role, enrolled_at, courses!enrollments_course_id_fkey(name, code)')
      .eq('user_id', userId)
      .eq('is_active', true)
      .maybeSingle()

    if (error) {
      console.error('[CourseChange] getActiveEnrollment error:', error)
      return null
    }
    return data
  }

  /**
   * Get the active (non-archived) academic info for a user.
   */
  static async getActiveAcademicInfo(userId: string) {
    const { data, error } = await supabase
      .from('student_academic_info')
      .select(`
        id,
        user_id,
        course_id,
        course_code,
        course_name,
        joining_year,
        current_year,
        current_period_id,
        group_name,
        is_archived,
        created_at,
        updated_at
      `)
      .eq('user_id', userId)
      .eq('is_archived', false)
      .maybeSingle()

    if (error) {
      console.error('[CourseChange] getActiveAcademicInfo error:', error)
      return null
    }
    return data
  }
}

export default CourseChangeService
