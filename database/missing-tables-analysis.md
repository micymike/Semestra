# Missing Tables Analysis

## Tables Referenced in Archival Schema
The archival schema assumes these tables exist:
- ✅ `semesters` - exists in main schema
- ✅ `units` - exists in main schema  
- ✅ `announcements` - exists in main schema
- ✅ `files` - exists in main schema
- ✅ `discussions` - exists in main schema
- ✅ `users` - exists in main schema

## Tables Created by Archival Schema
- ✅ `archival_logs` - created by archival schema
- ✅ `archival_schedules` - created by archival schema

## Additional Tables from Other Schema Files
- ✅ `class_calendar` - from class-calendar-schema.sql
- ✅ `polls` - from polls-schema.sql
- ✅ `poll_options` - from polls-schema.sql
- ✅ `user_votes` - from polls-schema.sql
- ✅ `embedding_jobs` - from rag-schema.sql
- ✅ `search_index` - from global-search-schema.sql
- ✅ `file_versions` - from file-versioning-schema.sql
- ✅ `student_academic_info` - from student-academic-info-schema.sql

## Core Tables from Main Schema
- ✅ `institutions`
- ✅ `faculties` 
- ✅ `departments`
- ✅ `cohorts`
- ✅ `academic_years`
- ✅ `semesters`
- ✅ `units`
- ✅ `users`
- ✅ `unit_enrollments`
- ✅ `announcements`
- ✅ `files`
- ✅ `discussions`
- ✅ `discussion_upvotes`
- ✅ `document_embeddings`
- ✅ `audit_logs`
- ✅ `invite_codes`

## Status: All Required Tables Exist
The archival schema references only existing tables from the main schema. No missing tables need to be created.

However, the archival schema adds columns to existing tables:
- `semesters` gets: `freeze_scheduled_at`, `freeze_completed_at`, `freeze_initiated_by`, `archive_reason`
- `units` gets: `is_read_only`
- `announcements` gets: `is_read_only`
- `files` gets: `is_read_only`
- `discussions` gets: `is_read_only`
