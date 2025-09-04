/**
 * Supabase Extensions Management
 * Handles installation and configuration of database extensions
 */

import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export class ExtensionsManager {
  private supabase: ReturnType<typeof createClient>

  constructor() {
    this.supabase = createClient(supabaseUrl, supabaseKey)
  }

  /**
   * Check if an extension is available for installation
   */
  async isExtensionAvailable(extensionName: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('pg_available_extensions')
      .select('name')
      .eq('name', extensionName)
      .single()

    if (error) {
      console.log(`Could not check extension availability: ${error.message}`)
      return false
    }

    return Boolean(data)
  }

  /**
   * Check if an extension is currently installed
   */
  async isExtensionInstalled(extensionName: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('pg_extension')
      .select('extname')
      .eq('extname', extensionName)
      .single()

    if (error) {
      // Extension is not installed or we don't have permission to check
      return false
    }

    return Boolean(data)
  }

  /**
   * Install pgvector extension
   */
  async installPgvector(): Promise<{ success: boolean; message: string }> {
    try {
      // Check if already installed
      const isInstalled = await this.isExtensionInstalled('vector')
      if (isInstalled) {
        return { success: true, message: 'pgvector extension is already installed' }
      }

      // Try to install the extension
      const { error } = await this.supabase.rpc('install_pgvector_extension')

      if (error) {
        console.error('Extension installation error:', error)
        return { 
          success: false, 
          message: `Failed to install pgvector: ${error.message}` 
        }
      }

      // Verify installation
      const installCheck = await this.isExtensionInstalled('vector')
      if (installCheck) {
        return { success: true, message: 'pgvector extension installed successfully' }
      } else {
        return { 
          success: false, 
          message: 'pgvector installation could not be verified' 
        }
      }

    } catch (error) {
      return { 
        success: false, 
        message: `Extension installation failed: ${error}` 
      }
    }
  }

  /**
   * Create helper functions for vector operations
   */
  async createVectorFunctions(): Promise<{ success: boolean; message: string }> {
    try {
      // This will create RPC functions for vector operations
      const { error } = await this.supabase.rpc('create_vector_helper_functions')

      if (error) {
        return { 
          success: false, 
          message: `Failed to create vector functions: ${error.message}` 
        }
      }

      return { success: true, message: 'Vector helper functions created successfully' }

    } catch (error) {
      return { 
        success: false, 
        message: `Vector function creation failed: ${error}` 
      }
    }
  }

  /**
   * Test basic vector operations
   */
  async testVectorOperations(): Promise<{ success: boolean; message: string }> {
    try {
      // Test creating a simple vector
      const testVector = '[1,2,3,4,5]'
      
      const { data, error } = await this.supabase
        .rpc('test_vector_creation', { vector_input: testVector })

      if (error) {
        return { 
          success: false, 
          message: `Vector operations test failed: ${error.message}` 
        }
      }

      return { 
        success: true, 
        message: 'Vector operations working correctly',
        data 
      }

    } catch (error) {
      return { 
        success: false, 
        message: `Vector test failed: ${error}` 
      }
    }
  }

  /**
   * Complete pgvector setup process
   */
  async setupPgvector(): Promise<{ 
    success: boolean; 
    message: string; 
    details: string[] 
  }> {
    const details: string[] = []
    
    try {
      // Step 1: Install extension
      const installResult = await this.installPgvector()
      details.push(`Install: ${installResult.message}`)
      
      if (!installResult.success) {
        return {
          success: false,
          message: 'pgvector setup failed during installation',
          details
        }
      }

      // Step 2: Create helper functions
      const functionsResult = await this.createVectorFunctions()
      details.push(`Functions: ${functionsResult.message}`)

      // Step 3: Test operations
      const testResult = await this.testVectorOperations()
      details.push(`Testing: ${testResult.message}`)

      const allSuccessful = installResult.success && 
                           functionsResult.success && 
                           testResult.success

      return {
        success: allSuccessful,
        message: allSuccessful ? 
          'pgvector setup completed successfully' : 
          'pgvector setup completed with some issues',
        details
      }

    } catch (error) {
      details.push(`Error: ${error}`)
      return {
        success: false,
        message: 'pgvector setup failed with exception',
        details
      }
    }
  }
}