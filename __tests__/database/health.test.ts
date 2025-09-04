/**
 * Database Health Monitoring Tests
 * Tests health check functionality and connection monitoring
 */

import { DatabaseHealth } from '../../lib/supabase/health'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

describe('Database Health Monitoring', () => {
  let supabase: ReturnType<typeof createClient>
  let healthMonitor: DatabaseHealth

  beforeAll(() => {
    supabase = createClient(supabaseUrl, supabaseKey)
    healthMonitor = new DatabaseHealth(supabase)
  })

  describe('Health Checks', () => {
    test('should perform comprehensive health check', async () => {
      const health = await healthMonitor.healthCheck()
      
      expect(health).toHaveProperty('status')
      expect(health).toHaveProperty('timestamp')
      expect(health).toHaveProperty('latency')
      expect(health).toHaveProperty('checks')
      
      expect(['healthy', 'unhealthy', 'degraded']).toContain(health.status)
      expect(typeof health.timestamp).toBe('string')
      expect(typeof health.latency).toBe('number')
      expect(health.latency).toBeGreaterThan(0)
      
      expect(health.checks).toHaveProperty('connection')
      expect(health.checks).toHaveProperty('extensions')
      expect(health.checks).toHaveProperty('pgvector')
      
      expect(typeof health.checks.connection).toBe('boolean')
      expect(typeof health.checks.extensions).toBe('boolean')
      expect(typeof health.checks.pgvector).toBe('boolean')
      
      // Connection should be working
      expect(health.checks.connection).toBe(true)
    }, 10000)

    test('should perform quick connection check', async () => {
      const isHealthy = await healthMonitor.quickCheck()
      
      expect(typeof isHealthy).toBe('boolean')
      // Should be true since database connection is working
      expect(isHealthy).toBe(true)
    })

    test('should validate health check timestamp format', async () => {
      const health = await healthMonitor.healthCheck()
      
      expect(health.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
      
      const timestamp = new Date(health.timestamp)
      expect(timestamp.getTime()).not.toBeNaN()
    })
  })

  describe('Connection Pool Testing', () => {
    test('should test connection pool with low concurrency', async () => {
      const result = await healthMonitor.connectionPoolTest(3)
      
      expect(result).toHaveProperty('success')
      expect(result).toHaveProperty('totalRequests')
      expect(result).toHaveProperty('successfulRequests')
      expect(result).toHaveProperty('averageLatency')
      expect(result).toHaveProperty('errors')
      
      expect(typeof result.success).toBe('boolean')
      expect(result.totalRequests).toBe(3)
      expect(result.successfulRequests).toBeGreaterThanOrEqual(0)
      expect(result.successfulRequests).toBeLessThanOrEqual(3)
      expect(typeof result.averageLatency).toBe('number')
      expect(Array.isArray(result.errors)).toBe(true)
      
      if (result.success) {
        expect(result.successfulRequests).toBe(3)
        expect(result.errors.length).toBe(0)
      } else {
        expect(result.errors.length).toBeGreaterThan(0)
      }
    }, 15000)

    test('should handle higher concurrency gracefully', async () => {
      const result = await healthMonitor.connectionPoolTest(10)
      
      expect(result.totalRequests).toBe(10)
      expect(result.successfulRequests).toBeGreaterThanOrEqual(0)
      expect(result.averageLatency).toBeGreaterThan(0)
      
      // Most requests should succeed with proper connection pooling
      expect(result.successfulRequests).toBeGreaterThan(5)
    }, 20000)
  })

  describe('Health Monitoring', () => {
    test('should create health monitoring function', async () => {
      const healthResults: any[] = []
      
      // Start monitoring
      const stopMonitoring = await healthMonitor.monitorHealth(1000, (result) => {
        healthResults.push(result)
      })
      
      // Wait for a couple of health checks
      await new Promise(resolve => setTimeout(resolve, 2500))
      
      // Stop monitoring
      stopMonitoring()
      
      expect(healthResults.length).toBeGreaterThanOrEqual(2)
      
      healthResults.forEach(result => {
        expect(result).toHaveProperty('status')
        expect(result).toHaveProperty('timestamp')
        expect(result).toHaveProperty('checks')
      })
    }, 10000)

    test('should handle monitoring errors gracefully', async () => {
      // Create health monitor with invalid client to test error handling
      const invalidClient = createClient('https://invalid.supabase.co', 'invalid-key')
      const invalidHealthMonitor = new DatabaseHealth(invalidClient)
      
      const healthResults: any[] = []
      
      const stopMonitoring = await invalidHealthMonitor.monitorHealth(500, (result) => {
        healthResults.push(result)
      })
      
      // Wait for a health check
      await new Promise(resolve => setTimeout(resolve, 1000))
      
      stopMonitoring()
      
      expect(healthResults.length).toBeGreaterThanOrEqual(1)
      
      const result = healthResults[0]
      expect(result.status).toBe('unhealthy')
      expect(result.checks.connection).toBe(false)
      expect(Array.isArray(result.errors)).toBe(true)
      expect(result.errors!.length).toBeGreaterThan(0)
    }, 5000)
  })

  describe('Error Handling', () => {
    test('should handle health check with invalid client', async () => {
      const invalidClient = createClient('https://invalid.supabase.co', 'invalid-key')
      const invalidHealthMonitor = new DatabaseHealth(invalidClient)
      
      const health = await invalidHealthMonitor.healthCheck()
      
      expect(health.status).toBe('unhealthy')
      expect(health.checks.connection).toBe(false)
      expect(Array.isArray(health.errors)).toBe(true)
      expect(health.errors!.length).toBeGreaterThan(0)
    })

    test('should handle quick check with invalid client', async () => {
      const invalidClient = createClient('https://invalid.supabase.co', 'invalid-key')
      const invalidHealthMonitor = new DatabaseHealth(invalidClient)
      
      const isHealthy = await invalidHealthMonitor.quickCheck()
      
      expect(isHealthy).toBe(false)
    })
  })
})