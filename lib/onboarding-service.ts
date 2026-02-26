// Onboarding Service
// Handles user onboarding status and flow management

import { createClient } from '@supabase/supabase-js'
import { supabase } from './supabase-client'

// Create a non-typed supabase client to avoid type recursion issues
const supabaseUntyped = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://your-project.supabase.co',
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'your-anon-key'
)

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
  currentPeriod: string
  selectedAcademicYear: string
  selectedGroup?: string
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
        console.error('Error getting user from auth:', authError)
        // Return default status if user not authenticated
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

      // Check academic information
      const { data: academicData, error: academicError } = await supabaseUntyped
        .from('student_academic_info')
        .select('joining_year, current_year, current_period, selected_academic_year, selected_group, course_id')
        .eq('user_id', userId)
        .maybeSingle()

      if (academicError && academicError.code !== 'PGRST116') {
        console.error('Error checking academic info:', academicError)
      }

      // Determine onboarding status
      const hasProfile = !!user // User exists in Supabase Auth
      const hasAcademicInfo = !!academicData
      const hasCourse = !!academicData?.course_id
      const hasGroup = !!academicData?.selected_group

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
          role: user.user_metadata?.role || 'student',
          bio: user.user_metadata?.bio
        } : null,
        academicInfo: (academicData as any) ? {
          joiningYear: (academicData as any).joining_year || new Date().getFullYear(),
          currentYear: (academicData as any).current_year || new Date().getFullYear(),
          currentPeriod: (academicData as any).current_period || 'Semester 1',
          selectedAcademicYear: (academicData as any).selected_academic_year || new Date().getFullYear().toString(),
          selectedGroup: (academicData as any).selected_group || undefined,
          course: {
            id: (academicData as any).course_id || 'default-course',
            name: 'Information Systems',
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
