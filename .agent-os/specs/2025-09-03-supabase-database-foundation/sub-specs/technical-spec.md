# Technical Specification

This is the technical specification for the spec detailed in @.agent-os/specs/2025-09-03-supabase-database-foundation/spec.md

> Created: 2025-09-03
> Version: 1.0.0

## Technical Requirements

### Database Extensions
- **pgvector extension**: Enable vector operations for AI similarity search
  - Version: Latest stable (1.0.1+)
  - Required for embedding storage and vector similarity queries
  - Must be enabled before any vector column creation

### Schema Architecture
- **6 Domain-Specific Migration Files** (numbered execution order):
  1. `001_enable_extensions.sql` - Enable pgvector and other required extensions
  2. `002_core_tables.sql` - Users, sessions, core authentication tables
  3. `003_fragrance_tables.sql` - Fragrances, brands, notes, categories
  4. `004_user_data_tables.sql` - Collections, wishlists, reviews, preferences
  5. `005_vector_columns.sql` - Add vector columns with proper dimensions
  6. `006_indexes_and_rls.sql` - Performance indexes and RLS policies

### Vector Column Specifications
- **Fragrances**: `embedding vector(1536)` 
  - Stores OpenAI text-embedding-3-small vectors
  - Used for semantic fragrance similarity search
- **User Profiles**: `preference_vector vector(256)`
  - Compressed user preference representation
  - Derived from user interactions and explicit preferences

### Indexing Strategy
- **Full-Text Search**: 
  - GIN indexes on fragrance names, descriptions, notes
  - tsvector columns for optimized text search
- **JSONB Performance**:
  - GIN indexes on metadata JSONB columns
  - Specific path indexes for frequently queried JSON keys
- **Composite Indexes**:
  - (brand_id, category_id) for filtered browsing
  - (created_at DESC, id) for paginated queries
  - (user_id, fragrance_id) for user-specific data
- **Vector Indexes**:
  - HNSW indexes on embedding columns for similarity search
  - Optimized for cosine distance operations

### Performance Criteria
- **Search Response Time**: < 200ms for text + vector hybrid search
- **Fragrance Listing**: < 100ms for paginated results (50 per page)
- **User Collections**: < 50ms for user-specific data queries
- **Vector Similarity**: < 300ms for top-K similar fragrances (k=20)

## Approach

### Session Architecture
- **Anonymous Sessions**: 
  - UUID-based session tracking before authentication
  - Temporary data storage in session-scoped tables
  - Automatic cleanup of expired anonymous data
- **Guest-to-Authenticated Conversion**:
  - Data migration utilities for session promotion
  - Preserve collections, wishlists during account creation
  - Seamless user experience across authentication states

### Data Import Pipeline
- **JSON Processing**: 
  - Batch processing for 2,000+ fragrance records
  - Validation against Zod schemas before database insertion
  - Error handling and rollback for failed imports
- **Vector Generation**:
  - Automated embedding generation during import
  - Batch processing to optimize API usage
  - Fallback handling for embedding generation failures

### RLS (Row Level Security) Design
- **Anonymous Access**:
  - Read-only access to public fragrance data
  - Session-based access to temporary user data
- **Authenticated Users**:
  - Full CRUD access to owned collections, wishlists, reviews
  - Read access to public data and other users' public collections
- **Performance Optimization**:
  - RLS policies designed to use existing indexes
  - Minimal query performance impact (<10ms overhead)

### Integration with Next.js Stack
- **@supabase/ssr Client**:
  - Server-side data fetching in Server Components
  - Client-side real-time subscriptions for user data
  - Automatic session management across SSR/CSR
- **Server Actions**:
  - Database mutations for collections, wishlists, feedback
  - Form handling with Zod validation
  - Error boundaries and user feedback
- **API Routes**:
  - Search endpoints combining text + vector queries
  - AI recommendation engine integration
  - Rate limiting and caching strategies

## External Dependencies

### pgvector Extension
- **Purpose**: PostgreSQL vector operations and similarity search
- **Version**: 1.0.1 or later
- **Installation**: Must be enabled in Supabase project settings
- **Justification**: Required for AI similarity search and recommendation engine
- **Risk Mitigation**: Fallback to traditional search if vector operations fail

### Supporting Libraries
- **@supabase/ssr**: Client library for Next.js integration
- **Zod**: Schema validation for data imports and API contracts  
- **React Hook Form**: Form handling for user data management
- **Fuse.js**: Fallback text search if full-text search performance degrades

## Implementation Phases

### Phase 1: Core Infrastructure (Week 1)
- Enable pgvector extension
- Create core tables (users, sessions, authentication)
- Implement basic RLS policies
- Set up @supabase/ssr integration

### Phase 2: Fragrance Data (Week 2)
- Create fragrance domain tables
- Implement data import pipeline
- Generate and store embeddings
- Create search indexes

### Phase 3: User Features (Week 3)
- User collections and wishlists tables
- Preference tracking and vector generation
- Advanced RLS policies for user data
- Session-to-user conversion utilities

### Phase 4: Performance Optimization (Week 4)
- Complete indexing strategy implementation
- Vector similarity search optimization
- Query performance testing and tuning
- Documentation and deployment procedures

## Success Metrics

- **Database Setup**: All migrations execute without errors
- **Performance**: Search queries meet response time requirements
- **Data Integrity**: RLS policies prevent unauthorized access
- **Scalability**: Database handles 10,000+ concurrent sessions
- **Integration**: Seamless operation with Next.js Server Actions and API routes