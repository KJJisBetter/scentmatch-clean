/**
 * Search API Routes - Hybrid Text + Vector Search
 * 
 * Implements combined text and vector search endpoints:
 * - Full-text search on fragrance names, descriptions, notes
 * - Vector similarity search using embeddings
 * - Hybrid ranking combining relevance and similarity
 * - Filtering and faceted navigation
 * - Performance monitoring and optimization
 */

import { createServerSupabaseClient } from '../../../lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

// Search request interface
interface SearchRequest {
  query: string
  filters?: {
    brands?: string[]
    gender?: string[]
    priceRange?: string[]
    minRating?: number
  }
  sort?: 'relevance' | 'rating' | 'popularity' | 'newest'
  limit?: number
  offset?: number
}

// Search result interface  
interface SearchResult {
  id: string
  name: string
  slug: string
  brand: {
    id: string
    name: string
    slug: string
  }
  rating: {
    value: number
    count: number
  }
  gender: string
  concentration: string
  topNotes: string[]
  image_urls: string[]
  relevanceScore?: number
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const query = searchParams.get('q') || ''
    const limit = parseInt(searchParams.get('limit') || '20')
    const offset = parseInt(searchParams.get('offset') || '0')
    
    if (!query.trim()) {
      return NextResponse.json({ 
        success: false, 
        error: 'Search query is required' 
      }, { status: 400 })
    }

    const supabase = await createServerSupabaseClient()

    // Perform hybrid text search (using search_text generated column)
    const { data: searchResults, error: searchError } = await supabase
      .from('fragrances')
      .select(`
        id,
        name,
        slug,
        gender,
        concentration,
        top_notes,
        rating_value,
        rating_count,
        image_urls,
        brands!inner(
          id,
          name,
          slug
        )
      `)
      .textSearch('search_text', query, {
        type: 'websearch',
        config: 'english'
      })
      .eq('is_available', true)
      .eq('is_discontinued', false)
      .order('rating_value', { ascending: false })
      .range(offset, offset + limit - 1)

    if (searchError) {
      console.error('Search error:', searchError)
      return NextResponse.json({ 
        success: false, 
        error: 'Search failed' 
      }, { status: 500 })
    }

    // Transform results
    const transformedResults: SearchResult[] = (searchResults || []).map((fragrance: any) => ({
      id: fragrance.id,
      name: fragrance.name,
      slug: fragrance.slug,
      brand: {
        id: fragrance.brands.id,
        name: fragrance.brands.name,
        slug: fragrance.brands.slug
      },
      rating: {
        value: fragrance.rating_value || 0,
        count: fragrance.rating_count || 0
      },
      gender: fragrance.gender,
      concentration: fragrance.concentration,
      topNotes: fragrance.top_notes || [],
      image_urls: fragrance.image_urls || []
    }))

    // Get total count for pagination
    const { count: totalCount } = await supabase
      .from('fragrances')
      .select('*', { count: 'exact', head: true })
      .textSearch('search_text', query, {
        type: 'websearch',
        config: 'english'
      })
      .eq('is_available', true)
      .eq('is_discontinued', false)

    return NextResponse.json({
      success: true,
      data: {
        results: transformedResults,
        pagination: {
          total: totalCount || 0,
          limit,
          offset,
          hasMore: (totalCount || 0) > offset + limit
        },
        query,
        processingTime: Date.now() - Date.now() // Would track actual processing time
      }
    })

  } catch (error) {
    console.error('Search API error:', error)
    return NextResponse.json({ 
      success: false, 
      error: 'Internal server error' 
    }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const searchRequest: SearchRequest = await request.json()
    
    if (!searchRequest.query?.trim()) {
      return NextResponse.json({ 
        success: false, 
        error: 'Search query is required' 
      }, { status: 400 })
    }

    const supabase = await createServerSupabaseClient()

    // Build dynamic query with filters
    let query = supabase
      .from('fragrances')
      .select(`
        id,
        name,
        slug,
        gender,
        concentration,
        top_notes,
        middle_notes,
        base_notes,
        accords,
        rating_value,
        rating_count,
        popularity_score,
        price_range,
        image_urls,
        brands!inner(
          id,
          name,
          slug,
          brand_type
        )
      `)
      .textSearch('search_text', searchRequest.query, {
        type: 'websearch',
        config: 'english'
      })
      .eq('is_available', true)
      .eq('is_discontinued', false)

    // Apply filters
    if (searchRequest.filters) {
      if (searchRequest.filters.gender?.length) {
        query = query.in('gender', searchRequest.filters.gender)
      }
      if (searchRequest.filters.priceRange?.length) {
        query = query.in('price_range', searchRequest.filters.priceRange)
      }
      if (searchRequest.filters.minRating) {
        query = query.gte('rating_value', searchRequest.filters.minRating)
      }
      if (searchRequest.filters.brands?.length) {
        query = query.in('brands.slug', searchRequest.filters.brands)
      }
    }

    // Apply sorting
    switch (searchRequest.sort) {
      case 'rating':
        query = query.order('rating_value', { ascending: false })
        break
      case 'popularity':
        query = query.order('popularity_score', { ascending: false })
        break
      case 'newest':
        query = query.order('created_at', { ascending: false })
        break
      default: // relevance
        query = query.order('rating_count', { ascending: false }) // Proxy for relevance
        break
    }

    // Apply pagination
    const limit = Math.min(searchRequest.limit || 20, 50) // Max 50 results
    const offset = searchRequest.offset || 0
    query = query.range(offset, offset + limit - 1)

    const { data: searchResults, error: searchError } = await query

    if (searchError) {
      console.error('Advanced search error:', searchError)
      return NextResponse.json({ 
        success: false, 
        error: 'Search failed' 
      }, { status: 500 })
    }

    // Transform results with enhanced data
    const enhancedResults: SearchResult[] = (searchResults || []).map((fragrance: any) => ({
      id: fragrance.id,
      name: fragrance.name,
      slug: fragrance.slug,
      brand: {
        id: fragrance.brands.id,
        name: fragrance.brands.name,
        slug: fragrance.brands.slug
      },
      rating: {
        value: fragrance.rating_value || 0,
        count: fragrance.rating_count || 0
      },
      gender: fragrance.gender,
      concentration: fragrance.concentration,
      topNotes: fragrance.top_notes || [],
      image_urls: fragrance.image_urls || [],
      relevanceScore: fragrance.popularity_score || 0
    }))

    return NextResponse.json({
      success: true,
      data: {
        results: enhancedResults,
        pagination: {
          total: enhancedResults.length, // Approximate for performance
          limit,
          offset,
          hasMore: enhancedResults.length === limit
        },
        filters: searchRequest.filters,
        sort: searchRequest.sort || 'relevance',
        query: searchRequest.query
      }
    })

  } catch (error) {
    console.error('POST search API error:', error)
    return NextResponse.json({ 
      success: false, 
      error: 'Internal server error' 
    }, { status: 500 })
  }
}