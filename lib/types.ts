/**
 * Common type definitions for the application
 */

export interface OperationMetrics {
  operationType: 'course_change' | 'role_update' | 'academic_update' | 'file_upload' | 'content_access'
  userId: string
  timestamp: string
  duration?: number
  success: boolean
  errorCode?: string
  metadata?: Record<string, any>
}

export interface SystemAlert {
  id: string
  type: 'error' | 'warning' | 'info'
  severity: 'low' | 'medium' | 'high' | 'critical'
  category: 'course_change' | 'concurrency' | 'data_integrity' | 'performance'
  message: string
  userId?: string
  metadata?: Record<string, any>
  createdAt: string
  resolvedAt?: string
}

export interface CourseChangeAnalytics {
  totalChanges: number
  successfulChanges: number
  failedChanges: number
  averageDuration: number
  changesByRole: Record<string, number>
  changesByTimeOfDay: Record<string, number>
  recentFailures: Array<{
    timestamp: string
    error: string
    userId: string
  }>
}

export interface PendingOperation {
  id: string
  type: 'course_change' | 'role_update' | 'academic_update'
  userId: string
  startTime: number
  lockKey: string
}
