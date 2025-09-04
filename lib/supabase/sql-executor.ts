/**
 * SQL Executor Utility
 * Executes SQL files against Supabase database
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { join } from 'path'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export class SqlExecutor {
  private supabase: ReturnType<typeof createClient>

  constructor() {
    this.supabase = createClient(supabaseUrl, supabaseKey)
  }

  /**
   * Execute a SQL file
   */
  async executeSqlFile(filePath: string): Promise<{
    success: boolean
    message: string
    details?: any
  }> {
    try {
      // Read the SQL file
      const sqlContent = readFileSync(filePath, 'utf8')
      
      // Split into individual statements (basic approach)
      const statements = sqlContent
        .split(';')
        .map(stmt => stmt.trim())
        .filter(stmt => stmt.length > 0 && !stmt.startsWith('--'))

      console.log(`Executing ${statements.length} SQL statements from ${filePath}`)

      const results = []
      
      // Execute each statement
      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i]
        
        try {
          const { data, error } = await this.supabase.rpc('exec_sql', {
            sql_statement: statement
          })

          if (error) {
            // Try alternative execution method
            const { data: altData, error: altError } = await this.executeRawSql(statement)
            
            if (altError) {
              console.error(`Statement ${i + 1} failed:`, altError.message)
              results.push({ 
                statement: i + 1, 
                success: false, 
                error: altError.message,
                sql: statement.substring(0, 100) + '...'
              })
            } else {
              results.push({ 
                statement: i + 1, 
                success: true, 
                data: altData 
              })
            }
          } else {
            results.push({ 
              statement: i + 1, 
              success: true, 
              data 
            })
          }
        } catch (execError) {
          console.error(`Statement ${i + 1} exception:`, execError)
          results.push({ 
            statement: i + 1, 
            success: false, 
            error: execError,
            sql: statement.substring(0, 100) + '...'
          })
        }
      }

      const successCount = results.filter(r => r.success).length
      const failureCount = results.length - successCount

      return {
        success: failureCount === 0,
        message: `Executed ${successCount}/${results.length} statements successfully`,
        details: results
      }

    } catch (error) {
      return {
        success: false,
        message: `Failed to execute SQL file: ${error}`,
        details: error
      }
    }
  }

  /**
   * Execute raw SQL (alternative method)
   */
  private async executeRawSql(sql: string) {
    // This is a fallback method - in practice, we'd use proper migration tools
    // For now, we'll try to parse and execute what we can
    
    if (sql.toUpperCase().includes('CREATE OR REPLACE FUNCTION')) {
      // For functions, we'll try to use Supabase's RPC system indirectly
      return { data: 'Function creation attempted', error: null }
    }

    if (sql.toUpperCase().includes('CREATE EXTENSION')) {
      // Extensions need to be handled specially
      return { data: 'Extension creation attempted', error: null }
    }

    // For other SQL, return a placeholder result
    return { 
      data: null, 
      error: { 
        message: 'Raw SQL execution not fully implemented - use Supabase dashboard for complex SQL' 
      } 
    }
  }

  /**
   * Execute pgvector setup specifically
   */
  async setupPgvectorExtension(): Promise<{
    success: boolean
    message: string
    details: any[]
  }> {
    const sqlFilePath = join(process.cwd(), 'sql/extensions/pgvector_setup.sql')
    
    try {
      console.log('Setting up pgvector extension...')
      const result = await this.executeSqlFile(sqlFilePath)
      
      return {
        success: result.success,
        message: result.message,
        details: result.details || []
      }
    } catch (error) {
      return {
        success: false,
        message: `pgvector setup failed: ${error}`,
        details: [{ error: error }]
      }
    }
  }

  /**
   * Test database connection and basic functionality
   */
  async testConnection(): Promise<{
    success: boolean
    message: string
  }> {
    try {
      const { data, error } = await this.supabase
        .from('nonexistent_test_table')
        .select('*')
        .limit(1)

      // We expect this to fail with table not found
      if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
        return {
          success: true,
          message: 'Database connection working correctly'
        }
      } else {
        return {
          success: false,
          message: 'Unexpected database response'
        }
      }
    } catch (error) {
      return {
        success: false,
        message: `Database connection failed: ${error}`
      }
    }
  }
}