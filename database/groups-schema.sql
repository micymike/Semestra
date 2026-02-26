-- Groups Schema for Academic Management
-- Supports course groups, academic periods, and configurations

-- Academic Configurations Table
CREATE TABLE IF NOT EXISTS academic_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES institutions(id) ON DELETE CASCADE,
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('SEMESTER', 'TRIMESTER', 'QUARTER', 'CUSTOM')),
    number_of_periods INTEGER NOT NULL DEFAULT 2,
    period_names TEXT[] DEFAULT ARRAY['First Semester', 'Second Semester'],
    start_month INTEGER NOT NULL DEFAULT 8, -- 0-11 (January = 0)
    academic_year_start_month INTEGER NOT NULL DEFAULT 8,
    has_groups BOOLEAN NOT NULL DEFAULT false,
    group_label TEXT NOT NULL DEFAULT 'Group',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Academic Periods Table
CREATE TABLE IF NOT EXISTS academic_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    config_id UUID NOT NULL REFERENCES academic_configs(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sequence INTEGER NOT NULL,
    start_date DATE,
    end_date DATE,
    is_active BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(config_id, sequence)
);

-- Course Groups Table
CREATE TABLE IF NOT EXISTS course_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    joining_year INTEGER NOT NULL,
    period_id UUID REFERENCES academic_periods(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    description TEXT,
    max_students INTEGER DEFAULT 50,
    current_students INTEGER DEFAULT 0,
    lecturer_id UUID REFERENCES users(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(course_id, joining_year, name)
);

-- Student Group Assignments Table
CREATE TABLE IF NOT EXISTS student_group_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES course_groups(id) ON DELETE CASCADE,
    assigned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    UNIQUE(student_id, group_id)
);

-- Group Enrollment History Table
CREATE TABLE IF NOT EXISTS group_enrollment_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES course_groups(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('enrolled', 'transferred', 'unassigned')),
    previous_group_id UUID REFERENCES course_groups(id) ON DELETE SET NULL,
    reason TEXT,
    performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    performed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for Performance
CREATE INDEX IF NOT EXISTS idx_academic_configs_institution_id ON academic_configs(institution_id);
CREATE INDEX IF NOT EXISTS idx_academic_configs_course_id ON academic_configs(course_id);
CREATE INDEX IF NOT EXISTS idx_academic_periods_config_id ON academic_periods(config_id);
CREATE INDEX IF NOT EXISTS idx_academic_periods_is_active ON academic_periods(is_active);
CREATE INDEX IF NOT EXISTS idx_course_groups_course_id ON course_groups(course_id);
CREATE INDEX IF NOT EXISTS idx_course_groups_joining_year ON course_groups(joining_year);
CREATE INDEX IF NOT EXISTS idx_course_groups_period_id ON course_groups(period_id);
CREATE INDEX IF NOT EXISTS idx_course_groups_is_active ON course_groups(is_active);
CREATE INDEX IF NOT EXISTS idx_student_group_assignments_student_id ON student_group_assignments(student_id);
CREATE INDEX IF NOT EXISTS idx_student_group_assignments_group_id ON student_group_assignments(group_id);
CREATE INDEX IF NOT EXISTS idx_group_enrollment_history_student_id ON group_enrollment_history(student_id);
CREATE INDEX IF NOT EXISTS idx_group_enrollment_history_group_id ON group_enrollment_history(group_id);

-- Enable RLS (Row Level Security)
ALTER TABLE academic_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_group_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_enrollment_history ENABLE ROW LEVEL SECURITY;

-- RLS Policies for Academic Configs
CREATE POLICY "Users can view academic configs" ON academic_configs
    FOR SELECT USING (
        institution_id IN (
            SELECT id FROM institutions
        ) OR course_id IN (
            SELECT id FROM courses
        )
    );

CREATE POLICY "Class reps can manage academic configs" ON academic_configs
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM users 
            WHERE id = auth.uid() AND role = 'class_rep'
        )
    );

-- RLS Policies for Academic Periods
CREATE POLICY "Users can view academic periods" ON academic_periods
    FOR SELECT USING (
        config_id IN (
            SELECT id FROM academic_configs
        )
    );

CREATE POLICY "Class reps can manage academic periods" ON academic_periods
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM users 
            WHERE id = auth.uid() AND role = 'class_rep'
        )
    );

