// Onboarding Service
// Handles user onboarding status and flow management

import { supabase } from './supabase-client'

// Use the shared authenticated client cast to any to avoid type recursion issues.
// DO NOT use a separate createClient() here — a new client has no session,
// so auth.uid() returns null and all RLS-protected reads fail silently.
const db = supabase as any

export interface OnboardingStatus {
  hasCompletedOnboarding: boolean
  currentStep: OnboardingStep
  completedSteps: OnboardingStep[]
  userProfile: UserProfile | null
  academicInfo: AcademicInfo | null
}

export interface UserProfile {
  id: string
  fullName: string
  email: string
  role: 'student' | 'lecturer' | 'admin'
  bio?: string
}

export interface AcademicInfo {
  joiningYear: number
  currentYear: number
  currentPeriodId?: string
  currentPeriod: string
  selectedAcademicYear: string
  groupName?: string
  course: {
    id: string
    name: string
    duration: number
  }
}

export enum OnboardingStep {
  WELCOME = 'welcome',
  PROFILE_SETUP = 'profile_setup',
  COURSE_SELECTION = 'course_selection',
  ACADEMIC_INFO = 'academic_info',
  GROUP_SELECTION = 'group_selection',
  COMPLETE = 'complete'
}

export class OnboardingService {
  /**
   * Check if user has completed onboarding
   */
  static async checkOnboardingStatus(userId: string): Promise<OnboardingStatus> {
    try {
      // Get current authenticated user from Supabase Auth
      const { data: { user }, error: authError } = await supabase.auth.getUser()

      if (authError || !user) {
        // Detect a stale/orphaned JWT — the token exists on-device but the
        // corresponding auth.users row was deleted (e.g. account recreated).
        // Force sign-out so the stale session is cleared and the user lands on login.
        if (
          authError?.message?.includes('User from sub claim in JWT does not exist') ||
          authError?.status === 403
        ) {
          console.warn('[Onboarding] Stale JWT detected — forcing sign-out to clear session.')
          await supabase.auth.signOut()
        } else {
          console.error('Error getting user from auth:', authError)
        }
        return {
          hasCompletedOnboarding: false,
          currentStep: OnboardingStep.WELCOME,
          completedSteps: [],
          userProfile: null,
          academicInfo: null
        }
      }

      // Verify the authenticated user matches the requested userId
      if (user.id !== userId) {
        console.error('User ID mismatch: authenticated user does not match requested user')
        return {
          hasCompletedOnboarding: false,
          currentStep: OnboardingStep.WELCOME,
          completedSteps: [],
          userProfile: null,
          academicInfo: null
        }
      }

      // Check enrollment first — an enrollment row is the simplest proof onboarding finished
      // Filter to ACTIVE enrollment only (is_active = true) to exclude course-change history rows
      const { data: enrollmentData } = await db
        .from('enrollments')
        .select('course_id, role, joining_year')
        .eq('user_id', userId)
        .eq('is_active', true)
        .maybeSingle()

      // Check academic information
      // Filter to non-archived rows (is_archived = false) to exclude course-change history
      const { data: academicData, error: academicError } = await db
        .from('student_academic_info')
        .select(`
          joining_year, 
          current_year, 
          current_period_id, 
          group_name, 
          course_id, 
          course_name,
          courses (
            name
          ),
          current_period:academic_periods!current_period_id (
            name
          )
        `)
        .eq('user_id', userId)
        .eq('is_archived', false)
        .maybeSingle()

      if (academicError && academicError.code !== 'PGRST116') {
        console.error('Error checking academic info:', academicError)
      }

      // Determine onboarding status
      const hasProfile = !!user // User exists in Supabase Auth
      const hasAcademicInfo = !!academicData
      const hasCourse = !!academicData?.course_id || !!enrollmentData?.course_id
      // An enrollment row is the strongest signal that the user finished onboarding.
      // Fall back to checking group_name only if no enrollment exists.
      const hasGroup = !!enrollmentData || !!academicData?.group_name

      const completedSteps: OnboardingStep[] = []
      let currentStep = OnboardingStep.WELCOME

      if (hasProfile) {
        completedSteps.push(OnboardingStep.PROFILE_SETUP)
      }
      if (hasCourse) {
        completedSteps.push(OnboardingStep.COURSE_SELECTION)
      }
      if (hasAcademicInfo) {
        completedSteps.push(OnboardingStep.ACADEMIC_INFO)
      }
      if (hasGroup) {
        completedSteps.push(OnboardingStep.GROUP_SELECTION)
      }

      // Determine current step
      if (!hasProfile) {
        currentStep = OnboardingStep.PROFILE_SETUP
      } else if (!hasCourse) {
        currentStep = OnboardingStep.COURSE_SELECTION
      } else if (!hasAcademicInfo) {
        currentStep = OnboardingStep.ACADEMIC_INFO
      } else if (!hasGroup) {
        currentStep = OnboardingStep.GROUP_SELECTION
      } else {
        currentStep = OnboardingStep.COMPLETE
      }

      const hasCompletedOnboarding = currentStep === OnboardingStep.COMPLETE

      return {
        hasCompletedOnboarding,
        currentStep,
        completedSteps,
        userProfile: user ? {
          id: user.id,
          fullName: user.user_metadata?.full_name || user.email?.split('@')[0] || '',
          email: user.email || '',
          role: (enrollmentData?.role as any) || user.user_metadata?.role || 'student',
          bio: user.user_metadata?.bio
        } : null,
        academicInfo: (academicData as any) ? {
          joiningYear: (academicData as any).joining_year || new Date().getFullYear(),
          currentYear: (academicData as any).current_year || new Date().getFullYear(),
          currentPeriodId: (academicData as any).current_period_id,
          currentPeriod: (academicData as any).current_period?.name || 'Semester 1',
          selectedAcademicYear: (academicData as any).selected_academic_year || (academicData as any).joining_year?.toString() || new Date().getFullYear().toString(),
          groupName: (academicData as any).group_name || undefined,
          course: {
            id: (academicData as any).course_id || 'default-course',
            name: (academicData as any).courses?.name || (academicData as any).course_name || '',
            duration: 4
          }
        } : null
      }
    } catch (error) {
      console.error('Error checking onboarding status:', error)
      return {
        hasCompletedOnboarding: false,
        currentStep: OnboardingStep.WELCOME,
        completedSteps: [],
        userProfile: null,
        academicInfo: null
      }
    }
  }

