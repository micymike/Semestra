/**
 * Monitoring Service
 * 
 * Enhanced monitoring and analytics for course changes and other critical operations.
 * Provides metrics, alerts, and detailed audit trails.
 */

import { supabase } from './supabase-client'
import { CourseChangeAnalytics, OperationMetrics, SystemAlert } from './types'

class MonitoringService {
  private static instance: MonitoringService
  private metricsCache = new Map<string, OperationMetrics[]>()
  private readonly CACHE_TTL = 5 * 60 * 1000 // 5 minutes

  static getInstance(): MonitoringService {
    if (!MonitoringService.instance) {
      MonitoringService.instance = new MonitoringService()
    }
    return MonitoringService.instance
  }

  /**
   * Record an operation metric
   */
  async recordMetric(metric: Omit<OperationMetrics, 'timestamp'>): Promise<void> {
    const fullMetric: OperationMetrics = {
      ...metric,
      timestamp: new Date().toISOString(),
    }

    try {
      // Store in database for persistence
      const { error } = await supabase
        .from('operation_metrics')
        .insert({
          operation_type: fullMetric.operationType,
          user_id: fullMetric.userId,
          timestamp: fullMetric.timestamp,
          duration: fullMetric.duration,
          success: fullMetric.success,
          error_code: fullMetric.errorCode,
          metadata: fullMetric.metadata,
        })

      if (error) {
        console.error('[Monitoring] Failed to record metric:', error)
        return
      }

      // Update cache
      this.updateMetricsCache(fullMetric)
    } catch (error) {
      console.error('[Monitoring] Error recording metric:', error)
    } catch (error) {
      console.error('[Monitoring] Error recording metric:', error)
    }
  }

