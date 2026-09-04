-- Migration: Enable Row Level Security (RLS) and Storage Policies for Multi-Tenant Isolation
-- Sentinel Architecture:
-- 1. Next.js API Routes connect to Postgres using DATABASE_URL (privileged role).
--    Application-level authorization (requireUser() + Prisma where: { userId }) guarantees
--    that users cannot access or mutate resources belonging to others.
-- 2. Direct client-side access via Supabase Client (e.g. Supabase Storage uploads from browser)
--    relies on Supabase RLS and Storage policies.
-- 3. Enabling RLS on these tables ensures defense-in-depth: if any client connects using the
--    anon key or authenticated user JWT directly to PostgREST/Supabase, cross-tenant leaks are blocked.

-- =============================================================================
-- 1. PAPER TABLE RLS
-- =============================================================================
ALTER TABLE "Paper" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own papers"
  ON "Paper"
  FOR SELECT
  TO authenticated
  USING (auth.uid()::text = "userId");

CREATE POLICY "Users can insert own papers"
  ON "Paper"
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid()::text = "userId");

CREATE POLICY "Users can update own papers"
  ON "Paper"
  FOR UPDATE
  TO authenticated
  USING (auth.uid()::text = "userId")
  WITH CHECK (auth.uid()::text = "userId");

CREATE POLICY "Users can delete own papers"
  ON "Paper"
  FOR DELETE
  TO authenticated
  USING (auth.uid()::text = "userId");

-- =============================================================================
-- 2. CLAIM TABLE RLS (Ownership derived from parent Paper)
-- =============================================================================
ALTER TABLE "Claim" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view claims on own papers"
  ON "Claim"
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM "Paper"
      WHERE "Paper".id = "Claim"."paperId"
        AND "Paper"."userId" = auth.uid()::text
    )
  );

CREATE POLICY "Users can insert claims on own papers"
  ON "Claim"
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "Paper"
      WHERE "Paper".id = "Claim"."paperId"
        AND "Paper"."userId" = auth.uid()::text
    )
  );

CREATE POLICY "Users can delete claims on own papers"
  ON "Claim"
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM "Paper"
      WHERE "Paper".id = "Claim"."paperId"
        AND "Paper"."userId" = auth.uid()::text
    )
  );

-- =============================================================================
-- 3. ACADEMIC EVENT TABLE RLS
-- =============================================================================
ALTER TABLE "AcademicEvent" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own academic events"
  ON "AcademicEvent"
  FOR SELECT
  TO authenticated
  USING (auth.uid()::text = "userId");

CREATE POLICY "Users can insert own academic events"
  ON "AcademicEvent"
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid()::text = "userId");

CREATE POLICY "Users can update own academic events"
  ON "AcademicEvent"
  FOR UPDATE
  TO authenticated
  USING (auth.uid()::text = "userId")
  WITH CHECK (auth.uid()::text = "userId");

CREATE POLICY "Users can delete own academic events"
  ON "AcademicEvent"
  FOR DELETE
  TO authenticated
  USING (auth.uid()::text = "userId");

-- =============================================================================
-- 4. STUDY PLAN TABLE RLS (Ownership derived from AcademicEvent)
-- =============================================================================
ALTER TABLE "StudyPlan" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view study plans for own events"
  ON "StudyPlan"
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM "AcademicEvent"
      WHERE "AcademicEvent".id = "StudyPlan"."eventId"
        AND "AcademicEvent"."userId" = auth.uid()::text
    )
  );

CREATE POLICY "Users can insert study plans for own events"
  ON "StudyPlan"
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "AcademicEvent"
      WHERE "AcademicEvent".id = "StudyPlan"."eventId"
        AND "AcademicEvent"."userId" = auth.uid()::text
    )
  );

-- =============================================================================
-- 5. DAY PROGRESS TABLE RLS (Ownership derived from StudyPlan -> AcademicEvent)
-- =============================================================================
ALTER TABLE "DayProgress" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view day progress for own plans"
  ON "DayProgress"
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM "StudyPlan"
      JOIN "AcademicEvent" ON "AcademicEvent".id = "StudyPlan"."eventId"
      WHERE "StudyPlan".id = "DayProgress"."planId"
        AND "AcademicEvent"."userId" = auth.uid()::text
    )
  );

CREATE POLICY "Users can modify day progress for own plans"
  ON "DayProgress"
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM "StudyPlan"
      JOIN "AcademicEvent" ON "AcademicEvent".id = "StudyPlan"."eventId"
      WHERE "StudyPlan".id = "DayProgress"."planId"
        AND "AcademicEvent"."userId" = auth.uid()::text
    )
  );

-- =============================================================================
-- 6. SUPABASE STORAGE POLICIES ('papers' bucket)
-- =============================================================================
-- Files are stored under '{userId}/{timestamp}-{filename}.pdf'.
-- Enforces folder-level tenant isolation.

CREATE POLICY "Users can upload papers to own folder"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'papers'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can read papers from own folder"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'papers'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can delete papers from own folder"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'papers'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
