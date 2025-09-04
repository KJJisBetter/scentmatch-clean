/**
 * Database Health Monitoring Utilities
 * Provides health checks and connection monitoring for Supabase
 */

import { createClient } from './client'
import type { SupabaseClient } from './client'

/**
 * Health check result interface
 */
export interface HealthCheckResult {
  status: 'healthy' | 'unhealthy' | 'degraded'
  timestamp: string
  latency: number
  checks: {
    connection: boolean
    extensions: boolean
    pgvector: boolean
  }
  errors?: string[]
}

/**
 * Database health monitoring class
 */
export class DatabaseHealth {
  private client: SupabaseClient

  constructor(client?: SupabaseClient) {
    this.client = client || createClient()
  }

  /**
   * Perform comprehensive health check
   */
  async healthCheck(): Promise<HealthCheckResult> {
    const startTime = Date.now()
    const timestamp = new Date().toISOString()
    const errors: string[] = []
    const checks = {
      connection: false,
      extensions: false,
      pgvector: false
    }

    try {
      // Test basic connection
      const { error: connectionError } = await this.client
        .from('_health_check_table')
        .select('*')
        .limit(1)

      // We expect table not found, but connection should work
      if (connectionError && (connectionError.code === 'PGRST205' || connectionError.code === '42P01')) {
        checks.connection = true
      } else if (!connectionError) {
        checks.connection = true
      } else {
        errors.push(`Connection failed: ${connectionError.message}`)
      }

      // Check extensions
      try {
        const { data: extensions } = await this.client
          .from('pg_extension')
          .select('extname')
          .limit(5)

        checks.extensions = Boolean(extensions)
      } catch (extError) {
        errors.push(`Extensions check failed: ${extError}`)
      }

      // Check pgvector specifically
      try {
        const { data: pgvector } = await this.client
          .from('pg_extension')
          .select('extname')
          .eq('extname', 'vector')
          .single()

        checks.pgvector = Boolean(pgvector)
      } catch (vectorError) {
        // pgvector not installed is not an error, just note it
      }

    } catch (generalError) {
      errors.push(`General health check failed: ${generalError}`)
    }

    const latency = Date.now() - startTime

    // Determine overall status
    let status: 'healthy' | 'unhealthy' | 'degraded' = 'healthy'
    
    if (!checks.connection) {
      status = 'unhealthy'
    } else if (errors.length > 0) {
      status = 'degraded'
    }

    return {
      status,
      timestamp,
      latency,
      checks,
      errors: errors.length > 0 ? errors : undefined
    }
  }

  /**
   * Quick connection test
   */
  async quickCheck(): Promise<boolean> {
    try {
      const { error } = await this.client
        .from('_quick_check')
        .select('*')
        .limit(1)

      // Table not found means connection is working
      return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01'))
    } catch {
      return false
    }
  }

  /**
   * Test connection pool under load
   */
  async connectionPoolTest(concurrency: number = 10): Promise<{
    success: boolean
    totalRequests: number
    successfulRequests: number
    averageLatency: number
    errors: string[]
  }> {
    const requests = Array.from({ length: concurrency }, async (_, i) => {
      const startTime = Date.now()
      
      try {
        const { error } = await this.client
          .from(`_pool_test_${i}`)
          .select('*')
          .limit(1)

        const latency = Date.now() - startTime
        
        // Expect table not found, connection should work
        if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
          return { success: true, latency, error: null }
        } else {
          return { success: false, latency, error: error?.message || 'Unknown error' }
        }
      } catch (reqError) {
        const latency = Date.now() - startTime
        return { success: false, latency, error: String(reqError) }
      }
    })

    const results = await Promise.allSettled(requests)
    
    const successful = results.filter(r => r.status === 'fulfilled' && r.value.success)
    const failed = results.filter(r => r.status === 'rejected' || (r.status === 'fulfilled' && !r.value.success))
    
    const latencies = results
      .filter((r): r is PromiseFulfilledResult<{ success: boolean; latency: number; error: string | null }> => 
        r.status === 'fulfilled'
      )
      .map(r => r.value.latency)

    const averageLatency = latencies.length > 0 
      ? latencies.reduce((sum, lat) => sum + lat, 0) / latencies.length 
      : 0

    const errors = failed.map(r => {
      if (r.status === 'rejected') {
        return r.reason
      } else if (r.status === 'fulfilled') {
        return r.value.error || 'Unknown error'
      }
      return 'Failed request'
    })

    return {
      success: successful.length === concurrency,
      totalRequests: concurrency,
      successfulRequests: successful.length,
      averageLatency,
      errors
    }
  }

  /**
   * Monitor database over time
   */
  async monitorHealth(
    intervalMs: number = 30000,
    callback: (result: HealthCheckResult) => void
  ): Promise<() => void> {
    const interval = setInterval(async () => {
      try {
        const health = await this.healthCheck()
        callback(health)
      } catch (error) {
        callback({
          status: 'unhealthy',
          timestamp: new Date().toISOString(),
          latency: 0,
          checks: { connection: false, extensions: false, pgvector: false },
          errors: [String(error)]
        })
      }
    }, intervalMs)

    // Return cleanup function
    return () => clearInterval(interval)
  }
}