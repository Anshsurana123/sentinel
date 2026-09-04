# Sentinel: Academic Claim Lineage & Student Intelligence Engine

Sentinel is an academic verification and study intelligence system designed to solve two core problems in modern student workflows:
1. **Academic Verification (Lineage Engine)**: Grounding claims and research statements against primary source literature (PDFs) with character-exact textual citations, page-level highlighting, and parent-to-child citation chain graphs.
2. **Dynamic Study Intelligence**: Ingesting exam timetables and syllabus topics to generate day-by-day revision schedules enriched with verified problem sets, lecture videos, cheatsheets, and cross-referenced claims from the student's paper library.
3. **Physics Translation (Rosetta Stone)**: Translating physics formulas into their underlying calculus derivative forms with real-time interactive kinematic graphs (`Mafs`) and physics simulations (`Matter.js`).

---

## Technical Architecture

```
                                      ┌────────────────────────┐
                                      │  Supabase Auth (SSR)   │
                                      │ (Session Cookies / JWT)│
                                      └───────────┬────────────┘
                                                  │
┌─────────────────────────┐           ┌───────────▼────────────┐
│   Next.js 16 Frontend   │           │    Edge Middleware     │
│ React 19 + Tailwind v4  ├──────────►│  Token Refresh & Path  │
│  Lineage / Intelligence │           │    Protection Guard    │
└─────────────────────────┘           └───────────┬────────────┘
                                                  │
                                      ┌───────────▼────────────┐
                                      │ Next.js Route Handlers │
                                      │  - requireUser() Auth  │
                                      │  - Zod Input Validation│
                                      │  - Ownership Scoping   │
                                      └─────┬──────┬─────┬─────┘
                     ┌──────────────────────┘      │     └─────────────────────┐
                     ▼                             ▼                           ▼
        ┌─────────────────────────┐  ┌───────────────────────────┐ ┌─────────────────────────┐
        │  Prisma 7 ORM Client    │  │    Google Gemini API      │ │   Supabase Storage      │
        │ PostgreSQL Database     │  │  - 2.5 Flash Extraction   │ │ - 'papers' bucket       │
        │ - Papers (User-owned)   │  │  - Resumable File API     │ │ - Tenant folder isolation│
        │ - Claims & Chains       │  │  - JSON Schema Prompts    │ │   ({userId}/*)          │
        │ - Events & Study Plans  │  └───────────────────────────┘ └─────────────────────────┘
        └────────────┬────────────┘
                     │
        ┌────────────▼────────────┐
        │ Row Level Security(RLS) │
        │ Postgres Table Policies │
        └─────────────────────────┘
```

---

## Security Model

Sentinel implements **Defense-in-Depth** across three independent layers:

### 1. Authentication (Supabase Auth)
- Authenticates users via Supabase SSR (`@supabase/ssr`) managing HTTP-only session cookies.
- Middleware intercepts incoming requests, refreshes sessions via `updateSession()`, and redirects unauthenticated page visits to `/auth`.
- Unauthenticated API requests are immediately terminated with HTTP `401 Unauthorized` (`{ error: "Unauthorized", code: "UNAUTHORIZED" }`).
- Public routes are strictly restricted to `["/auth", "/auth/callback", "/rosetta", "/api/rosetta"]`. No paper metadata or retrieval APIs are exposed publicly.

### 2. Route-Level Authorization & Input Validation
- Every protected API route invokes `requireUser()` server-side to resolve the caller's authenticated user ID.
- All request payloads are strictly validated against **Zod schemas** (`src/lib/validation.ts`), rejecting oversized inputs, malformed identifiers, unexpected modes, or non-PDF mime types.
- Server-side authorization never relies on client-reported user IDs.

### 3. Resource Ownership & Prisma Scoping
- Resource lookups enforce ownership directly at the database query level rather than checking after retrieval:
  - **Papers**: `prisma.paper.findFirst({ where: { id, userId: user.id } })`
  - **Paper Listing**: `prisma.paper.findMany({ where: { userId: user.id } })`
  - **Paper Deletion**: Verifies `userId: user.id` before triggering Gemini file deletion and cascading claim deletion.
  - **Paper Queries**: Ensures the paper belongs to the caller before passing the `geminiUri` to the Gemini model.
  - **Claim Creation**: Verifies that both the target `paperId` and the optional `parentId` belong to the authenticated user.
  - **Claim Chains**: Restricts recursive parent and child traversal exclusively to nodes owned by the caller.

### 4. Supabase Row Level Security (RLS) & Storage Isolation
- Database tables (`Paper`, `Claim`, `AcademicEvent`, `StudyPlan`, `DayProgress`) have Row Level Security enabled.
- Direct Supabase Storage operations in the `papers` bucket enforce folder isolation: authenticated users can only write, read, and delete objects under `papers/{userId}/*`.

---

## Claim Lineage Engine

The citation lineage engine establishes provenance for academic claims:

