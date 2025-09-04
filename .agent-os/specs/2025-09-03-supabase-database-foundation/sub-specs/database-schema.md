# Database Schema

This is the database schema implementation for the spec detailed in @.agent-os/specs/2025-09-03-supabase-database-foundation/spec.md

> Created: 2025-09-03
> Version: 1.0.0

## Schema Overview

The ScentMatch database foundation is built on PostgreSQL with Supabase Auth integration, supporting both anonymous guest users and authenticated users through a seamless conversion workflow. The schema is optimized for fragrance discovery, AI-powered recommendations, and personalized user collections.

### Core Design Principles

1. **Guest-to-Auth Migration**: Anonymous sessions can be seamlessly converted to authenticated user accounts
2. **Vector-Powered AI**: pgvector integration for embeddings-based fragrance recommendations
3. **Performance First**: Strategic indexing for full-text search, JSONB queries, and vector similarity
4. **Data Integrity**: Comprehensive foreign key constraints and validation rules
5. **Extensibility**: Clean foundation for Phase 2/3 feature additions

## Migration Structure

The database schema is implemented across 6 domain-specific migration files:

```
001_core_users_auth.sql     - Authentication and session management
002_fragrance_catalog.sql   - Brands, fragrances, and vector embeddings
003_quiz_system.sql         - Quiz questions, responses, and results
004_recommendations.sql     - AI recommendations and user preferences
005_collections.sql         - User collections and organization
006_import_fragrance_data.sql - Data import and seeding
```

## Schema Changes

### Migration 001: Core Users & Authentication (`001_core_users_auth.sql`)

#### Users Table Enhancement
```sql
-- Extend Supabase auth.users with application-specific data
CREATE TABLE public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  avatar_url text,
  
  -- Application-specific fields
  preferences jsonb DEFAULT '{}',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  last_active_at timestamptz DEFAULT now(),
  
  -- User settings
  email_notifications boolean DEFAULT true,
  marketing_emails boolean DEFAULT false,
  privacy_level text DEFAULT 'private' CHECK (privacy_level IN ('private', 'public', 'friends')),
  
  -- Soft delete support
  deleted_at timestamptz,
  
  CONSTRAINT valid_preferences CHECK (jsonb_typeof(preferences) = 'object')
);

-- Indexes for performance
CREATE INDEX idx_users_email ON public.users(email) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_last_active ON public.users(last_active_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_created_at ON public.users(created_at DESC);
CREATE INDEX idx_users_preferences_gin ON public.users USING gin(preferences) WHERE deleted_at IS NULL;

-- Updated timestamp trigger
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_updated_at 
  BEFORE UPDATE ON public.users 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

#### Anonymous Session Management
```sql
-- Support for anonymous user sessions and guest-to-auth conversion
CREATE TABLE public.user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  session_token text UNIQUE NOT NULL,
  
  -- Session metadata
  ip_address inet,
  user_agent text,
  country_code text,
  
  -- Guest user data (transferred on authentication)
  guest_data jsonb DEFAULT '{}',
  
  -- Session lifecycle
  created_at timestamptz DEFAULT now(),
  last_activity_at timestamptz DEFAULT now(),
  expires_at timestamptz DEFAULT (now() + interval '30 days'),
  converted_at timestamptz, -- When guest converted to authenticated user
  
  -- Status tracking
  is_active boolean DEFAULT true,
  
  CONSTRAINT valid_guest_data CHECK (jsonb_typeof(guest_data) = 'object'),
  CONSTRAINT valid_expiry CHECK (expires_at > created_at)
);

-- Indexes for session management
CREATE INDEX idx_sessions_token ON public.user_sessions(session_token) WHERE is_active = true;
CREATE INDEX idx_sessions_user_id ON public.user_sessions(user_id) WHERE is_active = true;
CREATE INDEX idx_sessions_expires ON public.user_sessions(expires_at) WHERE is_active = true;
CREATE INDEX idx_sessions_last_activity ON public.user_sessions(last_activity_at DESC) WHERE is_active = true;
CREATE INDEX idx_sessions_guest_data_gin ON public.user_sessions USING gin(guest_data) WHERE user_id IS NULL;

-- Cleanup expired sessions
CREATE OR REPLACE FUNCTION cleanup_expired_sessions()
RETURNS void AS $$
BEGIN
  UPDATE public.user_sessions 
  SET is_active = false 
  WHERE expires_at < now() AND is_active = true;
END;
$$ LANGUAGE plpgsql;
```

### Migration 002: Fragrance Catalog (`002_fragrance_catalog.sql`)

#### Brands Table
```sql
CREATE TABLE public.brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  description text,
  founded_year integer,
  country_of_origin text,
  
  -- Brand metadata
  logo_url text,
  website_url text,
  is_niche boolean DEFAULT false,
  is_designer boolean DEFAULT false,
  
  -- Search and categorization
  search_vector tsvector GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, ''))
  ) STORED,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  CONSTRAINT valid_founded_year CHECK (founded_year > 1800 AND founded_year <= EXTRACT(YEAR FROM now())),
  CONSTRAINT valid_urls CHECK (
    (logo_url IS NULL OR logo_url ~ '^https?://') AND
    (website_url IS NULL OR website_url ~ '^https?://')
  )
);

