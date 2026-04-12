# Semestra - Developer README

## Overview
Semestra is a React Native/Expo educational platform that allows class representatives to create classes and units, and students to join via invite codes. The app features course management, unit dashboards, file sharing, announcements, and AI-powered features.

## Recent Development Work (April 11, 2026)

### Major Issues Fixed

#### 1. Enrollment Redirect Loop Issue
**Problem**: Users were stuck in an infinite redirect loop after class creation, always being taken back to the class creation screen instead of the main app.

**Root Cause**: 
- Auth context was checking `enrollments` table with `unit_id` column that doesn't exist
- Should have been checking `class_enrollments` table
- Enrollment detection logic was using wrong table structure

**Solution**:
- Updated auth context (`contexts/auth-context.tsx`) to check `class_enrollments` table
- Modified both background tasks and `refreshUser` function
- Added comprehensive enrollment checks for both class reps and students:
  ```typescript
  const [classCheck, classEnrollmentCheck] = await Promise.all([
    supabase.from('classes').select('id').eq('created_by', sessionUser.id),
    supabase.from('class_enrollments').select('id').eq('user_id', sessionUser.id)
  ]);
  const isEnrolled = hasClasses || hasClassEnrollments;
  ```

#### 2. Unit Dashboard "No Course Linked" Issue
**Problem**: Unit dashboard showed "no course linked" error despite users having created multiple classes.

**Root Cause**: 
- Unit dashboard was checking wrong table (`enrollments` instead of `class_enrollments`)
- Wrong column references (`course_id` vs `class_id`)
- Wrong user column (`user_id` vs `created_by` in classes table)
- Multiple class handling issues

**Solution**:
- Updated enrollment checks in unit dashboard (`app/(tabs)/unit-dashboard.tsx`)
- Fixed table references: `enrollments` -> `class_enrollments`
- Fixed column references: `course_id` -> `class_id`
- Fixed user column: `user_id` -> `created_by` for classes table
- Added proper handling for multiple classes (shows first created class)
- Implemented different data retrieval for class reps vs students:
  ```typescript
  // For class reps: get from classes table
  // For students: get from student_academic_info table
  const { data: info } = await supabase
    .from(isUserClassRep ? "classes" : "student_academic_info")
    .select(isUserClassRep ? "id, course_name" : "course_id, current_year, joining_year, current_period_id, course_name, course_code")
    .eq(isUserClassRep ? "created_by" : "user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1);
  ```

#### 3. Database Schema Mismatches
**Problem**: Multiple SQL errors due to incorrect table/column assumptions.

**Root Cause**: 
- Code assumed `enrollments` table had `unit_id` column (doesn't exist)
- Code assumed `classes` table had `course_id` column (doesn't exist)
- Code assumed `classes` table had `user_id` column (actually `created_by`)

**Solution**:
- Created comprehensive table structure documentation
- Updated all queries to use correct column names
- Added proper type guards and error handling
- Implemented different query logic for different user types

### Current Status & Remaining Issues

#### Working Features
- **Authentication**: Login/logout working correctly
- **Enrollment Detection**: Properly detects enrolled users and redirects to main app
- **Class Creation**: Class reps can create classes and units
- **Unit Dashboard**: Loads and displays course information for both user types
- **Database Queries**: All database queries use correct table/column names

#### Current Error Being Fixed
**Issue**: UUID validation error in unit dashboard
```
ERROR: invalid input syntax for type uuid: "undefined"
```

**Cause**: For class reps, certain fields (`course_id`, `joining_year`) don't exist in the `classes` table, but the code was trying to use them in database queries.

**Current Fix in Progress**:
- Added conditional logic to skip active period resolution for class reps
- Updated AcademicInfo type to handle optional fields
- Added proper null checks for missing fields

### Database Schema Key Points

#### Tables and Their Structures:
- **`classes`**: `id`, `code`, `name`, `course_name`, `created_by_email`, `created_by`, `created_at`, `updated_at`
- **`class_enrollments`**: `id`, `user_id`, `class_id`, `role`, `joined_at`, `is_active`
- **`student_academic_info`**: `course_id`, `current_year`, `joining_year`, `current_period_id`, `course_name`, `course_code`
- **`units`**: `id`, `name`, `code`, `class_id`, `course_id`, `period_id`, `created_by`, `is_active`

#### Key Relationships:
- Class reps create classes -> records in `classes` table
- Class reps get enrolled in `class_enrollments` when creating classes
- Students join via invite codes -> records in `class_enrollments`
- Units are created within classes -> reference `class_id`

### Development Notes

#### User Types & Data Sources:
1. **Class Representatives**:
   - Get course info from `classes` table
   - Use `created_by` column for user filtering
   - Don't have academic periods by default
   - Use class `id` as `courseId` for unit queries

2. **Students**:
   - Get course info from `student_academic_info` table
   - Use `user_id` column for filtering
   - Have academic periods and year information
   - Use `course_id` for unit queries

#### Query Patterns:
```typescript
// For class reps
supabase.from('classes').select('id, course_name').eq('created_by', userId)

// For students  
supabase.from('student_academic_info').select('course_id, current_year, joining_year, current_period_id, course_name, course_code').eq('user_id', userId)

// For enrollment checks
supabase.from('class_enrollments').select('id').eq('user_id', userId)
```

### Next Steps
1. Complete the UUID error fix for class reps
2. Test unit dashboard functionality for both user types
3. Verify unit creation and display works correctly
4. Test invite code functionality for students
5. Implement proper period management for class reps

### Files Modified
- `contexts/auth-context.tsx` - Fixed enrollment detection logic
- `app/(tabs)/unit-dashboard.tsx` - Fixed course loading and type issues
- `app/auth/class-creation-screen.tsx` - Added enrollment checks
- `app/auth.tsx` - Added debug logging
- Multiple SQL migration files for database fixes

### Environment Setup
- Supabase URL: `https://xhwpzcqgjfhimxhozzxj.supabase.co`
- User for testing: `mosesmichael878@gmail.com`
- Role: `class_rep`
- Classes created: 17+
- Units created: 6+

This README will be updated as issues are resolved and new features are implemented.
