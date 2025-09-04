/**
 * AI Recommendation API Routes
 * 
 * Implements personalized recommendation endpoints:
 * - Quiz-based personality recommendations  
 * - Similarity-based recommendations using vector embeddings
 * - Recommendation diversity and freshness controls
 * - Recommendation explanation and reasoning
 * - Performance monitoring for recommendation quality
 */

import { createServerSupabaseClient } from '../../../lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

// Recommendation request interfaces
interface RecommendationRequest {
  type: 'quiz_based' | 'similarity_based' | 'hybrid'
  userId?: string
  sessionId?: string
  preferences?: {
    fresh?: number
    floral?: number
    woody?: number
    oriental?: number
    intensity?: number
  }
  baseFragranceId?: string // For similarity-based recommendations
  filters?: {
    gender?: string[]
    priceRange?: string[]
    excludeBrands?: string[]
  }
  limit?: number
  diversityFactor?: number // 0-1, higher = more diverse recommendations
}

interface RecommendationResult {
  id: string
  name: string
  slug: string
  brand: {
    name: string
    slug: string
  }
  rating: {
    value: number
    count: number
  }
  gender: string
  topNotes: string[]
  confidence: number // 0-1 confidence score
  reasons: string[] // Why this was recommended
  similarityScore?: number
}

export async function POST(request: NextRequest) {
  try {
    const startTime = Date.now()
    const recRequest: RecommendationRequest = await request.json()
    
    if (!recRequest.type) {
      return NextResponse.json({ 
        success: false, 
        error: 'Recommendation type is required' 
      }, { status: 400 })
    }

    const supabase = await createServerSupabaseClient()

    let recommendations: RecommendationResult[] = []

    switch (recRequest.type) {
      case 'quiz_based':
        recommendations = await generateQuizBasedRecommendations(supabase, recRequest)
        break
      case 'similarity_based':
        recommendations = await generateSimilarityRecommendations(supabase, recRequest)
        break
      case 'hybrid':
        recommendations = await generateHybridRecommendations(supabase, recRequest)
        break
      default:
        return NextResponse.json({ 
          success: false, 
          error: 'Invalid recommendation type' 
        }, { status: 400 })
    }

    const processingTime = Date.now() - startTime

    return NextResponse.json({
      success: true,
      data: {
        recommendations,
        type: recRequest.type,
        count: recommendations.length,
        processingTime,
        preferences: recRequest.preferences,
        diversityFactor: recRequest.diversityFactor || 0.3
      }
    })

  } catch (error) {
    console.error('Recommendation API error:', error)
    return NextResponse.json({ 
      success: false, 
      error: 'Failed to generate recommendations' 
    }, { status: 500 })
  }
}

/**
 * Generate quiz-based recommendations using preference scores
 */
async function generateQuizBasedRecommendations(
  supabase: any,
  request: RecommendationRequest
): Promise<RecommendationResult[]> {
  const preferences = request.preferences || {}
  const limit = Math.min(request.limit || 10, 20)

  // Build preference-based scoring query
  let query = supabase
    .from('fragrances')
    .select(`
      id,
      name,
      slug,
      gender,
      top_notes,
      middle_notes,
      base_notes,
      accords,
      rating_value,
      rating_count,
      popularity_score,
      brands!inner(name, slug)
    `)
    .eq('is_available', true)
    .eq('is_discontinued', false)

  // Apply filters
  if (request.filters) {
    if (request.filters.gender?.length) {
      query = query.in('gender', request.filters.gender)
    }
    if (request.filters.priceRange?.length) {
      query = query.in('price_range', request.filters.priceRange)
    }
  }

  const { data: fragrances, error } = await query
    .order('popularity_score', { ascending: false })
    .limit(limit * 2) // Get more to apply preference scoring

  if (error) {
    throw error
  }

  if (!fragrances || fragrances.length === 0) {
    return []
  }

  // Score fragrances based on preferences
  const scoredFragrances = fragrances.map((fragrance: any) => {
    let score = 0
    const reasons: string[] = []

    // Accord-based scoring
    const accords = fragrance.accords || []
    if (accords.includes('fresh') && preferences.fresh) {
      score += preferences.fresh * 0.3
      reasons.push('Matches your fresh preference')
    }
    if (accords.includes('floral') && preferences.floral) {
      score += preferences.floral * 0.3  
      reasons.push('Matches your floral preference')
    }
    if (accords.includes('woody') && preferences.woody) {
      score += preferences.woody * 0.3
      reasons.push('Matches your woody preference')
    }
    if (accords.includes('oriental') && preferences.oriental) {
      score += preferences.oriental * 0.3
      reasons.push('Matches your oriental preference')
    }

    // Rating boost
    const ratingBoost = (fragrance.rating_value || 0) / 5.0 * 0.2
    score += ratingBoost
    if (fragrance.rating_value >= 4.0) {
      reasons.push('Highly rated by users')
    }

    // Popularity boost
    const popularityBoost = Math.min((fragrance.rating_count || 0) / 1000, 0.1)
    score += popularityBoost

    return {
      ...fragrance,
      score,
      reasons
    }
  })

  // Apply diversity factor
  const diversityFactor = request.diversityFactor || 0.3
  const sortedByScore = scoredFragrances
    .sort((a: any, b: any) => b.score - a.score)
    .slice(0, Math.max(Math.round(limit * (1 - diversityFactor)), 1))

  const diverseResults = scoredFragrances
    .filter((f: any) => !sortedByScore.includes(f))
    .sort(() => Math.random() - 0.5)
    .slice(0, Math.round(limit * diversityFactor))

  const finalResults = [...sortedByScore, ...diverseResults]
    .sort((a: any, b: any) => b.score - a.score)
    .slice(0, limit)

  return finalResults.map(fragrance => ({
    id: fragrance.id,
    name: fragrance.name,
    slug: fragrance.slug,
    brand: {
      name: fragrance.brands.name,
      slug: fragrance.brands.slug
    },
    rating: {
      value: fragrance.rating_value || 0,
      count: fragrance.rating_count || 0
    },
    gender: fragrance.gender,
    topNotes: fragrance.top_notes || [],
    confidence: Math.min(fragrance.score, 1.0),
    reasons: fragrance.reasons
  }))
}