-- Indexes for brands
CREATE INDEX idx_brands_name ON public.brands(name);
CREATE INDEX idx_brands_slug ON public.brands(slug);
CREATE INDEX idx_brands_search_vector_gin ON public.brands USING gin(search_vector);
CREATE INDEX idx_brands_niche ON public.brands(is_niche) WHERE is_niche = true;
CREATE INDEX idx_brands_designer ON public.brands(is_designer) WHERE is_designer = true;
CREATE INDEX idx_brands_country ON public.brands(country_of_origin);

CREATE TRIGGER brands_updated_at 
  BEFORE UPDATE ON public.brands 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

#### Fragrances Table with Vector Embeddings
```sql
-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE public.fragrances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id uuid NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  
  -- Basic fragrance information
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  launch_year integer,
  
  -- Fragrance classification
  fragrance_family text[], -- ['Floral', 'Fresh', 'Oriental', 'Woody']
  sub_family text[],
  concentration text CHECK (concentration IN ('Parfum', 'Eau de Parfum', 'Eau de Toilette', 'Eau de Cologne', 'Eau Fraiche')),
  
  -- Notes structure
  top_notes text[],
  middle_notes text[],
  base_notes text[],
  all_notes text[] GENERATED ALWAYS AS (
    array_cat(array_cat(coalesce(top_notes, '{}'), coalesce(middle_notes, '{}')), coalesce(base_notes, '{}'))
  ) STORED,
  
  -- Fragrance characteristics
  longevity_rating numeric(2,1) CHECK (longevity_rating >= 1.0 AND longevity_rating <= 5.0),
  sillage_rating numeric(2,1) CHECK (sillage_rating >= 1.0 AND sillage_rating <= 5.0),
  price_category text CHECK (price_category IN ('Budget', 'Mid-range', 'Luxury', 'Ultra-luxury')),
  
  -- Gender and occasion
  gender_target text CHECK (gender_target IN ('Unisex', 'Masculine', 'Feminine', 'Male-leaning', 'Female-leaning')),
  occasion_tags text[], -- ['Work', 'Evening', 'Casual', 'Special Occasion', 'Summer', 'Winter']
  season_tags text[],   -- ['Spring', 'Summer', 'Fall', 'Winter']
  time_of_day text[],   -- ['Morning', 'Afternoon', 'Evening', 'Night']
  
  -- AI and search optimization
  embedding vector(1536), -- OpenAI text-embedding-3-small dimensions
  search_vector tsvector GENERATED ALWAYS AS (
    to_tsvector('english', 
      coalesce(name, '') || ' ' || 
      coalesce(description, '') || ' ' ||
      array_to_string(coalesce(all_notes, '{}'), ' ')
    )
  ) STORED,
  
  -- Metadata
  image_url text,
  is_discontinued boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  -- Constraints
  CONSTRAINT fragrance_brand_name_unique UNIQUE (brand_id, name),
  CONSTRAINT valid_launch_year CHECK (launch_year > 1800 AND launch_year <= EXTRACT(YEAR FROM now()) + 2),
  CONSTRAINT valid_image_url CHECK (image_url IS NULL OR image_url ~ '^https?://'),
  CONSTRAINT valid_notes_not_empty CHECK (
    coalesce(array_length(top_notes, 1), 0) + 
    coalesce(array_length(middle_notes, 1), 0) + 
    coalesce(array_length(base_notes, 1), 0) > 0
  )
);

-- Performance indexes for fragrances
CREATE INDEX idx_fragrances_brand_id ON public.fragrances(brand_id);
CREATE INDEX idx_fragrances_name ON public.fragrances(name);
CREATE INDEX idx_fragrances_slug ON public.fragrances(slug);
CREATE INDEX idx_fragrances_launch_year ON public.fragrances(launch_year DESC);
CREATE INDEX idx_fragrances_concentration ON public.fragrances(concentration);
CREATE INDEX idx_fragrances_gender_target ON public.fragrances(gender_target);
CREATE INDEX idx_fragrances_price_category ON public.fragrances(price_category);

-- Array and JSONB indexes
CREATE INDEX idx_fragrances_fragrance_family_gin ON public.fragrances USING gin(fragrance_family);
CREATE INDEX idx_fragrances_all_notes_gin ON public.fragrances USING gin(all_notes);
CREATE INDEX idx_fragrances_occasion_tags_gin ON public.fragrances USING gin(occasion_tags);
CREATE INDEX idx_fragrances_season_tags_gin ON public.fragrances USING gin(season_tags);

-- Full-text search index
CREATE INDEX idx_fragrances_search_vector_gin ON public.fragrances USING gin(search_vector);

-- Vector similarity index (HNSW for performance)
CREATE INDEX idx_fragrances_embedding_hnsw ON public.fragrances 
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- Alternative vector index (IVF for different query patterns)
CREATE INDEX idx_fragrances_embedding_ivf ON public.fragrances 
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

CREATE TRIGGER fragrances_updated_at 
  BEFORE UPDATE ON public.fragrances 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

### Migration 003: Quiz System (`003_quiz_system.sql`)

#### Quiz Questions
```sql
CREATE TABLE public.quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_text text NOT NULL,
  question_type text NOT NULL CHECK (question_type IN ('multiple_choice', 'scale', 'multi_select', 'text')),
  category text NOT NULL, -- 'preferences', 'lifestyle', 'experience_level'
  
  -- Question configuration
  options jsonb, -- For multiple choice/multi-select questions
  scale_min integer, -- For scale questions
  scale_max integer, -- For scale questions
  scale_labels jsonb, -- Labels for scale endpoints
  
  -- Question metadata
  display_order integer NOT NULL,
  is_required boolean DEFAULT true,
  is_active boolean DEFAULT true,
  
  -- Conditional logic (for future extensibility)
  show_if_conditions jsonb DEFAULT '{}',
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  CONSTRAINT valid_options CHECK (
    (question_type IN ('multiple_choice', 'multi_select') AND options IS NOT NULL) OR
    (question_type NOT IN ('multiple_choice', 'multi_select'))
  ),
  CONSTRAINT valid_scale CHECK (
    (question_type = 'scale' AND scale_min IS NOT NULL AND scale_max IS NOT NULL AND scale_min < scale_max) OR
    (question_type != 'scale')
  ),
  CONSTRAINT valid_display_order CHECK (display_order > 0)
);

