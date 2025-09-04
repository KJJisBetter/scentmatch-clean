/**
 * Collection Management Server Actions
 * 
 * Implements collection CRUD operations with proper validation:
 * - Collection creation, reading, updating, deletion
 * - Collection item management with position tracking
 * - Wishlist-specific operations and utilities  
 * - Collection sharing and privacy controls
 * - Collection analytics and statistics
 */

'use server'

import { createServerActionClient } from '../supabase/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'

// Validation schemas using Zod
const createCollectionSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().default(false),
  isWishlist: z.boolean().default(false)
})

const addToCollectionSchema = z.object({
  collectionId: z.string().uuid(),
  fragranceId: z.string().uuid(),
  notes: z.string().max(200).optional()
})

const updateCollectionSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().optional()
})

// Result types
type ActionResult<T = any> = {
  success: boolean
  data?: T
  error?: string
}

/**
 * Create a new collection or wishlist (form action)
 */
export async function createCollection(
  formData: FormData
): Promise<void> {
  try {
    const supabase = await createServerActionClient()
    
    // Get authenticated user
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      throw new Error('Authentication required')
    }

    // Validate form data
    const validatedData = createCollectionSchema.parse({
      name: formData.get('name'),
      description: formData.get('description'),
      isPublic: formData.get('isPublic') === 'true',
      isWishlist: formData.get('isWishlist') === 'true'
    })

    // Check for existing wishlist if creating wishlist
    if (validatedData.isWishlist) {
      const { data: existingWishlist } = await supabase
        .from('collections')
        .select('id')
        .eq('user_id', user.id)
        .eq('is_wishlist', true)
        .single()

      if (existingWishlist) {
        throw new Error('Wishlist already exists')
      }
    }

    // Create collection
    const { data, error } = await supabase
      .from('collections')
      .insert({
        name: validatedData.name,
        description: validatedData.description || null,
        is_public: validatedData.isPublic,
        is_wishlist: validatedData.isWishlist,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select('id')
      .single()

    if (error) {
      throw new Error(error.message)
    }

    revalidatePath('/collections')
    // Success - no return needed for void function

  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new Error(error.issues[0].message)
    }
    throw new Error('Failed to create collection')
  }
}

/**
 * Get user's collections
 */
export async function getUserCollections(): Promise<ActionResult<any[]>> {
  try {
    const supabase = await createServerActionClient()
    
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: 'Authentication required' }
    }

    const { data, error } = await supabase
      .from('collections')
      .select(`
        id,
        name, 
        description,
        is_public,
        is_wishlist,
        created_at,
        collection_items!inner(
          id,
          fragrances!inner(id, name, slug, rating_value)
        )
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true, data: data || [] }

  } catch (error) {
    return { success: false, error: 'Failed to fetch collections' }
  }
}

/**
 * Add fragrance to collection
 */
export async function addToCollection(
  formData: FormData
): Promise<ActionResult<{ itemId: string }>> {
  try {
    const supabase = await createServerActionClient()
    
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: 'Authentication required' }
    }

    // Validate form data
    const validatedData = addToCollectionSchema.parse({
      collectionId: formData.get('collectionId'),
      fragranceId: formData.get('fragranceId'),
      notes: formData.get('notes') || undefined
    })

    // Verify collection ownership
    const { data: collection } = await supabase
      .from('collections')
      .select('id')
      .eq('id', validatedData.collectionId)
      .eq('user_id', user.id)
      .single()

    if (!collection) {
      return { success: false, error: 'Collection not found or access denied' }
    }

    // Get next position
    const { data: maxPosition } = await supabase
      .from('collection_items')
      .select('position')
      .eq('collection_id', validatedData.collectionId)
      .order('position', { ascending: false })
      .limit(1)
      .single()

    const nextPosition = (maxPosition?.position || 0) + 1

    // Add item to collection
    const { data, error } = await supabase
      .from('collection_items')
      .insert({
        collection_id: validatedData.collectionId,
        fragrance_id: validatedData.fragranceId,
        position: nextPosition,
        notes: validatedData.notes || null,
        added_at: new Date().toISOString(),
        created_at: new Date().toISOString()
      })
      .select('id')
      .single()

    if (error) {
      if (error.code === '23505') { // Unique constraint violation
        return { success: false, error: 'Fragrance already in collection' }
      }
      return { success: false, error: error.message }
    }

    revalidatePath('/collections')
    return { success: true, data: { itemId: data.id } }

  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0].message }
    }
    return { success: false, error: 'Failed to add to collection' }
  }
}

/**
 * Remove fragrance from collection
 */
export async function removeFromCollection(
  collectionId: string,
  fragranceId: string
): Promise<ActionResult> {
  try {
    const supabase = await createServerActionClient()
    
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: 'Authentication required' }
    }

    // Verify collection ownership
    const { data: collection } = await supabase
      .from('collections')
      .select('id')
      .eq('id', collectionId)
      .eq('user_id', user.id)
      .single()

    if (!collection) {
      return { success: false, error: 'Collection not found or access denied' }
    }

    // Remove item
    const { error } = await supabase
      .from('collection_items')
      .delete()
      .eq('collection_id', collectionId)
      .eq('fragrance_id', fragranceId)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/collections')
    return { success: true }

  } catch (error) {
    return { success: false, error: 'Failed to remove from collection' }
  }
}

/**
 * Update collection metadata
 */
export async function updateCollection(
  formData: FormData
): Promise<ActionResult> {
  try {
    const supabase = await createServerActionClient()
    
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: 'Authentication required' }
    }

    // Validate form data
    const validatedData = updateCollectionSchema.parse({
      id: formData.get('id'),
      name: formData.get('name') || undefined,
      description: formData.get('description') || undefined,
      isPublic: formData.get('isPublic') ? formData.get('isPublic') === 'true' : undefined
    })

    // Build update object (only include changed fields)
    const updateData: any = {
      updated_at: new Date().toISOString()
    }
    
    if (validatedData.name) updateData.name = validatedData.name
    if (validatedData.description !== undefined) updateData.description = validatedData.description
    if (validatedData.isPublic !== undefined) updateData.is_public = validatedData.isPublic

    // Update collection
    const { error } = await supabase
      .from('collections')
      .update(updateData)
      .eq('id', validatedData.id)
      .eq('user_id', user.id) // Ensure user owns collection

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/collections')
    return { success: true }

  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0].message }
    }
    return { success: false, error: 'Failed to update collection' }
  }
}

/**
 * Delete collection
 */
export async function deleteCollection(collectionId: string): Promise<ActionResult> {
  try {
    const supabase = await createServerActionClient()
    
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: 'Authentication required' }
    }

    // Delete collection (cascade will remove items)
    const { error } = await supabase
      .from('collections')
      .delete()
      .eq('id', collectionId)
      .eq('user_id', user.id) // Ensure user owns collection

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/collections')
    return { success: true }

  } catch (error) {
    return { success: false, error: 'Failed to delete collection' }
  }
}

/**
 * Get public collections for discovery
 */
export async function getPublicCollections(): Promise<ActionResult<any[]>> {
  try {
    const supabase = await createServerActionClient()

    const { data, error } = await supabase
      .from('collections')
      .select(`
        id,
        name,
        description,
        created_at,
        user_profiles!inner(display_name),
        collection_items!inner(
          fragrances!inner(id, name, slug, rating_value)
        )
      `)
      .eq('is_public', true)
      .eq('is_wishlist', false)
      .order('created_at', { ascending: false })
      .limit(20)

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true, data: data || [] }

  } catch (error) {
    return { success: false, error: 'Failed to fetch public collections' }
  }
}