/**
 * Generate similarity-based recommendations using vector embeddings
 */
async function generateSimilarityRecommendations(
  supabase: any,
  request: RecommendationRequest
): Promise<RecommendationResult[]> {
  if (!request.baseFragranceId) {
    throw new Error('Base fragrance ID required for similarity recommendations')
  }

  const limit = Math.min(request.limit || 10, 20)

  // Get base fragrance embedding
  const { data: baseFragrance, error: baseError } = await supabase
    .from('fragrances')
    .select('id, name, embedding')
    .eq('id', request.baseFragranceId)
    .single()

  if (baseError || !baseFragrance?.embedding) {
    throw new Error('Base fragrance not found or missing embedding')
  }

  // Find similar fragrances using vector similarity
  const { data: similarFragrances, error: similarError } = await supabase
    .rpc('similarity_search_fragrances', {
      query_embedding: baseFragrance.embedding,
      similarity_threshold: 0.7,
      limit_results: limit
    })

  if (similarError) {
    console.warn('Vector similarity function not available, falling back to basic similarity')
    
    // Fallback: Use accent/note matching
    const { data: fallbackResults, error: fallbackError } = await supabase
      .from('fragrances')
      .select(`
        id, name, slug, gender, top_notes, accords, rating_value, rating_count,
        brands!inner(name, slug)
      `)
      .overlaps('accords', baseFragrance.accords || [])
      .neq('id', request.baseFragranceId)
      .eq('is_available', true)
      .order('rating_value', { ascending: false })
      .limit(limit)

    if (fallbackError) {
      throw fallbackError
    }

    return (fallbackResults || []).map((fragrance: any, index: number) => ({
      id: fragrance.id,
      name: fragrance.name,
      slug: fragrance.slug,
      brand: {
        name: fragrance.brands.name,
        slug: fragrance.brands.slug
      },
      rating: {
        value: fragrance.rating_value || 0,
        count: fragrance.rating_count || 0
      },
      gender: fragrance.gender,
      topNotes: fragrance.top_notes || [],
      confidence: Math.max(0.8 - (index * 0.1), 0.3),
      reasons: ['Similar fragrance family', 'Comparable user ratings'],
      similarityScore: Math.max(0.9 - (index * 0.05), 0.6)
    }))
  }

  // Process vector similarity results
  return (similarFragrances || []).map((result: any) => ({
    id: result.fragrance_id,
    name: result.name,
    slug: result.slug || result.fragrance_id,
    brand: {
      name: result.brand_name,
      slug: result.brand_name?.toLowerCase().replace(/\s+/g, '-') || ''
    },
    rating: {
      value: 0, // Would be included in similarity function
      count: 0
    },
    gender: result.gender_target || 'unisex',
    topNotes: [],
    confidence: result.similarity_score || 0.8,
    reasons: ['Vector similarity match', 'AI-recommended based on fragrance profile'],
    similarityScore: result.similarity_score || 0.8
  }))
}

/**
 * Generate hybrid recommendations (quiz + similarity)
 */
async function generateHybridRecommendations(
  supabase: any,
  request: RecommendationRequest
): Promise<RecommendationResult[]> {
  const limit = Math.min(request.limit || 10, 20)
  const halfLimit = Math.ceil(limit / 2)

  // Get quiz-based recommendations
  const quizRecs = await generateQuizBasedRecommendations(supabase, {
    ...request,
    limit: halfLimit
  })

  // Get similarity recommendations if base fragrance provided
  let similarityRecs: RecommendationResult[] = []
  if (request.baseFragranceId) {
    try {
      similarityRecs = await generateSimilarityRecommendations(supabase, {
        ...request,
        limit: limit - quizRecs.length
      })
    } catch (error) {
      console.warn('Similarity recommendations failed, using only quiz-based')
    }
  }

  // Combine and deduplicate
  const combinedResults = [...quizRecs, ...similarityRecs]
  const uniqueResults = combinedResults.filter((rec, index, arr) => 
    arr.findIndex(r => r.id === rec.id) === index
  )

  // Sort by confidence and return
  return uniqueResults
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, limit)
    .map(rec => ({
      ...rec,
      reasons: [...rec.reasons, 'Hybrid AI recommendation']
    }))
}