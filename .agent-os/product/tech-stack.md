# Technical Stack

> Last Updated: 2025-09-03
> Version: 1.0.0

## Application Framework

- **Framework:** Next.js 15+
- **Version:** 15+ (App Router)
- **Key Features:** Server Actions, App Router, modern React patterns, built-in optimization

## Database

- **Primary Database:** Supabase
- **Database Type:** PostgreSQL
- **Additional Services:** Authentication, Real-time subscriptions, Row Level Security
- **Client Library:** @supabase/ssr (everywhere)

## JavaScript

- **Framework:** React 18+
- **TypeScript:** Strict mode for production quality
- **Form Handling:** React Hook Form + Zod validation
- **State Management:** Built-in React state + Server Actions

## CSS Framework

- **Framework:** Tailwind CSS
- **Component System:** shadcn/ui components (no custom components)
- **Design System:** Modern, accessible component library

## UI Component Library

- **Primary Library:** shadcn/ui
- **Philosophy:** No custom components, proven patterns only
- **Accessibility:** Built-in ARIA compliance

## Fonts Provider

- **Provider:** Next.js built-in font optimization
- **Fonts:** TBD (Google Fonts integration expected)

## Icon Library

- **Library:** Lucide React (shadcn/ui standard)
- **Fallback:** Heroicons (if needed)

## AI Services

- **Engine:** UnifiedRecommendationEngine
- **Purpose:** Personality analysis and fragrance recommendations
- **Integration:** Custom AI SDK at `lib/ai-sdk/unified-recommendation-engine.ts`

## Search Technology

- **Library:** Fuse.js
- **Integration:** Command component for search interface
- **Performance:** Client-side fuzzy search

## Application Hosting

- **Platform:** TBD
- **Requirements:** Edge functions, global CDN, automatic scaling

## Database Hosting

- **Provider:** Supabase
- **Features:** Managed PostgreSQL, automatic backups, global distribution

## Asset Hosting

- **Provider:** TBD
- **Requirements:** CDN integration, Next.js optimization compatibility

## Deployment Solution

- **Platform:** TBD
- **Requirements:** Git-based deployment, preview environments, automatic builds

## Code Repository

- **Platform:** GitHub
- **URL:** TBD
- **Integration:** GitHub CLI for all GitHub operations

## Development Tools

- **Package Manager:** pnpm
- **Linting:** ESLint + Prettier
- **Type Checking:** TypeScript strict mode
- **Testing:** Playwright for E2E testing
- **Quality Gates:** `pnpm typecheck && pnpm lint && pnpm test:e2e`

## Architecture Patterns

- **API Design:** Server Actions for collections, wishlist, feedback
- **API Routes:** Only for search and AI functionality
- **Data Fetching:** @supabase/ssr client patterns
- **File Organization:** Feature-based structure with clear separation
- **Code Limits:** ≤200 lines per file, split if larger