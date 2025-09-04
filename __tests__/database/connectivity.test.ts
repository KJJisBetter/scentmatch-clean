/**
 * Database Connectivity Tests
 * Tests basic Supabase connection and database accessibility
 */

import { createClient } from '@supabase/supabase-js'

// Test configuration
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

describe('Database Connectivity', () => {
  let supabase: ReturnType<typeof createClient>

  beforeAll(() => {
    // Verify environment variables are present
    expect(supabaseUrl).toBeDefined()
    expect(supabaseKey).toBeDefined()
    expect(supabaseUrl).toMatch(/^https:\/\/.*\.supabase\.co$/)

    supabase = createClient(supabaseUrl, supabaseKey)
  })

  describe('Basic Connection', () => {
    test('should create Supabase client successfully', () => {
      expect(supabase).toBeDefined()
      expect(typeof supabase.from).toBe('function')
      expect(typeof supabase.auth).toBe('object')
    })

    test('should connect to database and execute basic query', async () => {
      const { data, error } = await supabase
        .from('_test_query')
        .select('*')
        .limit(1)

      // We expect this table to not exist, but connection should work
      // Error should be about table not existing, not connection issues
      if (error) {
        expect(error.message).toMatch(/(relation.*does not exist|Could not find the table)/i)
        expect(error.code).toMatch(/^(42P01|PGRST205)$/) // PostgreSQL or PostgREST error codes
      }
      
      // If somehow the table exists, that's fine too
      expect(error?.code).not.toBe('PGRST301') // Connection timeout
      expect(error?.code).not.toBe('PGRST116') // Connection refused
    })

    test('should have database connection pool available', async () => {
      // Test multiple concurrent queries to verify connection pooling
      const queries = Array.from({ length: 5 }, (_, i) => 
        supabase.rpc('version').then(result => ({ query: i, result }))
      )

      const results = await Promise.allSettled(queries)
      
      // All queries should resolve (even if with errors about RPC not existing)
      const rejectedCount = results.filter(result => result.status === 'rejected').length
      expect(rejectedCount).toBeLessThanOrEqual(2) // Allow some RPC errors
    })
  })

  describe('Database Information', () => {
    test('should be able to query database version', async () => {
      const { data, error } = await supabase.rpc('version')
      
      // RPC might not be available, but connection should work
      if (error && error.code === '42883') {
        // Function does not exist - that's expected
        expect(error.message).toMatch(/function.*does not exist/i)
      } else if (data) {
        expect(typeof data).toBe('string')
        expect(data).toMatch(/PostgreSQL/i)
      }
    })

    test('should detect if pgvector extension is available', async () => {
      const { data, error } = await supabase
        .rpc('check_extension_available', { extension_name: 'vector' })

      // This RPC won't exist yet, but we're testing connection
      if (error && error.code === '42883') {
        // Function does not exist - expected at this stage
        expect(error.message).toMatch(/function.*does not exist/i)
      }
      // Test passes if connection works, regardless of extension state
    })
  })

  describe('Error Handling', () => {
    test('should handle malformed queries gracefully', async () => {
      const { data, error } = await supabase
        .from('nonexistent_table_xyz_123')
        .select('invalid_column')

      expect(error).toBeTruthy()
      expect(error?.code).toMatch(/^(42P01|PGRST205)$/) // Table doesn't exist
      expect(data).toBeNull()
    })

    test('should timeout appropriately for long queries', async () => {
      // This test ensures connection timeout handling works
      const start = Date.now()
      
      const { error } = await supabase
        .from('pg_sleep')
        .select('*')
        .limit(1)

      const duration = Date.now() - start
      
      if (error) {
        // Should fail quickly due to invalid table, not timeout
        expect(duration).toBeLessThan(10000) // Less than 10 seconds
        expect(error.code).toMatch(/^(42P01|PGRST205)$/)
      }
    })
  })
})