  /**
   * Create or update user profile in Supabase Auth metadata
   */
  static async saveUserProfile(userId: string, profile: Partial<UserProfile>): Promise<boolean> {
    try {
      // Get current authenticated user to verify
      const { data: { user }, error: authError } = await supabase.auth.getUser()

      if (authError || !user) {
        console.error('Error getting authenticated user:', authError)
        return false
      }

      // Verify the authenticated user matches the requested userId
      if (user.id !== userId) {
        console.error('User ID mismatch: cannot update different user profile')
        return false
      }

      // Update user metadata
      const { error } = await supabase.auth.updateUser({
        data: {
          user_metadata: {
            ...user.user_metadata,
            full_name: profile.fullName,
            role: profile.role || 'student',
            bio: profile.bio,
          }
        }
      })

      if (error) {
        console.error('Error saving user profile:', error)
        return false
      }

      return true
    } catch (error) {
      console.error('Error saving user profile:', error)
      return false
    }
  }

  /**
   * Mark onboarding step as completed
   */
  static async completeOnboardingStep(
    userId: string,
    step: OnboardingStep
  ): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('onboarding_progress')
        .upsert({
          user_id: userId,
          step,
          completed_at: new Date().toISOString()
        }, {
          onConflict: 'user_id,step' // Specify the columns to use for conflict resolution
        })

      if (error) {
        console.error('Error completing onboarding step:', error)
        return false
      }

      return true
    } catch (error) {
      console.error('Error completing onboarding step:', error)
      return false
    }
  }

  /**
   * Get next onboarding step
   */
  static getNextStep(currentStep: OnboardingStep): OnboardingStep {
    const stepOrder = [
      OnboardingStep.WELCOME,
      OnboardingStep.PROFILE_SETUP,
      OnboardingStep.COURSE_SELECTION,
      OnboardingStep.ACADEMIC_INFO,
      OnboardingStep.GROUP_SELECTION,
      OnboardingStep.COMPLETE
    ]

    const currentIndex = stepOrder.indexOf(currentStep)
    return stepOrder[Math.min(currentIndex + 1, stepOrder.length - 1)]
  }

  /**
   * Get step progress percentage
   */
  static getProgressPercentage(completedSteps: OnboardingStep[]): number {
    const totalSteps = 4 // Welcome, Profile, Course, Academic, Group (excluding Complete)
    return Math.round((completedSteps.length / totalSteps) * 100)
  }

  /**
   * Reset onboarding (for testing or user request)
   */
  static async resetOnboarding(userId: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('onboarding_progress')
        .delete()
        .eq('user_id', userId)

      if (error) {
        console.error('Error resetting onboarding:', error)
        return false
      }

      return true
    } catch (error) {
      console.error('Error resetting onboarding:', error)
      return false
    }
  }

  /**
   * Skip onboarding step (for users who want to skip optional steps)
   */
  static async skipOnboardingStep(
    userId: string,
    step: OnboardingStep
  ): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('onboarding_progress')
        .upsert({
          user_id: userId,
          step,
          completed_at: new Date().toISOString(),
          skipped: true
        })

      if (error) {
        console.error('Error skipping onboarding step:', error)
        return false
      }

      return true
    } catch (error) {
      console.error('Error skipping onboarding step:', error)
      return false
    }
  }
}

export default OnboardingService