  /**
   * Create a system alert
   */
  async createAlert(alert: Omit<SystemAlert, 'id' | 'createdAt'>): Promise<string | null> {
    const fullAlert: SystemAlert = {
      ...alert,
      id: `alert_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      createdAt: new Date().toISOString(),
    }

    try {
      const { data, error } = await supabase
        .from('system_alerts')
        .insert(fullAlert)
        .select('id')
        .single()

      if (error) {
        console.error('[Monitoring] Failed to create alert:', error)
        return null
      }

      console.warn(`[Monitoring] Alert created: ${fullAlert.type} - ${fullAlert.message}`)
      return data.id
    } catch (error) {
      console.error('[Monitoring] Error creating alert:', error)
      return null
    }
  }

  /**
   * Get course change analytics
   */
  async getCourseChangeAnalytics(timeframe: '24h' | '7d' | '30d' = '7d'): Promise<CourseChangeAnalytics> {
    try {
      const now = new Date()
      const startTime = new Date()

      // Set timeframe
      switch (timeframe) {
        case '24h':
          startTime.setHours(now.getHours() - 24)
          break
        case '7d':
          startTime.setDate(now.getDate() - 7)
          break
        case '30d':
          startTime.setDate(now.getDate() - 30)
          break
      }

      const { data, error } = await supabase
        .from('operation_metrics')
        .select('*')
        .eq('operation_type', 'course_change')
        .gte('timestamp', startTime.toISOString())
        .order('timestamp', { ascending: false })

      if (error) throw error

      const metrics = data || []
      const successful = metrics.filter(m => m.success)
      const failed = metrics.filter(m => !success)

      // Calculate analytics
      const analytics: CourseChangeAnalytics = {
        totalChanges: metrics.length,
        successfulChanges: successful.length,
        failedChanges: failed.length,
        averageDuration: successful.length > 0 
          ? successful.reduce((sum, m) => sum + (m.duration || 0), 0) / successful.length 
          : 0,
        changesByRole: {},
        changesByTimeOfDay: {},
        recentFailures: failed.slice(0, 10).map(f => ({
          timestamp: f.timestamp,
          error: f.error_code || 'unknown',
          userId: f.user_id,
        })),
      }

      // Group by role (from metadata)
      successful.forEach(m => {
        const role = m.metadata?.oldRole || 'unknown'
        analytics.changesByRole[role] = (analytics.changesByRole[role] || 0) + 1
      })

      // Group by time of day
      successful.forEach(m => {
        const hour = new Date(m.timestamp).getHours().toString()
        analytics.changesByTimeOfDay[hour] = (analytics.changesByTimeOfDay[hour] || 0) + 1
      })

      return analytics
    } catch (error) {
      console.error('[Monitoring] Error getting analytics:', error)
      return {
        totalChanges: 0,
        successfulChanges: 0,
        failedChanges: 0,
        averageDuration: 0,
        changesByRole: {},
        changesByTimeOfDay: {},
        recentFailures: [],
      }
    }
  }

  /**
   * Check for unusual patterns and create alerts if needed
   */
  async detectAnomalies(): Promise<void> {
    try {
      const analytics = await this.getCourseChangeAnalytics('24h')
      
      // High failure rate alert
      if (analytics.totalChanges >= 10) {
        const failureRate = analytics.failedChanges / analytics.totalChanges
        if (failureRate > 0.3) { // >30% failure rate
          await this.createAlert({
            type: 'warning',
            severity: 'high',
            category: 'course_change',
            message: `High course change failure rate: ${(failureRate * 100).toFixed(1)}%`,
            metadata: {
              failureRate,
              totalChanges: analytics.totalChanges,
              timeframe: '24h',
            },
          })
        }
      }

      // Concurrent operations alert
      const recentConcurrent = analytics.recentFailures.filter(f => 
        f.error.includes('already in progress')
      )
      
      if (recentConcurrent.length >= 5) {
        await this.createAlert({
          type: 'warning',
          severity: 'medium',
          category: 'concurrency',
          message: 'Multiple concurrent course change attempts detected',
          metadata: {
            concurrentAttempts: recentConcurrent.length,
            timeframe: '24h',
          },
        })
      }

      // Performance alert
      if (analytics.averageDuration > 30000) { // >30 seconds
        await this.createAlert({
          type: 'warning',
          severity: 'medium',
          category: 'performance',
          message: `Course change operations are slow: ${(analytics.averageDuration / 1000).toFixed(1)}s average`,
          metadata: {
            averageDuration: analytics.averageDuration,
            timeframe: '24h',
          },
        })
      }
    } catch (error) {
      console.error('[Monitoring] Error detecting anomalies:', error)
    }
  }

  /**
   * Get active alerts for dashboard
   */
  async getActiveAlerts(): Promise<SystemAlert[]> {
    try {
      const { data, error } = await supabase
        .from('system_alerts')
        .select('*')
        .is('resolved_at', null)
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) throw error
      return data || []
    } catch (error) {
      console.error('[Monitoring] Error getting alerts:', error)
      return []
    }
  }

  /**
   * Resolve an alert
   */
  async resolveAlert(alertId: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('system_alerts')
        .update({ resolved_at: new Date().toISOString() })
        .eq('id', alertId)

      if (error) {
        console.error('[Monitoring] Error resolving alert:', error)
        return false
      }

      console.log(`[Monitoring] Alert resolved: ${alertId}`)
      return true
    } catch (error) {
      console.error('[Monitoring] Error resolving alert:', error)
      return false
    }
  }

  /**
   * Update metrics cache
   */
  private updateMetricsCache(metric: OperationMetrics): void {
    const key = `${metric.operationType}:${metric.userId}`
    const cached = this.metricsCache.get(key) || []
    
    cached.push(metric)
    
    // Keep only recent metrics in cache
    const recent = cached
      .filter(m => Date.now() - new Date(m.timestamp).getTime() < this.CACHE_TTL)
      .slice(-100) // Keep last 100

    this.metricsCache.set(key, recent)
  }

  /**
   * Get cached metrics for a user
   */
  getCachedMetrics(operationType: OperationMetrics['operationType'], userId: string): OperationMetrics[] {
    const key = `${operationType}:${userId}`
    return this.metricsCache.get(key) || []
  }
}

// Export singleton instance
export const monitoringService = MonitoringService.getInstance()

// Export convenience functions
export const recordOperationMetric = (metric: Omit<OperationMetrics, 'timestamp'>) => 
  monitoringService.recordMetric(metric)

export const createSystemAlert = (alert: Omit<SystemAlert, 'id' | 'createdAt'>) => 
  monitoringService.createAlert(alert)

export const detectAnomalies = () => 
  monitoringService.detectAnomalies()

// Run anomaly detection periodically
setInterval(() => {
  detectAnomalies()
}, 10 * 60 * 1000) // Every 10 minutes
