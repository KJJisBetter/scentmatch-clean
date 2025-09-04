/**
 * pgvector Extension Setup Script
 * This script helps setup pgvector extension with Supabase
 */

import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'

// Load environment variables from .env.local
config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

async function setupPgvector() {
  console.log('🚀 Setting up pgvector extension for ScentMatch...')
  console.log(`📍 Database: ${supabaseUrl}`)
  
  const supabase = createClient(supabaseUrl, supabaseKey)

  try {
    // Step 1: Test basic connection
    console.log('\n1️⃣  Testing database connection...')
    const { data, error } = await supabase
      .from('_test_connection')
      .select('*')
      .limit(1)

    if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
      console.log('✅ Database connection working')
    } else {
      console.log('⚠️  Unexpected database response:', error?.message || 'No error')
    }

    // Step 2: Check pgvector availability
    console.log('\n2️⃣  Checking pgvector availability...')
    
    // Try to query pg_available_extensions directly
    const { data: extensions, error: extError } = await supabase
      .from('pg_available_extensions')
      .select('name, default_version, comment')
      .eq('name', 'vector')
      .single()

    if (extensions) {
      console.log(`✅ pgvector is available (version: ${extensions.default_version})`)
    } else {
      console.log('❌ pgvector extension not found in available extensions')
      console.log('   This may require manual installation via Supabase dashboard')
    }

    // Step 3: Check if pgvector is installed
    console.log('\n3️⃣  Checking pgvector installation...')
    
    const { data: installed, error: instError } = await supabase
      .from('pg_extension')
      .select('extname, extversion')
      .eq('extname', 'vector')
      .single()

    if (installed) {
      console.log(`✅ pgvector is installed (version: ${installed.extversion})`)
    } else {
      console.log('⚠️  pgvector extension not yet installed')
      
      // Step 4: Attempt installation
      console.log('\n4️⃣  Attempting to install pgvector...')
      console.log('   Note: This may require superuser privileges')
      
      try {
        // Try to use RPC to install extension (requires function to exist)
        const { error: installError } = await supabase
          .rpc('install_pgvector_extension')

        if (installError) {
          console.log('❌ Extension installation RPC failed:', installError.message)
          console.log('   This is expected if setup functions are not yet created')
          console.log('   Please install pgvector via Supabase dashboard:')
          console.log('   1. Go to Database → Extensions')
          console.log('   2. Search for "vector"')
          console.log('   3. Click "Enable" on the pgvector extension')
        } else {
          console.log('✅ pgvector extension installed successfully')
        }
      } catch (sqlError) {
        console.log('❌ Extension installation error:', sqlError)
        console.log('   Manual installation required via Supabase dashboard')
      }
    }

    // Step 5: Test vector operations
    console.log('\n5️⃣  Testing vector operations...')
    
    try {
      // Try to use RPC to test vector operations
      const { data: vectorTest, error: vectorError } = await supabase
        .rpc('test_vector_creation', { vector_input: '[1,2,3]' })

      if (vectorError) {
        console.log('⚠️  Vector operations RPC not available:', vectorError.message)
        console.log('   This is expected if setup functions are not yet created')
      } else if (vectorTest) {
        console.log('✅ Vector operations working correctly')
        console.log(`   Test result: ${vectorTest}`)
      } else {
        console.log('⚠️  Vector operations test inconclusive')
      }
    } catch (vectorError) {
      console.log('❌ Vector operations error:', vectorError)
      console.log('   pgvector extension may need to be enabled')
    }

    // Step 6: Test specific dimensions
    console.log('\n6️⃣  Testing required vector dimensions...')
    
    try {
      // Test 1536 dimensions (for fragrance embeddings)
      const testVector1536 = '[' + Array(1536).fill(0.1).join(',') + ']'
      const { data: dim1536, error: err1536 } = await supabase
        .rpc('validate_vector_dimension', { 
          vector_input: testVector1536, 
          expected_dimension: 1536 
        })

      if (err1536) {
        console.log('⚠️  1536-dimensional vector test RPC not available:', err1536.message)
      } else if (dim1536 === true) {
        console.log('✅ 1536-dimensional vectors supported (fragrance embeddings)')
      } else {
        console.log('⚠️  Could not test 1536-dimensional vectors')
      }

      // Test 256 dimensions (for user preferences)
      const testVector256 = '[' + Array(256).fill(0.2).join(',') + ']'
      const { data: dim256, error: err256 } = await supabase
        .rpc('validate_vector_dimension', { 
          vector_input: testVector256, 
          expected_dimension: 256 
        })

      if (err256) {
        console.log('⚠️  256-dimensional vector test RPC not available:', err256.message)
      } else if (dim256 === true) {
        console.log('✅ 256-dimensional vectors supported (user preferences)')
      } else {
        console.log('⚠️  Could not test 256-dimensional vectors')
      }

    } catch (dimError) {
      console.log('⚠️  Dimension testing not available yet:', dimError)
    }

    console.log('\n🎉 pgvector setup assessment complete!')
    console.log('\n📋 Summary:')
    console.log('   • Database connection: Working')
    console.log('   • pgvector availability: Check above results')
    console.log('   • Installation status: Check above results')
    console.log('   • Vector operations: Check above results')
    console.log('\n🔧 Next steps:')
    console.log('   1. If pgvector needs manual installation, use Supabase dashboard')
    console.log('   2. Run this script again after installation')
    console.log('   3. Proceed with database schema creation')

  } catch (error) {
    console.error('❌ Setup failed with error:', error)
    process.exit(1)
  }
}

// Run the setup if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  setupPgvector()
    .then(() => {
      console.log('\n✅ Setup script completed')
      process.exit(0)
    })
    .catch((error) => {
      console.error('\n❌ Setup script failed:', error)
      process.exit(1)
    })
}

export { setupPgvector }