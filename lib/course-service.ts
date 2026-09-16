// Course Service
// Manages course selection and user enrollments

import { supabase, SupabaseHelper } from './supabase-client'

export interface Course {
  id: string
  name: string
  faculty: string
  department: string
  code?: string
  description?: string
  duration?: number // in years
}

export interface EnrolledUnit {
  id: string
  name: string
  code: string
  semester: string
  isCurrent: boolean
  lecturer?: string
  enrollmentRole: string
}

export class CourseService {
  /**
   * Get user's enrolled units with course information
   */
  static async getUserEnrolledUnits(): Promise<EnrolledUnit[]> {
    try {
      const user = await SupabaseHelper.getCurrentUser()
      if (!user) return []

      const { data, error } = await supabase
        .from('unit_enrollments')
        .select(`
          unit_id,
          role,
          units (
            id,
            name,
            code,
            description,
            semester (
              id,
              name,
              is_current,
              academic_year (
                year,
                cohorts (
                  name,
                  department (
                    name,
                    faculty (
                      name
                    )
                  )
                )
              )
            ),
            lecturer:users (
              full_name
            )
          )
        `)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

      if (error) throw error

      return data?.map((enrollment: any) => ({
        id: enrollment.units.id,
        name: enrollment.units.name,
        code: enrollment.units.code,
        semester: enrollment.units.semester.name,
        isCurrent: enrollment.units.semester.is_current,
        lecturer: enrollment.units.lecturer?.full_name,
        enrollmentRole: enrollment.role
      })) || []
    } catch (error) {
      console.error('Get enrolled units error:', error)
      return []
    }
  }

  /**
   * Get primary course for user based on enrollments
   */
  static async getPrimaryCourse(): Promise<Course | null> {
    try {
      const enrolledUnits = await this.getUserEnrolledUnits()
      
      if (enrolledUnits.length === 0) return null

      // Get the most recent current semester unit
      const currentUnit = enrolledUnits.find(unit => unit.isCurrent) || enrolledUnits[0]
      
      if (!currentUnit) return null

      // Extract course information from the unit
      const { data: unitDetails } = await supabase
        .from('units')
        .select(`
          id,
          name,
          code,
          description,
          semester (
            name,
            academic_year (
              year,
              cohorts (
                name,
                department (
                  name,
                  faculty (
                    name
                  )
                )
              )
            )
          )
        `)
        .eq('id', currentUnit.id)
        .single()

      if (!unitDetails) return null

      const cohort = unitDetails.semester?.[0]?.academic_year?.[0]?.cohorts?.[0]
      const department = cohort?.department?.[0]
      const faculty = department?.faculty?.[0]

      return {
        id: unitDetails.id,
        name: unitDetails.name,
        faculty: faculty?.name || 'Unknown Faculty',
        department: department?.name || 'Unknown Department',
        code: unitDetails.code,
        description: unitDetails.description
      }
    } catch (error) {
      console.error('Get primary course error:', error)
      return null
    }
  }

  /**
   * Get available courses for user to join
   */
  static async getAvailableCourses(): Promise<Course[]> {
    try {
      const user = await SupabaseHelper.getCurrentUser()
      if (!user) return []

      // Get current semester units that user is not enrolled in
      const { data: currentSemesterUnits } = await supabase
        .from('semesters')
        .select(`
          id,
          units (
            id,
            name,
            code,
            description,
            semester (
              name,
              academic_year (
                year,
                cohorts (
                  name,
                  department (
                    name,
                    faculty (
                      name
                    )
                  )
                )
              )
            )
          )
        `)
        .eq('is_current', true)

      if (!currentSemesterUnits) return []

      // Get user's current enrollments to filter out
      const userEnrollments = await this.getUserEnrolledUnits()
      const enrolledUnitIds = userEnrollments.map(u => u.id)

      const availableUnits = currentSemesterUnits
        .flatMap((semester: any) => semester.units || [])
        .filter((unit: any) => !enrolledUnitIds.includes(unit.id))

      return availableUnits.map((unit: any) => {
        const cohort = unit.semester?.academic_year?.cohorts?.[0]
        const department = cohort?.department
        const faculty = department?.faculty

        return {
          id: unit.id,
          name: unit.name,
          faculty: faculty?.name || 'Unknown Faculty',
          department: department?.name || 'Unknown Department',
          code: unit.code,
          description: unit.description
        }
      })
    } catch (error) {
      console.error('Get available courses error:', error)
      return []
    }
  }

