-- Fix for class rep missing period
-- This script creates a default period for Mathematics and Computer Science 2024
-- and updates the class rep's student_academic_info to reference it

-- First, create a default academic period
INSERT INTO "public"."academic_periods" (
  "id", 
  "course_id", 
  "joining_year", 
  "name", 
  "slug", 
  "sequence", 
  "start_date", 
  "end_date", 
  "is_active", 
  "is_archived", 
  "created_by", 
  "created_at", 
  "updated_at"
) VALUES (
  gen_random_uuid(),  -- id
  '5d0affc1-74d4-4ea8-9908-3dd6fd51a455',  -- course_id (Mathematics and Computer Science)
  2024,  -- joining_year
  'First Semester 2024',  -- name
  'first-semester-2024',  -- slug
  1,  -- sequence
  '2024-01-01',  -- start_date
  '2024-12-31',  -- end_date
  true,  -- is_active
  false,  -- is_archived
  '77c2c689-4fc7-4473-9bba-ff8ba959d31d',  -- created_by (class rep user ID)
  NOW(),  -- created_at
  NOW()   -- updated_at
);

-- Now update the class rep's student_academic_info to reference the new period
UPDATE "public"."student_academic_info" 
SET 
  "current_period_id" = (
    SELECT id FROM "public"."academic_periods" 
    WHERE course_id = '5d0affc1-74d4-4ea8-9908-3dd6fd51a455' 
    AND joining_year = 2024 
    AND name = 'First Semester 2024'
    LIMIT 1
  ),
  "updated_at" = NOW()
WHERE 
  "user_id" = '77c2c689-4fc7-4473-9bba-ff8ba959d31d' 
  AND "course_id" = '5d0affc1-74d4-4ea8-9908-3dd6fd51a455'
  AND "is_archived" = false;
