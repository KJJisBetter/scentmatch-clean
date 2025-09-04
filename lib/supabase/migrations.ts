/**
 * Migration Management System
 * Handles database migrations with proper ordering and tracking
 */

import { readFileSync, readdirSync, existsSync } from 'fs'
import { join } from 'path'
import { createClient } from './client'
import type { SupabaseClient } from './client'

/**
 * Migration file interface
 */
export interface Migration {
  id: string
  filename: string
  fullPath: string
  sql: string
  checksum: string
  executedAt?: string
}

/**
 * Migration execution result
 */
export interface MigrationResult {
  id: string
  success: boolean
  error?: string
  duration: number
}

/**
 * Migration Manager class
 */
export class MigrationManager {
  private client: SupabaseClient
  private migrationsDir: string

  constructor(client?: SupabaseClient, migrationsDir: string = 'sql/migrations') {
    this.client = client || createClient()
    this.migrationsDir = migrationsDir
  }

  /**
   * Initialize migration tracking table
   */
  async initializeMigrationTracking(): Promise<{ success: boolean; error?: string }> {
    try {
      // Create schema_migrations table via RPC (if available)
      const { error } = await this.client
        .rpc('create_migration_tracking_table')

      if (error && error.code === '42883') {
        // RPC function doesn't exist - this is expected initially
        console.log('Migration tracking RPC not available - manual setup required')
        return { 
          success: false, 
          error: 'Migration tracking table needs to be created manually via Supabase dashboard' 
        }
      } else if (error) {
        return { success: false, error: error.message }
      }

      return { success: true }

    } catch (err) {
      return { success: false, error: String(err) }
    }
  }

  /**
   * Get all migration files from the migrations directory
   */
  getMigrationFiles(): Migration[] {
    const migrationsPath = join(process.cwd(), this.migrationsDir)
    
    if (!existsSync(migrationsPath)) {
      console.log(`Migrations directory not found: ${migrationsPath}`)
      return []
    }

    const files = readdirSync(migrationsPath)
      .filter(file => file.endsWith('.sql'))
      .sort() // Sort alphabetically to ensure proper order (001_, 002_, etc.)

    return files.map(filename => {
      const fullPath = join(migrationsPath, filename)
      const sql = readFileSync(fullPath, 'utf8')
      const id = filename.replace('.sql', '')
      
      // Simple checksum for change detection
      const checksum = this.generateChecksum(sql)

      return {
        id,
        filename,
        fullPath,
        sql,
        checksum
      }
    })
  }

  /**
   * Get executed migrations from database
   */
  async getExecutedMigrations(): Promise<Migration[]> {
    try {
      const { data, error } = await this.client
        .from('schema_migrations')
        .select('*')
        .order('executed_at', { ascending: true })

      if (error) {
        console.log('Could not fetch executed migrations:', error.message)
        return []
      }

      return data || []

    } catch (err) {
      console.log('Error fetching executed migrations:', err)
      return []
    }
  }

  /**
   * Get pending migrations (not yet executed)
   */
  async getPendingMigrations(): Promise<Migration[]> {
    const allMigrations = this.getMigrationFiles()
    const executed = await this.getExecutedMigrations()
    const executedIds = new Set(executed.map(m => m.id))

    return allMigrations.filter(m => !executedIds.has(m.id))
  }

  /**
   * Execute a single migration
   */
  async executeMigration(migration: Migration): Promise<MigrationResult> {
    const startTime = Date.now()

    try {
      console.log(`Executing migration: ${migration.id}`)

      // For Supabase, we need to execute SQL differently
      // This is a placeholder - in practice, migrations should be applied via Supabase dashboard
      // or using proper migration tools
      
      const { error } = await this.client
        .rpc('execute_migration', {
          migration_id: migration.id,
          migration_sql: migration.sql,
          checksum: migration.checksum
        })

      const duration = Date.now() - startTime

      if (error) {
        return {
          id: migration.id,
          success: false,
          error: error.message,
          duration
        }
      }

      // Record successful execution
      await this.recordMigrationExecution(migration)

      return {
        id: migration.id,
        success: true,
        duration
      }

    } catch (err) {
      const duration = Date.now() - startTime
      return {
        id: migration.id,
        success: false,
        error: String(err),
        duration
      }
    }
  }

  /**
   * Execute all pending migrations
   */
  async executePendingMigrations(): Promise<{
    success: boolean
    results: MigrationResult[]
    totalExecuted: number
  }> {
    const pending = await this.getPendingMigrations()
    
    if (pending.length === 0) {
      console.log('No pending migrations found')
      return { success: true, results: [], totalExecuted: 0 }
    }

    console.log(`Found ${pending.length} pending migrations`)

    const results: MigrationResult[] = []
    let allSuccessful = true

    for (const migration of pending) {
      const result = await this.executeMigration(migration)
      results.push(result)

      if (!result.success) {
        console.error(`Migration ${migration.id} failed: ${result.error}`)
        allSuccessful = false
        break // Stop on first failure
      } else {
        console.log(`Migration ${migration.id} completed in ${result.duration}ms`)
      }
    }

    const totalExecuted = results.filter(r => r.success).length

    return {
      success: allSuccessful,
      results,
      totalExecuted
    }
  }

  /**
   * Dry run - show what migrations would be executed
   */
  async dryRun(): Promise<{
    pendingCount: number
    migrations: string[]
  }> {
    const pending = await this.getPendingMigrations()
    
    return {
      pendingCount: pending.length,
      migrations: pending.map(m => m.id)
    }
  }

  /**
   * Get migration status overview
   */
  async getStatus(): Promise<{
    totalMigrations: number
    executedMigrations: number
    pendingMigrations: number
    lastExecuted?: string
  }> {
    const allMigrations = this.getMigrationFiles()
    const executed = await this.getExecutedMigrations()
    const pending = await this.getPendingMigrations()

    const lastExecuted = executed.length > 0 
      ? executed[executed.length - 1]?.id 
      : undefined

    return {
      totalMigrations: allMigrations.length,
      executedMigrations: executed.length,
      pendingMigrations: pending.length,
      lastExecuted
    }
  }

  /**
   * Record migration execution in tracking table
   */
  private async recordMigrationExecution(migration: Migration): Promise<void> {
    try {
      const { error } = await this.client
        .from('schema_migrations')
        .upsert({
          id: migration.id,
          filename: migration.filename,
          checksum: migration.checksum,
          executed_at: new Date().toISOString()
        })

      if (error) {
        console.error('Failed to record migration execution:', error.message)
      }

    } catch (err) {
      console.error('Error recording migration execution:', err)
    }
  }

  /**
   * Generate simple checksum for migration content
   */
  private generateChecksum(content: string): string {
    // Simple hash function for content verification
    let hash = 0
    for (let i = 0; i < content.length; i++) {
      const char = content.charCodeAt(i)
      hash = ((hash << 5) - hash) + char
      hash = hash & hash // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(16)
  }
}

/**
 * Convenience function to create migration manager
 */
export function createMigrationManager(client?: SupabaseClient): MigrationManager {
  return new MigrationManager(client)
}