  /**
   * Enroll user in a unit
   */
  static async enrollInUnit(unitId: string, inviteCode?: string): Promise<boolean> {
    try {
      const user = await SupabaseHelper.getCurrentUser()
      if (!user) throw new Error('User not authenticated')

      // Check if invite code is required and valid
      if (inviteCode) {
        const { data: invite, error: inviteError } = await supabase
          .from('invite_codes')
          .select('*')
          .eq('code', inviteCode)
          .eq('unit_id', unitId)
          .eq('is_active', true)
          .single()

        if (inviteError || !invite) {
          throw new Error('Invalid or expired invite code')
        }

        // Check if max uses reached
        if (invite.uses_count >= invite.max_uses) {
          throw new Error('Invite code has reached maximum uses')
        }

        // Increment usage count
        await supabase
          .from('invite_codes')
          .update({ uses_count: invite.uses_count + 1 })
          .eq('id', invite.id)
      }

      // Create enrollment
      const { error: enrollmentError } = await supabase
        .from('unit_enrollments')
        .insert({
          user_id: user.id,
          unit_id: unitId,
          role: 'STUDENT'
        })

      if (enrollmentError) {
        if (enrollmentError.code === '23505') { // Unique violation
          throw new Error('Already enrolled in this unit')
        }
        throw enrollmentError
      }

      return true
    } catch (error) {
      console.error('Enroll in unit error:', error)
      throw error
    }
  }

  /**
   * Unenroll user from a unit
   */
  static async unenrollFromUnit(unitId: string): Promise<boolean> {
    try {
      const user = await SupabaseHelper.getCurrentUser()
      if (!user) throw new Error('User not authenticated')

      const { error } = await supabase
        .from('unit_enrollments')
        .delete()
        .eq('user_id', user.id)
        .eq('unit_id', unitId)

      if (error) throw error
      return true
    } catch (error) {
      console.error('Unenroll from unit error:', error)
      throw error
    }
  }

  /**
   * Switch primary course
   */
  static async switchPrimaryCourse(unitId: string): Promise<Course | null> {
    try {
      // Get the new primary course details
      const { data: unit } = await supabase
        .from('units')
        .select(`
          id,
          name,
          code,
          description,
          semester (
            name,
            academic_year (
              year,
              cohorts (
                name,
                department (
                  name,
                  faculty (
                    name
                  )
                )
              )
            )
          )
        `)
        .eq('id', unitId)
        .single()

      if (!unit) return null

      const cohort = unit.semester?.[0]?.academic_year?.[0]?.cohorts?.[0]
      const department = cohort?.department?.[0]
      const faculty = department?.faculty?.[0]

      const course: Course = {
        id: unit.id,
        name: unit.name,
        faculty: faculty?.name || 'Unknown Faculty',
        department: department?.name || 'Unknown Department',
        code: unit.code,
        description: unit.description
      }

      return course
    } catch (error) {
      console.error('Switch primary course error:', error)
      return null
    }
  }

  /**
   * Subscribe to enrollment changes
   */
  static subscribeToEnrollments(userId: string, callback: () => void) {
    return supabase
      .channel('enrollment-changes')
      .on('postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'unit_enrollments',
          filter: `user_id=eq.${userId}`
        },
        callback
      )
      .subscribe()
  }
}

export default CourseService