-- Indexes for quiz questions
CREATE INDEX idx_quiz_questions_category ON public.quiz_questions(category);
CREATE INDEX idx_quiz_questions_display_order ON public.quiz_questions(display_order);
CREATE INDEX idx_quiz_questions_active ON public.quiz_questions(is_active) WHERE is_active = true;
CREATE INDEX idx_quiz_questions_options_gin ON public.quiz_questions USING gin(options);

CREATE TRIGGER quiz_questions_updated_at 
  BEFORE UPDATE ON public.quiz_questions 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

#### Quiz Responses and Results
```sql
CREATE TABLE public.quiz_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.user_sessions(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  
  -- Response data
  answer_value jsonb NOT NULL,
  response_time_seconds integer, -- Time taken to answer
  
  created_at timestamptz DEFAULT now(),
  
  CONSTRAINT quiz_response_unique UNIQUE (session_id, question_id),
  CONSTRAINT valid_response_time CHECK (response_time_seconds IS NULL OR response_time_seconds > 0)
);

-- Indexes for quiz responses
CREATE INDEX idx_quiz_responses_session_id ON public.quiz_responses(session_id);
CREATE INDEX idx_quiz_responses_user_id ON public.quiz_responses(user_id);
CREATE INDEX idx_quiz_responses_question_id ON public.quiz_responses(question_id);
CREATE INDEX idx_quiz_responses_answer_gin ON public.quiz_responses USING gin(answer_value);
CREATE INDEX idx_quiz_responses_created_at ON public.quiz_responses(created_at DESC);

CREATE TABLE public.quiz_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.user_sessions(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  
  -- Quiz completion metadata
  total_questions integer NOT NULL,
  questions_answered integer NOT NULL,
  completion_percentage numeric(5,2) GENERATED ALWAYS AS (
    CASE WHEN total_questions > 0 THEN (questions_answered::numeric / total_questions::numeric) * 100 ELSE 0 END
  ) STORED,
  
  -- Processed results
  personality_profile jsonb NOT NULL DEFAULT '{}',
  preference_weights jsonb NOT NULL DEFAULT '{}',
  recommended_families text[],
  recommended_notes text[],
  
  -- Quiz session timing
  started_at timestamptz NOT NULL,
  completed_at timestamptz,
  total_time_seconds integer,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  CONSTRAINT quiz_result_session_unique UNIQUE (session_id),
  CONSTRAINT valid_completion CHECK (questions_answered <= total_questions),
  CONSTRAINT valid_timing CHECK (completed_at IS NULL OR completed_at >= started_at),
  CONSTRAINT valid_total_time CHECK (total_time_seconds IS NULL OR total_time_seconds > 0)
);

-- Indexes for quiz results
CREATE INDEX idx_quiz_results_session_id ON public.quiz_results(session_id);
CREATE INDEX idx_quiz_results_user_id ON public.quiz_results(user_id);
CREATE INDEX idx_quiz_results_completion ON public.quiz_results(completion_percentage DESC);
CREATE INDEX idx_quiz_results_completed_at ON public.quiz_results(completed_at DESC);
CREATE INDEX idx_quiz_results_personality_gin ON public.quiz_results USING gin(personality_profile);
CREATE INDEX idx_quiz_results_preferences_gin ON public.quiz_results USING gin(preference_weights);
CREATE INDEX idx_quiz_results_families_gin ON public.quiz_results USING gin(recommended_families);

CREATE TRIGGER quiz_results_updated_at 
  BEFORE UPDATE ON public.quiz_results 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

### Migration 004: Recommendations Engine (`004_recommendations.sql`)

#### User Preferences with Vector Embeddings
```sql
CREATE TABLE public.user_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.user_sessions(id) ON DELETE CASCADE,
  
  -- Preference vectors and weights
  preference_embedding vector(256), -- Smaller dimension for user preferences
  fragrance_family_weights jsonb DEFAULT '{}',
  note_preferences jsonb DEFAULT '{}', -- Positive and negative note preferences
  occasion_weights jsonb DEFAULT '{}',
  season_weights jsonb DEFAULT '{}',
  
  -- Behavioral preferences
  preferred_concentration text[],
  preferred_price_range text[],
  preferred_longevity_min numeric(2,1),
  preferred_sillage_min numeric(2,1),
  
  -- Learning and adaptation
  confidence_score numeric(3,2) DEFAULT 0.50, -- How confident we are in these preferences
  last_updated_from text DEFAULT 'quiz', -- 'quiz', 'ratings', 'interactions'
  update_count integer DEFAULT 1,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  CONSTRAINT user_or_session_required CHECK (user_id IS NOT NULL OR session_id IS NOT NULL),
  CONSTRAINT valid_confidence CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
  CONSTRAINT valid_longevity_min CHECK (preferred_longevity_min IS NULL OR (preferred_longevity_min >= 1.0 AND preferred_longevity_min <= 5.0)),
  CONSTRAINT valid_sillage_min CHECK (preferred_sillage_min IS NULL OR (preferred_sillage_min >= 1.0 AND preferred_sillage_min <= 5.0))
);

