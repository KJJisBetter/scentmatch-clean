# API Specification

This is the API specification for the spec detailed in @.agent-os/specs/2025-09-03-supabase-database-foundation/spec.md

> Created: 2025-09-03
> Version: 1.0.0

## Endpoints

### Search APIs

#### GET /api/search/fragrances
**Purpose**: Vector similarity search with filters
**Integration**: Fuse.js + pgvector + @supabase/ssr

**Parameters**:
```typescript
query: string                    // Search query
filters?: {
  brand_ids?: string[]          // Brand filter
  fragrance_family_ids?: string[] // Family filter  
  note_ids?: string[]           // Note filter
  accord_ids?: string[]         // Accord filter
  price_range?: [number, number] // Min/max price
  gender?: 'masculine' | 'feminine' | 'unisex'
}
limit?: number                  // Default 20, max 100
offset?: number                 // For pagination
```

**Response**:
```typescript
{
  fragrances: Array<{
    id: string
    name: string
    brand: { id: string, name: string }
    description: string
    price: number
    gender: string
    similarity_score: number    // 0-1 relevance
    fragrance_families: Array<{id: string, name: string}>
    top_notes: Array<{id: string, name: string}>
    middle_notes: Array<{id: string, name: string}>
    base_notes: Array<{id: string, name: string}>
    primary_accords: Array<{id: string, name: string}>
  }>
  total_count: number
  has_more: boolean
}
```

**Business Logic**:
- Combine vector similarity (embedding_vector) with Fuse.js text search
- Apply filters using database indices
- Return similarity scores for ranking
- Include comprehensive fragrance details for UI

#### GET /api/search/discover
**Purpose**: Filter-based fragrance discovery without search query
**Integration**: @supabase/ssr with optimized queries

**Parameters**:
```typescript
filters: {
  brand_ids?: string[]
  fragrance_family_ids?: string[]
  note_ids?: string[]
  accord_ids?: string[]
  price_range?: [number, number]
  gender?: 'masculine' | 'feminine' | 'unisex'
  popularity_threshold?: number  // Minimum rating count
}
sort_by?: 'popularity' | 'price_asc' | 'price_desc' | 'newest'
limit?: number
offset?: number
```

**Response**: Same as `/api/search/fragrances` but without similarity_score

**Business Logic**:
- Execute filtered queries with proper indexing
- Support multiple sorting methods
- Return paginated results for discovery browsing

### AI Recommendation APIs

#### POST /api/ai/quiz/process
**Purpose**: Process personality quiz responses and generate profile
**Integration**: UnifiedRecommendationEngine + @supabase/ssr

**Parameters**:
```typescript
{
  user_id?: string              // Optional for anonymous users
  quiz_responses: Array<{
    question_id: string
    response_value: number      // Normalized 0-1 scale
  }>
  quiz_version: string          // For tracking quiz iterations
}
```

**Response**:
```typescript
{
  profile_id: string
  personality_scores: {
    sophistication: number      // 0-1 scale
    boldness: number
    freshness: number
    warmth: number
    complexity: number
  }
  preference_weights: {
    fragrance_family_weights: Record<string, number>
    note_category_weights: Record<string, number>
    accord_weights: Record<string, number>
  }
  confidence_score: number      // 0-1 reliability
}
```

**Business Logic**:
- Process quiz responses using UnifiedRecommendationEngine algorithms
- Generate personality dimension scores
- Calculate preference weights for recommendation system
- Store anonymous profiles for non-authenticated users
- Return confidence score based on response consistency

#### POST /api/ai/recommendations/generate
**Purpose**: Generate AI-powered fragrance recommendations
**Integration**: UnifiedRecommendationEngine + pgvector + @supabase/ssr

**Parameters**:
```typescript
{
  profile_id: string
  context?: {
    occasion?: string           // 'daily' | 'evening' | 'special'
    season?: string            // 'spring' | 'summer' | 'fall' | 'winter'
    mood?: string              // 'confident' | 'romantic' | 'fresh'
  }
  exclude_fragrance_ids?: string[] // Previously recommended
  limit?: number               // Default 10
}
```

**Response**:
```typescript
{
  recommendations: Array<{
    fragrance: {
      id: string
      name: string
      brand: { id: string, name: string }
      description: string
      price: number
      // ... full fragrance details
    }
    recommendation_score: number  // 0-1 match confidence
    reasoning: {
      personality_match: number   // How well it matches personality
      preference_alignment: number // Alignment with stated preferences
      contextual_fit: number     // Fit for occasion/season/mood
      novelty_factor: number     // Introduces new elements
    }
    explanation: string          // Human-readable reasoning
  }>
  profile_confidence: number     // Current profile reliability
}
```

**Business Logic**:
- Use UnifiedRecommendationEngine for scoring algorithm
- Combine personality scores with preference weights
- Apply contextual adjustments (occasion, season, mood)
- Balance familiarity with discovery (novelty factor)
- Generate explanatory text for recommendations
- Filter out previously recommended fragrances

#### POST /api/ai/feedback/learn
**Purpose**: Process user feedback to improve recommendations
**Integration**: UnifiedRecommendationEngine + @supabase/ssr

**Parameters**:
```typescript
{
  profile_id: string
  fragrance_id: string
  feedback_type: 'like' | 'dislike' | 'love' | 'not_for_me'
  interaction_context?: {
    recommendation_id?: string   // If from recommendation
    discovery_method?: string    // 'search' | 'browse' | 'recommended'
  }
  explicit_feedback?: {
    rating?: number             // 1-5 stars
    notes?: string              // User comments
  }
}
```

