/**
 * Concurrency Utils
 * 
 * Utilities for handling concurrent operations safely,
 * particularly for course changes and other critical operations.
 */

interface PendingOperation {
  id: string
  type: 'course_change' | 'role_update' | 'academic_update'
  userId: string
  startTime: number
  lockKey: string
}

class ConcurrencyManager {
  private static instance: ConcurrencyManager
  private pendingOperations = new Map<string, PendingOperation>()
  private readonly OPERATION_TIMEOUT = 5 * 60 * 1000 // 5 minutes

  static getInstance(): ConcurrencyManager {
    if (!ConcurrencyManager.instance) {
      ConcurrencyManager.instance = new ConcurrencyManager()
    }
    return ConcurrencyManager.instance
  }

  /**
   * Try to acquire a lock for a specific operation type and user
   */
  async acquireLock(
    type: PendingOperation['type'],
    userId: string,
    timeout: number = 30000 // 30 seconds default timeout
  ): Promise<{ success: boolean; lockId?: string; existingOperation?: PendingOperation }> {
    const lockKey = `${type}:${userId}`
    
    // Check if there's already a pending operation
    const existing = this.pendingOperations.get(lockKey)
    
    if (existing) {
      const now = Date.now()
      const elapsed = now - existing.startTime
      
      // If operation is stuck (timeout), clean it up
      if (elapsed > this.OPERATION_TIMEOUT) {
        console.warn(`[Concurrency] Cleaning up stale operation: ${lockKey}, elapsed: ${elapsed}ms`)
        this.pendingOperations.delete(lockKey)
      } else {
        // Operation is still valid
        return {
          success: false,
          existingOperation: existing
        }
      }
    }

    // Acquire new lock
    const lockId = `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    const operation: PendingOperation = {
      id: lockId,
      type,
      userId,
      startTime: Date.now(),
      lockKey
    }

    this.pendingOperations.set(lockKey, operation)

    // Set up automatic cleanup on timeout
    setTimeout(() => {
      const current = this.pendingOperations.get(lockKey)
      if (current && current.id === lockId) {
        console.warn(`[Concurrency] Operation timed out: ${lockKey}`)
        this.pendingOperations.delete(lockKey)
      }
    }, timeout)

    return { success: true, lockId }
  }

  /**
   * Release a lock
   */
  releaseLock(type: PendingOperation['type'], userId: string, lockId: string): boolean {
    const lockKey = `${type}:${userId}`
    const operation = this.pendingOperations.get(lockKey)
    
    if (operation && operation.id === lockId) {
      this.pendingOperations.delete(lockKey)
      console.log(`[Concurrency] Released lock: ${lockKey}`)
      return true
    }

    console.warn(`[Concurrency] Attempted to release non-existent or mismatched lock: ${lockKey}`)
    return false
  }

  /**
   * Check if user has a pending operation
   */
  hasPendingOperation(type: PendingOperation['type'], userId: string): boolean {
    const lockKey = `${type}:${userId}`
    return this.pendingOperations.has(lockKey)
  }

  /**
   * Get all pending operations for a user
   */
  getUserOperations(userId: string): PendingOperation[] {
    return Array.from(this.pendingOperations.values())
      .filter(op => op.userId === userId)
  }

  /**
   * Clean up stale operations
   */
  cleanupStaleOperations(): number {
    const now = Date.now()
    let cleaned = 0

    for (const [key, operation] of this.pendingOperations.entries()) {
      const elapsed = now - operation.startTime
      if (elapsed > this.OPERATION_TIMEOUT) {
        this.pendingOperations.delete(key)
        cleaned++
        console.warn(`[Concurrency] Cleaned up stale operation: ${key}, elapsed: ${elapsed}ms`)
      }
    }

    return cleaned
  }
}

// Export singleton instance
export const concurrencyManager = ConcurrencyManager.getInstance()

// Export convenience functions
export async function withConcurrencyLock<T>(
  type: PendingOperation['type'],
  userId: string,
  operation: (lockId: string) => Promise<T>,
  timeout?: number
): Promise<{ success: boolean; result?: T; error?: string }> {
  const lockResult = await concurrencyManager.acquireLock(type, userId, timeout)
  
  if (!lockResult.success) {
    return {
      success: false,
      error: `Operation already in progress: ${lockResult.existingOperation?.type}`
    }
  }

  try {
    const result = await operation(lockResult.lockId!)
    concurrencyManager.releaseLock(type, userId, lockResult.lockId!)
    return { success: true, result }
  } catch (error) {
    concurrencyManager.releaseLock(type, userId, lockResult.lockId!)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Operation failed'
    }
  }
}

// Periodic cleanup
setInterval(() => {
  concurrencyManager.cleanupStaleOperations()
}, 60000) // Every minute
