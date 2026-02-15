🎫 Semestra Linear Engineering Backlog

🟢 Michael (Senior Tech Lead / DevOps)

Focus: System Architecture, Security, RAG Pipeline, and Core Infrastructure.

[SEM-001] Design & Initialize Supabase Schema with RLS Policies

Define relational hierarchy: Institution -> Faculty -> Dept -> Cohort -> Year -> Semester -> Unit.

Implement Row Level Security (RLS) to ensure data isolation between Departments/Cohorts.

[SEM-002] Configure Cloudinary Pipeline & OCR Webhooks

Set up signed upload presets.

Implement webhook handlers to trigger text extraction for AI processing once a PDF is uploaded.

[SEM-003] Build the RAG Ingestion Engine (Edge Functions)

Logic to chunk PDF text and generate embeddings using text-embedding-3-small.

Store vectors in pgvector with mandatory unit_id metadata filters.

[SEM-004] Implement Semester Archival Logic ("The Freeze")

Create a cron job/trigger to toggle is_archived status on units, converting all child nodes to read-only.

[SEM-005] Global Search Architecture (Postgres GIN Indexes)

Optimize full-text search across Units, Announcements, and Vault metadata for sub-second performance.

🟡 Sheila (Frontend - Admin/Rep Side)

Focus: Class Rep dashboard, UI/UX consistency, and Admin tools.

[SEM-006] Build the "Bulletin" Management Interface

Implementation of the rich-text editor for Reps to post official announcements.

UI for pinning/unpinning posts at the top of the feed.

[SEM-007] Rep Dashboard: Bulk File Management UI

Drag-and-drop interface for uploading files to "The Vault."

Modal for enforcing mandatory metadata tags (Category, Year, etc.) upon upload.

[SEM-008] Invite System & Access Control UI

UI for generating 24-hour expiring invite codes.

List view of cohort members with "Kick/Ban" functionality for moderation.

[SEM-009] Announcement Analytics View

Dashboard showing "Read" vs. "Unread" counts for each Bulletin post to track reach.

🔴 Purity (Frontend - Student Facing)

Focus: Mobile experience, User navigation, and AI interactions.

[SEM-10] Unit Dashboard: The 3-Stream Navigation

Implement the "Bulletin", "Vault", and "Commons" tabbed interface.

Ensure the "Premium Dark Academic" theme is applied using NativeWind.

[SEM-11] The Vault: Searchable Resource List

Filterable list view for files (Filter by Category: Notes, CATs, etc.).

Implementation of "Star/Bookmark" feature for offline caching.

[SEM-12] The Commons: Threaded Discussion Engine

Build the UI for nested replies and "Upvoting" helpful peer responses.

Integration with Realtime listeners for instant message delivery.

[SEM-13] Semestra AI Chat Interface

Floating action button (FAB) to trigger the Unit-Specific AI Tutor.

UI for displaying AI-generated weekly "Required Reading" checklists.

[SEM-14] Global Search & Archive "Time Travel" UI

Implementation of the search bar that queries across past semesters.

Visual indicator for "Archived" (Read-Only) state in old units.

🔵 Kenny (Backend / Admin Business Logic)

Focus: API logic, AI workflows, and Data integrity.

[SEM-15] Deadline Extraction Service (NLP)

Logic to parse Announcement text for dates/times and sync them to a shared Class_Calendar table.

[SEM-16] Implementation of Poll Logic

API endpoints for creating, voting on, and closing polls within the Bulletin.

[SEM-17] File Versioning Service

Logic to track v1, v2 etc., for files in the Vault to prevent students from using outdated materials.

[SEM-18] User Verification Workflow

Logic for the "Lecturer Verification" badge system and student email domain validation.

[SEM-19] Weekly AI Digest Generator

Scheduled function that summarizes the most "Upvoted" or "Active" threads in the Commons into a digestible report.

[SEM-20] Rate Limiting & Cost Safeguards

Middleware to track AI tokens per user to prevent API abuse and cost spikes.