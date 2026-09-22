-- Allow authenticated users to insert new courses (for custom course creation in class creation flow)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'courses' AND policyname = 'Authenticated users can insert courses') THEN
    CREATE POLICY "Authenticated users can insert courses"
      ON courses FOR INSERT
      WITH CHECK (auth.role() = 'authenticated');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'courses' AND policyname = 'Authenticated users can update courses') THEN
    CREATE POLICY "Authenticated users can update courses"
      ON courses FOR UPDATE
      USING (auth.role() = 'authenticated');
  END IF;
END
$$;