### Traversal Algorithm (`src/lib/sentinel/chain.ts`)
- **Upward Walk (Ancestors)**: Traverses `parentId` references up to the root claim, strictly filtering by `paper: { userId }`. Cycle detection (`visitedUp` set) and depth limits (`MAX_TRAVERSAL_DEPTH = 100`) prevent infinite loops in malformed graphs.
- **Missing/Deleted Parent Resilience**: If an ancestor node has been deleted or cannot be resolved, the engine terminates upward traversal gracefully at the highest valid node without crashing.
- **Downward Walk (Descendants)**: Uses a breadth-first traversal queue from the starting claim to discover children and grandchild claims belonging to the user.
- **Tenant Isolation**: Foreign parent or child nodes (belonging to another user's paper) are completely excluded from the chain.

---

## AI Workflow & Deterministic Boundaries

Sentinel strictly delineates between non-deterministic AI generation and deterministic business logic:

| Feature | Engine | Type | Implementation |
| :--- | :--- | :--- | :--- |
| **Claim Extraction** | Gemini 2.5 Flash | AI | Strict system prompt returning exact sentence, page number, context, and verdict (`SUPPORTS` / `REFUTES` / `UNRELATED`). |
| **PDF Search & Highlight** | React-PDF + PDF.js | Deterministic | Client-side exact substring and boundary matching with `<mark>` tags in the PDF text layer. |
| **Lineage Traversal** | Sentinel Graph Core | Deterministic | Recursive topological walk with visited set cycle detection. |
| **Study Schedule** | Gemini 2.5 Flash | AI | 7-day chunked JSON plan generator balancing revision and topic coverage. |
| **External Citations** | Tavily Search API | Deterministic | Search query matching across Khan Academy, MIT OCW, and hyperphysics domains. |
| **Physics Unfolder** | Gemini 2.5 Flash | AI | Converts LaTeX formulas into calculus derivative components and graph configuration. |
| **Physics Simulation** | Mafs & Matter.js | Deterministic | Real-time Canvas/SVG differential equation plotting and rigid-body mechanics. |

---

## Failure Modes & Resilience

External services (Google Gemini, Tavily, Supabase) degrade gracefully with structured, non-sensitive responses:

- **Unconfigured Environment (`GOOGLE_API_KEY` missing)**:
  - Client modules (`src/lib/gemini.ts`) initialize safely without throwing at module load or crashing Next.js build.
  - Endpoints return `503 Service Unavailable` with `{ error: "Gemini API is not configured in this environment", code: "SERVICE_UNAVAILABLE" }`.
- **Gemini Quota Exceeded (429 / Resource Exhausted)**:
  - Captured and returned as `429 Too Many Requests` (`{ error: "Gemini API quota exceeded. Please try again later.", code: "QUOTA_EXCEEDED" }`).
- **File Processing State**:
  - Checks file state via `fileManager.getFile()` before querying. If `PROCESSING` or `FAILED`, returns `422 Unprocessable Entity` with explicit status.
- **Provider Timeouts**:
  - External fetches use `AbortSignal.timeout()` to prevent hanging serverless worker executions.
- **Malformed Model JSON**:
  - Safe JSON extractors strip markdown code fences and validate schema; invalid JSON returns `422` (`MALFORMED_OUTPUT`) without leaking stack traces or internal keys.

---

## Automated Test Suite

Sentinel includes a comprehensive automated test suite verifying security, authorization, and data traversal:

```bash
npm test
```

### Test Coverage (`tests/`)
1. **`tests/validation.test.ts` (22 tests)**:
   - Validates CUID/UUID format and length constraints.
   - Rejects empty and oversized claim text (>2000 chars).
   - Rejects unexpected query modes and invalid verdicts.
   - Enforces 50MB file size cap and `application/pdf` MIME restrictions.
   - Enforces 1000 character limit on physics equation input.
2. **`tests/auth.test.ts` (4 tests)**:
   - Verifies anonymous access to public routes (`/auth`, `/rosetta`, `/api/rosetta/parse`).
   - Verifies `401 Unauthorized` rejection across all protected endpoints when session is absent.
   - Verifies redirect with `redirectTo` search parameter for protected UI pages (`/lineage`, `/intelligence`).
3. **`tests/authorization.test.ts` (7 tests)**:
   - Verifies User A cannot read, query, or delete User B's paper.
   - Verifies User A cannot attach claims to User B's paper or parent claims.
   - Verifies guessed non-existent IDs return `404` identically to foreign IDs (preventing timing or existence probing).
4. **`tests/lineage.test.ts` (8 tests)**:
   - Verifies root claim traversal, 1-level parent-child traversal, and multi-level tree traversal.
   - Verifies graph cycle handling (no infinite recursion).
   - Verifies missing/deleted parent handling (graceful stop at boundary).
   - Verifies tenant isolation: foreign parent or child claims are discarded.

---

## Setup & Local Development

### Prerequisites
- Node.js 20+ (Node 24 recommended)
- PostgreSQL database (Supabase instance recommended)

### 1. Installation
```bash
npm install
```

### 2. Environment Variables
Create a `.env` file in the root directory:
```env
# Database (Supabase Postgres)
DATABASE_URL="postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres"

# Supabase Client
NEXT_PUBLIC_SUPABASE_URL="https://[ref].supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="ey..."

# External APIs (Optional for tests/dev, required for live AI operations)
GOOGLE_API_KEY="AIzaSy..."
TAVILY_API_KEY="tvly-..."
```

### 3. Database Migration
Apply Prisma migrations to initialize the schema:
```bash
npx prisma db push
```

To apply database-level Row Level Security and Storage policies:
```bash
# Execute prisma/migrations/20260507130000_enable_rls_and_storage_policies/migration.sql
# in your Supabase SQL Editor.
```

### 4. Run Test Suite
```bash
npm test
```

### 5. Build for Production
```bash
npm run build
```

### 6. Start Development Server
```bash
npm run dev
```
Navigate to `http://localhost:3000`.

---

## Real-Time Autonomous Listeners (Optional)

Sentinel includes autonomous background listeners for external signal aggregation:
- **Discord Bot**: `npm run start:bot` (Requires `DISCORD_TOKEN` and `DISCORD_CHANNEL_ID`)
- **WhatsApp Web Listener**: `npm run start:whatsapp` (Requires terminal QR code scan via `whatsapp-web.js`)
