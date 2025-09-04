/**
 * Supabase Server Client Utilities
 * Provides server-side Supabase clients for SSR and API routes
 * Uses @supabase/ssr for proper cookie handling and session management
 */

import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

// Create cache-aware client function
async function createServerClientImpl() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options)
            })
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  )
}

/**
 * Create server client for Server Components and API Routes
 * Uses React.cache in production, direct call in tests
 */
export const createServerSupabaseClient = (() => {
  const isTestEnvironment = process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  
  if (isTestEnvironment) {
    // Direct function call in test environment
    return createServerClientImpl
  } else {
    // Use React cache in production
    try {
      const { cache } = require('react')
      return cache(createServerClientImpl)
    } catch {
      // Fallback if React cache not available
      return createServerClientImpl
    }
  }
})()

/**
 * Create server client for Server Actions and Route Handlers
 * This version allows cookie mutation for authentication flows
 */
export async function createServerActionClient() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options)
          })
        },
      },
    }
  )
}

/**
 * Type alias for server clients
 */
export type ServerSupabaseClient = Awaited<ReturnType<typeof createServerSupabaseClient>>