**Response**:
```typescript
{
  success: boolean
  updated_profile: {
    personality_scores: Record<string, number>
    preference_weights: Record<string, number>
    confidence_score: number
  }
  learning_impact: {
    dimension_changes: Record<string, number> // How much each dimension changed
    confidence_improvement: number           // Confidence increase
  }
}
```

**Business Logic**:
- Update preference weights based on feedback type
- Adjust personality dimensions using fragrance characteristics
- Improve recommendation accuracy through reinforcement learning
- Track feedback patterns for system improvements
- Increase profile confidence with consistent feedback

### Data Management APIs

#### POST /api/admin/fragrances/import
**Purpose**: Import fragrance data with vector embedding generation
**Integration**: UnifiedRecommendationEngine + @supabase/ssr
**Access**: Admin only

**Parameters**:
```typescript
{
  fragrances: Array<{
    name: string
    brand_id: string
    description: string
    price: number
    gender: string
    fragrance_family_ids: string[]
    notes: {
      top: string[]
      middle: string[]
      base: string[]
    }
    accords: string[]
    external_ids?: Record<string, string> // Third-party IDs
  }>
  batch_id: string                      // For tracking imports
}
```

**Response**:
```typescript
{
  imported_count: number
  failed_count: number
  errors: Array<{
    index: number
    error: string
    fragrance_data: any
  }>
  embedding_jobs: string[]              // Background job IDs
}
```

**Business Logic**:
- Validate fragrance data structure
- Insert fragrances with related data (brands, notes, families)
- Queue vector embedding generation jobs
- Handle duplicate detection
- Return detailed import results

#### POST /api/admin/embeddings/generate
**Purpose**: Generate or update vector embeddings for fragrances
**Integration**: UnifiedRecommendationEngine + pgvector
**Access**: Admin only

**Parameters**:
```typescript
{
  fragrance_ids?: string[]              // Specific fragrances, or all if empty
  force_regenerate?: boolean            // Overwrite existing embeddings
}
```

**Response**:
```typescript
{
  processed_count: number
  updated_count: number
  job_id: string                        // Background processing ID
  estimated_completion: string          // ISO timestamp
}
```

**Business Logic**:
- Generate embeddings using UnifiedRecommendationEngine
- Update fragrance records with embedding_vector
- Process in batches to avoid timeouts
- Skip existing embeddings unless force_regenerate = true

## Controllers

### SearchController (`/api/search/*`)
**Dependencies**: 
- Fuse.js for text search
- @supabase/ssr for database queries
- pgvector for similarity search

**Methods**:
- `searchFragrances()`: Hybrid text + vector search
- `discoverFragrances()`: Filter-based discovery
- `buildSearchQuery()`: Construct optimized SQL
- `combineSearchResults()`: Merge text and vector results
- `applyFilters()`: Add WHERE clauses for filters

### AIController (`/api/ai/*`)
**Dependencies**:
- UnifiedRecommendationEngine for ML operations
- @supabase/ssr for profile storage
- Vector similarity calculations

**Methods**:
- `processQuiz()`: Quiz response analysis
- `generateRecommendations()`: AI-powered matching
- `processFeedback()`: Learning from user interactions
- `updateProfile()`: Adjust user preferences
- `calculatePersonalityScores()`: Quiz -> personality mapping

### AdminController (`/api/admin/*`)
**Dependencies**:
- @supabase/ssr for data operations
- UnifiedRecommendationEngine for embeddings
- Background job processing

**Methods**:
- `importFragrances()`: Bulk data import
- `generateEmbeddings()`: Vector generation
- `validateImportData()`: Data structure validation
- `queueEmbeddingJobs()`: Background processing
- `trackImportProgress()`: Job status monitoring

## Error Handling

### Standard Error Response
```typescript
{
  error: {
    code: string                        // ERROR_CODE
    message: string                     // Human-readable message
    details?: any                       // Additional error context
  }
  request_id: string                    // For debugging
}
```

### Error Codes
- `INVALID_PARAMETERS`: Missing or invalid request parameters
- `DATABASE_ERROR`: Supabase operation failed
- `AI_SERVICE_ERROR`: UnifiedRecommendationEngine failure
- `SEARCH_SERVICE_ERROR`: Fuse.js or vector search failure
- `RATE_LIMIT_EXCEEDED`: Too many requests
- `UNAUTHORIZED`: Authentication required
- `PROFILE_NOT_FOUND`: Invalid profile_id
- `FRAGRANCE_NOT_FOUND`: Invalid fragrance_id

### Error Handling Strategy
- Log all errors with request context
- Return appropriate HTTP status codes
- Provide actionable error messages
- Include request_id for debugging
- Graceful degradation for AI service failures
- Retry logic for transient database errors

## Integration Notes

### Next.js API Routes Structure
```
/pages/api/
├── search/
│   ├── fragrances.ts
│   └── discover.ts
├── ai/
│   ├── quiz/
│   │   └── process.ts
│   ├── recommendations/
│   │   └── generate.ts
│   └── feedback/
│       └── learn.ts
└── admin/
    ├── fragrances/
    │   └── import.ts
    └── embeddings/
        └── generate.ts
```

### @supabase/ssr Integration
- Use `createServerClient()` in all API routes
- Implement proper error handling for database operations
- Utilize connection pooling for high-traffic endpoints
- Apply row-level security policies where applicable

### UnifiedRecommendationEngine Integration
- Initialize engine with Supabase client
- Handle AI service failures gracefully
- Implement caching for expensive operations
- Monitor AI operation performance and costs