-- RLS Policies for Course Groups
CREATE POLICY "Users can view course groups" ON course_groups
    FOR SELECT USING (
        course_id IN (
            SELECT id FROM courses
        )
    );

CREATE POLICY "Class reps can manage course groups" ON course_groups
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM users 
            WHERE id = auth.uid() AND role = 'class_rep'
        )
    );

-- RLS Policies for Student Group Assignments
CREATE POLICY "Users can view own group assignments" ON student_group_assignments
    FOR SELECT USING (student_id = auth.uid());

CREATE POLICY "Students can upsert their own group assignment" ON student_group_assignments
    FOR INSERT WITH CHECK (student_id = auth.uid());

CREATE POLICY "Students can update their own group assignment" ON student_group_assignments
    FOR UPDATE USING (student_id = auth.uid());

CREATE POLICY "Class reps can manage group assignments" ON student_group_assignments
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM users 
            WHERE id = auth.uid() AND role = 'class_rep'
        )
    );

-- RLS Policies for Group Enrollment History
CREATE POLICY "Users can view own enrollment history" ON group_enrollment_history
    FOR SELECT USING (student_id = auth.uid());

CREATE POLICY "Class reps can view all enrollment history" ON group_enrollment_history
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM users 
            WHERE id = auth.uid() AND role = 'class_rep'
        )
    );

-- Functions for Group Management