-- Unique constraint ensuring one preference per user/session
CREATE UNIQUE INDEX idx_user_preferences_user_id ON public.user_preferences(user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX idx_user_preferences_session_id ON public.user_preferences(session_id) WHERE session_id IS NOT NULL AND user_id IS NULL;

-- Performance indexes
CREATE INDEX idx_user_preferences_confidence ON public.user_preferences(confidence_score DESC);
CREATE INDEX idx_user_preferences_updated_at ON public.user_preferences(updated_at DESC);
CREATE INDEX idx_user_preferences_embedding_hnsw ON public.user_preferences 
  USING hnsw (preference_embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- JSONB indexes for preference analysis
CREATE INDEX idx_user_preferences_family_weights_gin ON public.user_preferences USING gin(fragrance_family_weights);
CREATE INDEX idx_user_preferences_note_preferences_gin ON public.user_preferences USING gin(note_preferences);
CREATE INDEX idx_user_preferences_occasion_weights_gin ON public.user_preferences USING gin(occasion_weights);

CREATE TRIGGER user_preferences_updated_at 
  BEFORE UPDATE ON public.user_preferences 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

#### Recommendations Storage
```sql
CREATE TABLE public.recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.user_sessions(id) ON DELETE CASCADE,
  fragrance_id uuid NOT NULL REFERENCES public.fragrances(id) ON DELETE CASCADE,
  
  -- Recommendation scoring
  similarity_score numeric(5,4) NOT NULL, -- 0.0000 to 1.0000
  recommendation_reason text, -- Human-readable explanation
  algorithm_version text NOT NULL DEFAULT 'v1.0',
  
  -- Recommendation metadata
  recommendation_type text NOT NULL DEFAULT 'discovery' CHECK (recommendation_type IN ('discovery', 'similar', 'complementary', 'seasonal', 'trending')),
  context_data jsonb DEFAULT '{}', -- Additional context that led to this recommendation
  
  -- User interaction tracking
  shown_at timestamptz DEFAULT now(),
  clicked_at timestamptz,
  dismissed_at timestamptz,
  
  -- Recommendation lifecycle
  is_active boolean DEFAULT true,
  expires_at timestamptz DEFAULT (now() + interval '7 days'),
  
  created_at timestamptz DEFAULT now(),
  
  CONSTRAINT user_or_session_required_rec CHECK (user_id IS NOT NULL OR session_id IS NOT NULL),
  CONSTRAINT valid_similarity_score CHECK (similarity_score >= 0.0 AND similarity_score <= 1.0),
  CONSTRAINT valid_expires CHECK (expires_at > created_at)
);

-- Unique constraint to prevent duplicate recommendations
CREATE UNIQUE INDEX idx_recommendations_user_fragrance ON public.recommendations(user_id, fragrance_id) 
  WHERE user_id IS NOT NULL AND is_active = true;
CREATE UNIQUE INDEX idx_recommendations_session_fragrance ON public.recommendations(session_id, fragrance_id) 
  WHERE session_id IS NOT NULL AND user_id IS NULL AND is_active = true;

-- Performance indexes
CREATE INDEX idx_recommendations_user_id ON public.recommendations(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_recommendations_session_id ON public.recommendations(session_id) WHERE session_id IS NOT NULL;
CREATE INDEX idx_recommendations_fragrance_id ON public.recommendations(fragrance_id);
CREATE INDEX idx_recommendations_similarity_score ON public.recommendations(similarity_score DESC) WHERE is_active = true;
CREATE INDEX idx_recommendations_recommendation_type ON public.recommendations(recommendation_type) WHERE is_active = true;
CREATE INDEX idx_recommendations_shown_at ON public.recommendations(shown_at DESC) WHERE is_active = true;
CREATE INDEX idx_recommendations_expires_at ON public.recommendations(expires_at) WHERE is_active = true;
CREATE INDEX idx_recommendations_context_gin ON public.recommendations USING gin(context_data);

-- Cleanup expired recommendations
CREATE OR REPLACE FUNCTION cleanup_expired_recommendations()
RETURNS void AS $$
BEGIN
  UPDATE public.recommendations 
  SET is_active = false 
  WHERE expires_at < now() AND is_active = true;
END;
$$ LANGUAGE plpgsql;
```

#### Recommendation Feedback
```sql
CREATE TABLE public.recommendation_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recommendation_id uuid NOT NULL REFERENCES public.recommendations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  session_id uuid REFERENCES public.user_sessions(id) ON DELETE SET NULL,
  
  -- Feedback data
  feedback_type text NOT NULL CHECK (feedback_type IN ('like', 'dislike', 'not_interested', 'inappropriate', 'already_own')),
  feedback_strength numeric(2,1) CHECK (feedback_strength >= 1.0 AND feedback_strength <= 5.0),
  feedback_notes text,
  
  created_at timestamptz DEFAULT now(),
  
  CONSTRAINT rec_feedback_unique UNIQUE (recommendation_id, session_id)
);

-- Indexes for feedback analysis
CREATE INDEX idx_rec_feedback_recommendation_id ON public.recommendation_feedback(recommendation_id);
CREATE INDEX idx_rec_feedback_user_id ON public.recommendation_feedback(user_id);
CREATE INDEX idx_rec_feedback_session_id ON public.recommendation_feedback(session_id);
CREATE INDEX idx_rec_feedback_type ON public.recommendation_feedback(feedback_type);
CREATE INDEX idx_rec_feedback_strength ON public.recommendation_feedback(feedback_strength DESC);
CREATE INDEX idx_rec_feedback_created_at ON public.recommendation_feedback(created_at DESC);
```

### Migration 005: Collections System (`005_collections.sql`)

#### User Collections
```sql
CREATE TABLE public.user_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  
  -- Collection metadata
  name text NOT NULL,
  description text,
  is_public boolean DEFAULT false,
  is_wishlist boolean DEFAULT false, -- Special marker for wishlist collections
  
  -- Collection customization
  color_theme text DEFAULT 'default',
  icon text DEFAULT 'collection',
  tags text[] DEFAULT '{}',
  
  -- Collection stats (computed)
  item_count integer DEFAULT 0,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  CONSTRAINT collection_name_user_unique UNIQUE (user_id, name),
  CONSTRAINT valid_color_theme CHECK (color_theme IN ('default', 'red', 'blue', 'green', 'purple', 'orange', 'pink')),
  CONSTRAINT non_negative_item_count CHECK (item_count >= 0)
);

-- Indexes for collections
CREATE INDEX idx_user_collections_user_id ON public.user_collections(user_id);
CREATE INDEX idx_user_collections_public ON public.user_collections(is_public) WHERE is_public = true;
CREATE INDEX idx_user_collections_wishlist ON public.user_collections(user_id) WHERE is_wishlist = true;
CREATE INDEX idx_user_collections_tags_gin ON public.user_collections USING gin(tags);
CREATE INDEX idx_user_collections_updated_at ON public.user_collections(updated_at DESC);

CREATE TRIGGER user_collections_updated_at 
  BEFORE UPDATE ON public.user_collections 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

#### Collection Items
```sql
CREATE TABLE public.collection_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id uuid NOT NULL REFERENCES public.user_collections(id) ON DELETE CASCADE,
  fragrance_id uuid NOT NULL REFERENCES public.fragrances(id) ON DELETE CASCADE,
  
  -- Item metadata
  notes text,
  rating numeric(2,1) CHECK (rating >= 1.0 AND rating <= 5.0),
  ownership_status text DEFAULT 'want' CHECK (ownership_status IN ('want', 'own', 'trying', 'finished')),
  
  -- Item organization
  position integer, -- For manual ordering within collection
  tags text[] DEFAULT '{}',
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  CONSTRAINT collection_fragrance_unique UNIQUE (collection_id, fragrance_id)
);

-- Indexes for collection items
CREATE INDEX idx_collection_items_collection_id ON public.collection_items(collection_id);
CREATE INDEX idx_collection_items_fragrance_id ON public.collection_items(fragrance_id);
CREATE INDEX idx_collection_items_ownership_status ON public.collection_items(ownership_status);
CREATE INDEX idx_collection_items_rating ON public.collection_items(rating DESC);
CREATE INDEX idx_collection_items_position ON public.collection_items(collection_id, position);
CREATE INDEX idx_collection_items_tags_gin ON public.collection_items USING gin(tags);
CREATE INDEX idx_collection_items_created_at ON public.collection_items(created_at DESC);

CREATE TRIGGER collection_items_updated_at 
  BEFORE UPDATE ON public.collection_items 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Function to update collection item count
CREATE OR REPLACE FUNCTION update_collection_item_count()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.user_collections 
    SET item_count = item_count + 1 
    WHERE id = NEW.collection_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.user_collections 
    SET item_count = item_count - 1 
    WHERE id = OLD.collection_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Triggers to maintain collection item counts
CREATE TRIGGER collection_items_count_insert 
  AFTER INSERT ON public.collection_items 
  FOR EACH ROW EXECUTE FUNCTION update_collection_item_count();

CREATE TRIGGER collection_items_count_delete 
  AFTER DELETE ON public.collection_items 
  FOR EACH ROW EXECUTE FUNCTION update_collection_item_count();
```

#### User Fragrance Interactions
```sql
CREATE TABLE public.user_fragrance_interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.user_sessions(id) ON DELETE CASCADE,
  fragrance_id uuid NOT NULL REFERENCES public.fragrances(id) ON DELETE CASCADE,
  
  -- Interaction types
  interaction_type text NOT NULL CHECK (interaction_type IN ('view', 'like', 'dislike', 'rate', 'share', 'compare')),
  
  -- Interaction data
  rating numeric(2,1) CHECK (rating >= 1.0 AND rating <= 5.0),
  review_text text,
  interaction_context jsonb DEFAULT '{}', -- Source of interaction, additional metadata
  
  -- Behavioral data
  time_spent_seconds integer,
  referrer_page text,
  
  created_at timestamptz DEFAULT now(),
  
  CONSTRAINT user_or_session_required_interaction CHECK (user_id IS NOT NULL OR session_id IS NOT NULL),
  CONSTRAINT valid_time_spent CHECK (time_spent_seconds IS NULL OR time_spent_seconds > 0),
  CONSTRAINT rating_required_for_rate CHECK (
    (interaction_type = 'rate' AND rating IS NOT NULL) OR 
    (interaction_type != 'rate')
  )
);

