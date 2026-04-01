-- Migration to update academic_periods table for better cohort management
-- This adds support for intake month and current year tracking

-- Step 1: Add new columns for intake month and current year
-- Make them nullable initially to handle existing data
ALTER TABLE academic_periods 
ADD COLUMN intake_month TEXT,
ADD COLUMN current_year INTEGER,
ADD COLUMN semester TEXT;

-- Step 2: Drop the old unique constraint since we'll create a new one
ALTER TABLE academic_periods DROP CONSTRAINT IF EXISTS academic_periods_course_id_joining_year_slug_key;

-- Step 3: Create a new unique constraint that includes the new fields
-- Only applies to records that have all the new fields populated
ALTER TABLE academic_periods 
ADD CONSTRAINT academic_periods_course_id_joining_year_intake_month_current_year_semester_key 
UNIQUE (course_id, joining_year, intake_month, current_year, semester);

-- Step 4: Create new indexes for better performance
CREATE INDEX IF NOT EXISTS idx_academic_periods_intake_month ON academic_periods USING btree (intake_month);
CREATE INDEX IF NOT EXISTS idx_academic_periods_current_year ON academic_periods USING btree (current_year);
CREATE INDEX IF NOT EXISTS idx_academic_periods_semester ON academic_periods USING btree (semester);

-- Step 5: Create a comprehensive index for cohort queries
CREATE INDEX IF NOT EXISTS idx_academic_periods_cohort_lookup ON academic_periods USING btree (course_id, joining_year, intake_month, current_year, semester, is_active);

-- Step 6: Update RLS policies to work with new structure
-- Drop existing policies
DROP POLICY IF EXISTS "Users can view course academic periods" ON academic_periods;
DROP POLICY IF EXISTS "Class Reps can manage academic periods" ON academic_periods;
DROP POLICY IF EXISTS "Class Reps can insert academic periods" ON academic_periods;

-- Create updated policies
CREATE POLICY "Users can view course academic periods" ON academic_periods
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = academic_periods.course_id
            AND e.joining_year = academic_periods.joining_year
        )
    );

CREATE POLICY "Class Reps can manage academic periods" ON academic_periods
    FOR ALL USING (
        -- Check if user is class rep via enrollments table
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = academic_periods.course_id
            AND e.role = 'class_rep'
        )
        OR
        -- Check if user is class rep via users table (fallback for direct DB assignments)
        EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid()
            AND u.role = 'class_rep'
        )
    );

CREATE POLICY "Class Reps can insert academic periods" ON academic_periods
    FOR INSERT WITH CHECK (
        -- Check if user is class rep via enrollments table
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = academic_periods.course_id
            AND e.role = 'class_rep'
        )
        OR
        -- Check if user is class rep via users table (fallback for direct DB assignments)
        EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid()
            AND u.role = 'class_rep'
        )
    );

-- Step 7: Create a function to generate period names automatically
CREATE OR REPLACE FUNCTION generate_period_name(
    p_intake_year INTEGER,
    p_intake_month TEXT,
    p_current_year INTEGER,
    p_semester TEXT
) RETURNS TEXT AS $$
BEGIN
    RETURN p_intake_year || ' ' || p_intake_month || ' Intake - ' || 
           p_current_year || CASE 
               WHEN p_current_year = 1 THEN 'st' 
               WHEN p_current_year = 2 THEN 'nd' 
               WHEN p_current_year = 3 THEN 'rd' 
               ELSE 'th' 
           END || ' Year - ' || p_semester;
END;
$$ LANGUAGE plpgsql;

-- Step 8: Create a function to generate period slugs automatically
CREATE OR REPLACE FUNCTION generate_period_slug(
    p_intake_year INTEGER,
    p_intake_month TEXT,
    p_current_year INTEGER,
    p_semester TEXT
) RETURNS TEXT AS $$
BEGIN
    RETURN p_intake_year || '-' || LOWER(p_intake_month) || '-intake-' || 
           p_current_year || '-year-' || LOWER(REPLACE(p_semester, ' ', '-'));
END;
$$ LANGUAGE plpgsql;

-- Step 9: Add a comment to document the new structure
COMMENT ON TABLE academic_periods IS 'Enhanced academic periods table with intake month and current year tracking for better cohort management';
COMMENT ON COLUMN academic_periods.intake_month IS 'Month of intake (January, May, September) - nullable for backward compatibility';
COMMENT ON COLUMN academic_periods.current_year IS 'Current academic year (1st, 2nd, 3rd, 4th) - nullable for backward compatibility';
COMMENT ON COLUMN academic_periods.semester IS 'Semester (First Semester, Second Semester) - nullable for backward compatibility';