-- Function to get available groups for a course/period
CREATE OR REPLACE FUNCTION get_available_groups(
    p_course_id UUID,
    p_period_id UUID DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    name TEXT,
    description TEXT,
    max_students INTEGER,
    current_students INTEGER,
    is_active BOOLEAN,
    lecturer_id UUID,
    lecturer_name TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        cg.id,
        cg.name,
        cg.description,
        cg.max_students,
        cg.current_students,
        cg.is_active,
        cg.lecturer_id,
        u.full_name as lecturer_name
    FROM course_groups cg
    LEFT JOIN users u ON cg.lecturer_id = u.id
    WHERE cg.course_id = p_course_id
    AND (p_period_id IS NULL OR cg.period_id = p_period_id)
    AND cg.is_active = true
    AND cg.current_students < cg.max_students
    ORDER BY cg.name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to ensure a course group exists (creates it if missing)
CREATE OR REPLACE FUNCTION ensure_course_group(
    p_course_id UUID,
    p_joining_year INTEGER,
    p_period_id UUID,
    p_group_name TEXT
)
RETURNS UUID AS $$
DECLARE
    v_group_id UUID;
BEGIN
    SELECT id INTO v_group_id
    FROM course_groups
    WHERE course_id = p_course_id
      AND joining_year = p_joining_year
      AND period_id = p_period_id
      AND name = p_group_name
      AND is_active = true;

    IF v_group_id IS NOT NULL THEN
        RETURN v_group_id;
    END IF;

    INSERT INTO course_groups (course_id, joining_year, period_id, name, is_active)
    VALUES (p_course_id, p_joining_year, p_period_id, p_group_name, true)
    RETURNING id INTO v_group_id;

    RETURN v_group_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to assign student to group
CREATE OR REPLACE FUNCTION assign_student_to_group(
    p_student_id UUID,
    p_group_id UUID,
    p_performed_by UUID DEFAULT NULL
)
RETURNS BOOLEAN AS $$
DECLARE
    v_previous_assignment UUID;
    v_course_id UUID;
BEGIN
    -- Get previous assignment
    SELECT group_id INTO v_previous_assignment
    FROM student_group_assignments
    WHERE student_id = p_student_id AND is_active = true;
    
    -- Get course info
    SELECT course_id INTO v_course_id
    FROM course_groups
    WHERE id = p_group_id;
    
    -- Deactivate previous assignment if exists
    IF v_previous_assignment IS NOT NULL THEN
        UPDATE student_group_assignments
        SET is_active = false
        WHERE student_id = p_student_id AND group_id = v_previous_assignment;
        
        -- Log transfer
        INSERT INTO group_enrollment_history (
            student_id, group_id, action, previous_group_id, 
            performed_by, performed_at
        ) VALUES (
            p_student_id, p_group_id, 'transferred', v_previous_assignment,
            COALESCE(p_performed_by, auth.uid()), NOW()
        );
    ELSE
        -- Log new enrollment
        INSERT INTO group_enrollment_history (
            student_id, group_id, action, performed_by, performed_at
        ) VALUES (
            p_student_id, p_group_id, 'enrolled',
            COALESCE(p_performed_by, auth.uid()), NOW()
        );
    END IF;
    
    -- Create new assignment
    INSERT INTO student_group_assignments (
        student_id, group_id, assigned_at, assigned_by, is_active
    ) VALUES (
        p_student_id, p_group_id, NOW(), 
        COALESCE(p_performed_by, auth.uid()), true
    ) ON CONFLICT (student_id, group_id) 
    DO UPDATE SET 
        is_active = true,
        assigned_at = NOW(),
        assigned_by = COALESCE(p_performed_by, auth.uid());
    
    -- Update group student count
    UPDATE course_groups
    SET current_students = (
        SELECT COUNT(*) 
        FROM student_group_assignments 
        WHERE group_id = p_group_id AND is_active = true
    )
    WHERE id = p_group_id;
    
    -- Update previous group count if existed
    IF v_previous_assignment IS NOT NULL THEN
        UPDATE course_groups
        SET current_students = (
            SELECT COUNT(*) 
            FROM student_group_assignments 
            WHERE group_id = v_previous_assignment AND is_active = true
        )
        WHERE id = v_previous_assignment;
    END IF;
    
    RETURN true;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get student's current group
CREATE OR REPLACE FUNCTION get_student_current_group(p_student_id UUID)
RETURNS TABLE (
    group_id UUID,
    group_name TEXT,
    course_id UUID,
    course_name TEXT,
    period_id UUID,
    period_name TEXT,
    assigned_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        cg.id as group_id,
        cg.name as group_name,
        cg.course_id,
        c.name as course_name,
        cg.period_id,
        ap.name as period_name,
        sga.assigned_at
    FROM student_group_assignments sga
    JOIN course_groups cg ON sga.group_id = cg.id
    LEFT JOIN academic_periods ap ON cg.period_id = ap.id
    LEFT JOIN courses c ON cg.course_id = c.id
    WHERE sga.student_id = p_student_id 
    AND sga.is_active = true;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant permissions for functions
GRANT EXECUTE ON FUNCTION get_available_groups TO authenticated;
GRANT EXECUTE ON FUNCTION assign_student_to_group TO authenticated;
GRANT EXECUTE ON FUNCTION get_student_current_group TO authenticated;
GRANT EXECUTE ON FUNCTION ensure_course_group TO authenticated;

-- Update timestamp trigger function (reuse existing)
CREATE OR REPLACE FUNCTION update_groups_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply triggers
CREATE TRIGGER update_academic_configs_updated_at BEFORE UPDATE ON academic_configs FOR EACH ROW EXECUTE FUNCTION update_groups_updated_at();
CREATE TRIGGER update_academic_periods_updated_at BEFORE UPDATE ON academic_periods FOR EACH ROW EXECUTE FUNCTION update_groups_updated_at();
CREATE TRIGGER update_course_groups_updated_at BEFORE UPDATE ON course_groups FOR EACH ROW EXECUTE FUNCTION update_groups_updated_at();

-- Insert default academic configuration
INSERT INTO academic_configs (
    id, name, type, number_of_periods, period_names, 
    start_month, academic_year_start_month, has_groups, group_label
) VALUES (
    gen_random_uuid(),
    'Default Semester System',
    'SEMESTER',
    2,
    ARRAY['First Semester', 'Second Semester'],
    8, -- September
    8, -- Academic year starts in September
    true,
    'Group'
) ON CONFLICT DO NOTHING;

-- Add comments for documentation
COMMENT ON TABLE academic_configs IS 'Configurations for academic systems (semester, trimester, etc.)';
COMMENT ON TABLE academic_periods IS 'Periods within academic configurations (e.g., Fall 2024, Spring 2025)';
COMMENT ON TABLE course_groups IS 'Groups within courses for student organization';
COMMENT ON TABLE student_group_assignments IS 'Assignments of students to specific groups';
COMMENT ON TABLE group_enrollment_history IS 'Historical tracking of group changes';

COMMENT ON FUNCTION get_available_groups IS 'Returns available groups for a course/period with capacity';
COMMENT ON FUNCTION assign_student_to_group IS 'Assigns a student to a group with proper tracking';
COMMENT ON FUNCTION get_student_current_group IS 'Gets the current group assignment for a student';