-- Indexes for user interactions
CREATE INDEX idx_user_interactions_user_id ON public.user_fragrance_interactions(user_id);
CREATE INDEX idx_user_interactions_session_id ON public.user_fragrance_interactions(session_id);
CREATE INDEX idx_user_interactions_fragrance_id ON public.user_fragrance_interactions(fragrance_id);
CREATE INDEX idx_user_interactions_type ON public.user_fragrance_interactions(interaction_type);
CREATE INDEX idx_user_interactions_rating ON public.user_fragrance_interactions(rating DESC) WHERE rating IS NOT NULL;
CREATE INDEX idx_user_interactions_created_at ON public.user_fragrance_interactions(created_at DESC);
CREATE INDEX idx_user_interactions_context_gin ON public.user_fragrance_interactions USING gin(interaction_context);

-- Composite indexes for recommendation engine
CREATE INDEX idx_user_interactions_user_type_fragrance ON public.user_fragrance_interactions(user_id, interaction_type, fragrance_id);
CREATE INDEX idx_user_interactions_session_type_fragrance ON public.user_fragrance_interactions(session_id, interaction_type, fragrance_id);
```

### Migration 006: Import Fragrance Data (`006_import_fragrance_data.sql`)

#### Data Import Functions
```sql
-- Function to safely import brand data
CREATE OR REPLACE FUNCTION import_brand_data(
  p_name text,
  p_description text DEFAULT NULL,
  p_country text DEFAULT NULL,
  p_founded_year integer DEFAULT NULL,
  p_is_niche boolean DEFAULT false
)
RETURNS uuid AS $$
DECLARE
  brand_id uuid;
  brand_slug text;
