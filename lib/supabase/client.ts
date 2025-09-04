/**
 * Supabase Client Utilities
 * Provides Supabase clients for different contexts (browser, server, server actions)
 * Uses @supabase/ssr for proper SSR support as required by tech stack
 */

import { createBrowserClient } from '@supabase/ssr'

/**
 * Create client for browser/client-side usage
 * This is for client components and browser interactions
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}

/**
 * Export type for TypeScript support
 * This will be used throughout the application for type safety
 */
export type SupabaseClient = ReturnType<typeof createClient>