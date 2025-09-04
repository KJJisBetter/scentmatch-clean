# Spec Requirements Document

> Spec: Supabase Database Foundation
> Created: 2025-09-03
> Status: Planning

## Overview

Create a complete Supabase PostgreSQL database foundation that supports Phase 1 MVP features with extensibility for future phases. This foundation will enable both anonymous guest users and authenticated users to interact with the fragrance discovery system seamlessly, with a robust data migration path from guest to authenticated user sessions.

The database will serve as the core data layer for ScentMatch's fragrance discovery platform, supporting personalized recommendations through AI, user collections, and quiz-based fragrance matching. The implementation must balance performance, security, and user experience while maintaining data integrity across anonymous and authenticated user workflows.

## User Stories

### Guest User Experience
- **As a guest user**, I want to take a fragrance discovery quiz without creating an account, so that I can quickly explore fragrances that match my preferences
- **As a guest user**, I want to receive personalized recommendations based on my quiz responses, so that I can discover new fragrances tailored to my taste profile
- **As a guest user**, I want my quiz results and browsing behavior to be temporarily stored, so that my recommendations remain consistent during my session

### Authenticated User Experience  
- **As an authenticated user**, I want to create and manage personal fragrance collections, so that I can organize fragrances I'm interested in or own
- **As an authenticated user**, I want my quiz history and preferences to persist across sessions, so that my recommendations improve over time
- **As an authenticated user**, I want to add fragrances to my wishlist and rate fragrances, so that the system can better understand my preferences

### Seamless User Conversion
- **As a guest user who decides to sign up**, I want my existing quiz results and browsing data to be preserved when I create an account, so that I don't lose my personalized experience
- **As a returning user**, I want to seamlessly access my collections and preferences after authentication, so that my experience is consistent and personalized

### System Administrator Experience
- **As a system administrator**, I want comprehensive fragrance data imported from existing JSON sources, so that users have access to a rich database of 2,000+ fragrances
- **As a system administrator**, I want robust RLS policies that protect user data while enabling the guest-to-auth conversion workflow, so that the system is both secure and user-friendly

## Spec Scope

### 1. Complete Database Schema Design
- **Users table**: Support for both authenticated users and anonymous session tracking
- **Fragrances table**: Comprehensive fragrance data with metadata, notes, and categorization
- **Quiz system**: Questions, responses, and result tracking for both guest and authenticated users
- **Recommendations engine**: Store AI-generated recommendations with vector similarity support
- **Collections system**: User-created collections with privacy controls and sharing capabilities
- **Rating and feedback**: User ratings, reviews, and preference learning data

### 2. Row Level Security (RLS) Implementation
- Anonymous user policies for quiz taking and recommendation viewing
- Authenticated user policies for personal data access and collection management
- Data migration policies to support guest-to-authenticated user conversion
- Cross-user data protection while enabling necessary system functionality

### 3. Migration Scripts (6 Domain-Specific Files)
- **01_foundation.sql**: Core tables (users, sessions, system configuration)
- **02_fragrances.sql**: Fragrance data structure, categories, and metadata
- **03_quiz.sql**: Quiz questions, response tracking, and result storage
- **04_recommendations.sql**: AI recommendation storage with vector support
- **05_collections.sql**: User collections, wishlists, and organization features
- **06_analytics.sql**: User behavior tracking and system analytics

### 4. Fragrance Data Import Pipeline
- Import and normalize 2,000+ fragrances from existing JSON data files
- Data validation and cleanup procedures
- Fragrance categorization and metadata enrichment
- Performance optimization for large dataset queries

### 5. Vector Support Integration
- pgvector extension setup for AI-powered recommendations
- Vector embedding storage for fragrances and user preferences
- Similarity search optimization for recommendation generation
- Integration points for UnifiedRecommendationEngine

## Out of Scope

### Phase 2/3 Features (Deferred)
- Sample ordering and inventory management system
- Advanced social features (user profiles, following, social sharing)
- Third-party fragrance retailer integrations
- Advanced analytics dashboard and business intelligence features
- Multi-language support and internationalization
- Mobile app specific features and offline synchronization

### Advanced Features Not Required for MVP
- Complex fragrance composition analysis and chemical data
- Professional perfumer tools and advanced fragrance creation features
- Enterprise features (bulk operations, API rate limiting, advanced permissions)
- Real-time collaboration features
- Advanced search filters beyond basic categorization

## Expected Deliverable

### 1. Complete Database Schema
- All tables properly defined with appropriate data types, constraints, and relationships
- Indexes optimized for expected query patterns and performance requirements
- Foreign key relationships that maintain data integrity across all user workflows
- Proper normalization balanced with query performance needs

### 2. Robust RLS Policies
- Security policies that protect user data while enabling smooth guest-to-authenticated conversion
- Anonymous user policies that allow quiz functionality without compromising security
- Authenticated user policies that provide appropriate access to personal data and collections
- Administrative policies for data management and system maintenance operations

### 3. Successful Data Migration
- Complete import of 2,000+ fragrances from existing JSON data sources
- Data validation ensuring fragrance information is accurate and properly categorized
- Performance verification that the database can handle expected user loads
- Successful testing of all user workflows from guest experience through authenticated features

### 4. Foundation for Extensibility
- Database structure designed to accommodate future feature additions without major migrations
- Clean separation of concerns that supports modular feature development
- Performance baseline established for future optimization and scaling decisions

## Spec Documentation

- Tasks: @.agent-os/specs/2025-09-03-supabase-database-foundation/tasks.md
- Technical Specification: @.agent-os/specs/2025-09-03-supabase-database-foundation/sub-specs/technical-spec.md
- Database Schema: @.agent-os/specs/2025-09-03-supabase-database-foundation/sub-specs/database-schema.md
- API Specification: @.agent-os/specs/2025-09-03-supabase-database-foundation/sub-specs/api-spec.md
- Tests Specification: @.agent-os/specs/2025-09-03-supabase-database-foundation/sub-specs/tests.md