BEGIN
  -- Generate slug from name
  brand_slug := lower(regexp_replace(trim(p_name), '[^a-zA-Z0-9]+', '-', 'g'));
  brand_slug := trim(brand_slug, '-');
  
  -- Insert or get existing brand
  INSERT INTO public.brands (
    name, slug, description, country_of_origin, founded_year, is_niche
  ) VALUES (
    trim(p_name), brand_slug, trim(p_description), trim(p_country), p_founded_year, p_is_niche
  )
  ON CONFLICT (name) DO UPDATE SET
    description = COALESCE(EXCLUDED.description, brands.description),
    country_of_origin = COALESCE(EXCLUDED.country_of_origin, brands.country_of_origin),
    founded_year = COALESCE(EXCLUDED.founded_year, brands.founded_year),
    is_niche = COALESCE(EXCLUDED.is_niche, brands.is_niche),
    updated_at = now()
  RETURNING id INTO brand_id;
  
  RETURN brand_id;
END;
$$ LANGUAGE plpgsql;

-- Function to safely import fragrance data
CREATE OR REPLACE FUNCTION import_fragrance_data(
  p_brand_name text,
  p_fragrance_name text,
  p_description text DEFAULT NULL,
  p_launch_year integer DEFAULT NULL,
  p_concentration text DEFAULT NULL,
  p_gender_target text DEFAULT 'Unisex',
  p_fragrance_family text[] DEFAULT '{}',
  p_top_notes text[] DEFAULT '{}',
  p_middle_notes text[] DEFAULT '{}',
  p_base_notes text[] DEFAULT '{}',
  p_longevity_rating numeric DEFAULT NULL,
  p_sillage_rating numeric DEFAULT NULL,
  p_price_category text DEFAULT NULL,
  p_occasion_tags text[] DEFAULT '{}',
  p_season_tags text[] DEFAULT '{}',
  p_image_url text DEFAULT NULL
)
RETURNS uuid AS $$
DECLARE
  brand_id uuid;
  fragrance_id uuid;
  fragrance_slug text;
BEGIN
  -- Get or create brand
  SELECT id INTO brand_id FROM public.brands WHERE name = trim(p_brand_name);
  IF brand_id IS NULL THEN
    brand_id := import_brand_data(p_brand_name);
  END IF;
  
  -- Generate slug from brand and fragrance name
  fragrance_slug := lower(regexp_replace(
    trim(p_brand_name) || '-' || trim(p_fragrance_name), 
    '[^a-zA-Z0-9]+', '-', 'g'
  ));
  fragrance_slug := trim(fragrance_slug, '-');
  
  -- Insert fragrance
  INSERT INTO public.fragrances (
    brand_id, name, slug, description, launch_year, concentration, gender_target,
    fragrance_family, top_notes, middle_notes, base_notes,
    longevity_rating, sillage_rating, price_category,
    occasion_tags, season_tags, image_url
  ) VALUES (
    brand_id, trim(p_fragrance_name), fragrance_slug, trim(p_description), 
    p_launch_year, p_concentration, p_gender_target,
    p_fragrance_family, p_top_notes, p_middle_notes, p_base_notes,
    p_longevity_rating, p_sillage_rating, p_price_category,
    p_occasion_tags, p_season_tags, p_image_url
  )
  ON CONFLICT (slug) DO UPDATE SET
    description = COALESCE(EXCLUDED.description, fragrances.description),
    launch_year = COALESCE(EXCLUDED.launch_year, fragrances.launch_year),
    concentration = COALESCE(EXCLUDED.concentration, fragrances.concentration),
    fragrance_family = COALESCE(EXCLUDED.fragrance_family, fragrances.fragrance_family),
    top_notes = COALESCE(EXCLUDED.top_notes, fragrances.top_notes),
    middle_notes = COALESCE(EXCLUDED.middle_notes, fragrances.middle_notes),
    base_notes = COALESCE(EXCLUDED.base_notes, fragrances.base_notes),
    longevity_rating = COALESCE(EXCLUDED.longevity_rating, fragrances.longevity_rating),
    sillage_rating = COALESCE(EXCLUDED.sillage_rating, fragrances.sillage_rating),
    price_category = COALESCE(EXCLUDED.price_category, fragrances.price_category),
    occasion_tags = COALESCE(EXCLUDED.occasion_tags, fragrances.occasion_tags),
    season_tags = COALESCE(EXCLUDED.season_tags, fragrances.season_tags),
    image_url = COALESCE(EXCLUDED.image_url, fragrances.image_url),
    updated_at = now()
  RETURNING id INTO fragrance_id;
  
  RETURN fragrance_id;
END;
$$ LANGUAGE plpgsql;

-- Function to seed initial quiz questions
CREATE OR REPLACE FUNCTION seed_quiz_questions()
RETURNS void AS $$
BEGIN
  -- Fragrance Experience Level
  INSERT INTO public.quiz_questions (question_text, question_type, category, options, display_order) VALUES
  ('How experienced are you with fragrances?', 'multiple_choice', 'experience_level', 
   '["I''m new to fragrances", "I know some basics", "I''m quite knowledgeable", "I''m a fragrance enthusiast"]', 1);
   
  -- Scent Preferences
  INSERT INTO public.quiz_questions (question_text, question_type, category, options, display_order) VALUES
  ('Which scent families appeal to you most? (Select all that apply)', 'multi_select', 'preferences',
   '["Fresh & Clean", "Floral & Feminine", "Woody & Warm", "Spicy & Oriental", "Citrus & Energizing", "Gourmand & Sweet"]', 2);
   
  -- Occasion Preferences  
  INSERT INTO public.quiz_questions (question_text, question_type, category, options, display_order) VALUES
  ('When do you primarily want to wear fragrance?', 'multi_select', 'lifestyle',
   '["Daily work/office", "Evening out", "Special occasions", "Casual weekends", "Date nights", "Exercise/active"]', 3);
   
  -- Season Preferences
  INSERT INTO public.quiz_questions (question_text, question_type, category, options, display_order) VALUES
  ('Which seasons do you want this fragrance for?', 'multi_select', 'preferences',
   '["Spring", "Summer", "Fall", "Winter", "Year-round"]', 4);
   
  -- Intensity Preference
  INSERT INTO public.quiz_questions (question_text, question_type, category, scale_min, scale_max, scale_labels, display_order) VALUES
  ('How strong do you prefer your fragrances?', 'scale', 'preferences', 1, 5, 
   '{"1": "Very subtle", "3": "Moderate", "5": "Very strong"}', 5);
   
  -- Gender Preference
  INSERT INTO public.quiz_questions (question_text, question_type, category, options, display_order) VALUES
  ('What type of fragrance are you looking for?', 'multiple_choice', 'preferences',
   '["Traditionally feminine", "Traditionally masculine", "Unisex/gender-neutral", "No preference"]', 6);
   
  -- Budget Range
  INSERT INTO public.quiz_questions (question_text, question_type, category, options, display_order) VALUES
  ('What''s your budget range?', 'multiple_choice', 'lifestyle',
   '["Under $50", "$50-$100", "$100-$200", "$200+", "No budget limit"]', 7);
END;
$$ LANGUAGE plpgsql;

-- Run the quiz seeding function
SELECT seed_quiz_questions();

-- Create indexes for imported data
CREATE INDEX IF NOT EXISTS idx_brands_import_lookup ON public.brands(name, country_of_origin);
CREATE INDEX IF NOT EXISTS idx_fragrances_import_lookup ON public.fragrances(brand_id, name);
```

## Row Level Security (RLS) Policies

### Authentication and Session Security
```sql
-- Enable RLS on all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_fragrance_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_feedback ENABLE ROW LEVEL SECURITY;

-- Users: Can only access own data
CREATE POLICY "Users can view own profile" ON public.users
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Users can update own profile" ON public.users
  FOR UPDATE USING (auth.uid() = id);

-- User Sessions: Access based on session token or user ownership
CREATE POLICY "Users can access own sessions" ON public.user_sessions
  FOR ALL USING (
    auth.uid() = user_id OR 
    session_token = current_setting('app.session_token', true)
  );

-- Quiz Data: Users can access their own data or session-based data
CREATE POLICY "Quiz responses access" ON public.quiz_responses
  FOR ALL USING (
    auth.uid() = user_id OR
    session_id IN (
      SELECT id FROM public.user_sessions 
      WHERE session_token = current_setting('app.session_token', true)
    )
  );

CREATE POLICY "Quiz results access" ON public.quiz_results
  FOR ALL USING (
    auth.uid() = user_id OR
    session_id IN (
      SELECT id FROM public.user_sessions 
      WHERE session_token = current_setting('app.session_token', true)
    )
  );

-- Collections: Users can only access own collections
CREATE POLICY "Collections owner access" ON public.user_collections
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Collection items owner access" ON public.collection_items
  FOR ALL USING (
    collection_id IN (
      SELECT id FROM public.user_collections WHERE user_id = auth.uid()
    )
  );

-- Public collection viewing (for future social features)
CREATE POLICY "Public collections readable" ON public.user_collections
  FOR SELECT USING (is_public = true);

CREATE POLICY "Public collection items readable" ON public.collection_items
  FOR SELECT USING (
    collection_id IN (
      SELECT id FROM public.user_collections WHERE is_public = true
    )
  );

-- User Preferences: Users can access own preferences or session-based
CREATE POLICY "User preferences access" ON public.user_preferences
  FOR ALL USING (
    auth.uid() = user_id OR
    session_id IN (
      SELECT id FROM public.user_sessions 
      WHERE session_token = current_setting('app.session_token', true)
    )
  );

-- Recommendations: Users can access own recommendations or session-based
CREATE POLICY "Recommendations access" ON public.recommendations
  FOR ALL USING (
    auth.uid() = user_id OR
    session_id IN (
      SELECT id FROM public.user_sessions 
      WHERE session_token = current_setting('app.session_token', true)
    )
  );

CREATE POLICY "Recommendation feedback access" ON public.recommendation_feedback
  FOR ALL USING (
    auth.uid() = user_id OR
    session_id IN (
      SELECT id FROM public.user_sessions 
      WHERE session_token = current_setting('app.session_token', true)
    )
  );

-- User Interactions: Users can access own interactions or session-based
CREATE POLICY "User interactions access" ON public.user_fragrance_interactions
  FOR ALL USING (
    auth.uid() = user_id OR
    session_id IN (
      SELECT id FROM public.user_sessions 
      WHERE session_token = current_setting('app.session_token', true)
    )
  );

-- Read-only policies for reference data (no RLS needed)
-- brands, fragrances, quiz_questions are publicly readable
```

## Performance Considerations

### Query Optimization Strategy

1. **Vector Similarity Searches**: HNSW indexes for fast approximate nearest neighbor search
2. **Full-Text Search**: GIN indexes on tsvector columns for fragrance and brand search
3. **JSONB Queries**: GIN indexes on preference objects and metadata fields
4. **Session Lookups**: Covering indexes for session token validation
5. **Collection Operations**: Composite indexes for user-collection-item queries

### Indexing Rationale

- **Primary Access Patterns**: User-scoped queries, session-based access, fragrance discovery
- **Vector Operations**: Separate HNSW and IVFFlat indexes for different similarity query patterns
- **Text Search**: Combined search vectors including names, descriptions, and notes
- **Analytics**: Time-based indexes for user behavior analysis and recommendation freshness

### Data Integrity Rules

1. **Foreign Key Constraints**: Cascading deletes for user-owned data, SET NULL for soft references
2. **Check Constraints**: Validate rating ranges, URLs, and enum values
3. **Unique Constraints**: Prevent duplicate collections, ensure unique session tokens
4. **Generated Columns**: Computed search vectors and completion percentages
5. **Trigger Functions**: Maintain collection counts and updated timestamps

## Extensibility Hooks for Future Phases

### Phase 2: Social Features
```sql
-- Future tables (commented for Phase 2 implementation)
/*
CREATE TABLE public.user_follows (
  follower_id uuid REFERENCES public.users(id),
  following_id uuid REFERENCES public.users(id),
  created_at timestamptz DEFAULT now(),
  UNIQUE(follower_id, following_id)
);

CREATE TABLE public.collection_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id uuid REFERENCES public.user_collections(id),
  shared_by_user_id uuid REFERENCES public.users(id),
  shared_with_user_id uuid REFERENCES public.users(id),
  permission_level text DEFAULT 'view' CHECK (permission_level IN ('view', 'comment', 'collaborate')),
  created_at timestamptz DEFAULT now()
);
*/
```

### Phase 3: Sample Management
```sql
-- Future sample tracking (commented for Phase 3 implementation)
/*
CREATE TABLE public.sample_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fragrance_id uuid REFERENCES public.fragrances(id),
  user_id uuid REFERENCES public.users(id),
  sample_size_ml numeric(4,2),
  quantity_remaining_ml numeric(4,2),
  expiry_date date,
  source text, -- 'purchased', 'gift', 'sample_set'
  cost_per_ml numeric(6,2),
  created_at timestamptz DEFAULT now()
);
*/
```

## Data Import Structure

The database includes comprehensive import functions for the existing fragrance dataset:

1. **Brand Import**: `import_brand_data()` function handles brand normalization
2. **Fragrance Import**: `import_fragrance_data()` function manages fragrance data with conflict resolution
3. **Quiz Seeding**: Pre-populated quiz questions for immediate MVP functionality
4. **Data Validation**: Built-in checks for data quality and consistency
5. **Conflict Resolution**: UPSERT logic for handling duplicate data during imports

This schema provides a robust foundation for the ScentMatch fragrance discovery platform, optimized for both anonymous and authenticated user experiences while maintaining excellent performance for AI-powered recommendations and large-scale fragrance data.