# Semester Archival and Global Search Documentation

## Overview

This document covers two critical infrastructure components for Semestra:

1. **SEM-004**: Semester Archival Logic ("The Freeze") - Automated semester end archival with read-only enforcement
2. **SEM-005**: Global Search Architecture - Optimized full-text search across all content types

## Semester Archival System

### Purpose

The archival system automatically converts completed semesters into read-only historical archives, preserving academic content while preventing modifications. This ensures data integrity and creates a persistent academic record.

### Architecture

```
Semester End → 30 Days → Auto-Schedule Freeze → 7 Days → Execute Freeze → Read-Only Archive
```

### Core Features

#### Automatic Freeze Detection
- **30-day grace period** after semester ends
- **Automatic scheduling** of archival freeze
- **Admin notifications** for pending operations
- **Manual override** capabilities

#### Read-Only Enforcement
- **Database triggers** prevent modifications
- **API-level validation** for all operations
- **Content preservation** with full access
- **Audit logging** of all archival actions

#### Flexible Scheduling
- **Custom freeze dates** for special circumstances
- **Cancellation** of scheduled freezes
- **Batch operations** for multiple semesters
- **Emergency freeze** capabilities

### Database Schema

#### Core Tables

- **semesters**: Extended with archival tracking fields
- **units**: Added `is_read_only` flag
- **announcements**: Added `is_read_only` flag  
- **files**: Added `is_read_only` flag
- **discussions**: Added `is_read_only` flag

#### Supporting Tables

- **archival_logs**: Complete audit trail of all operations
- **archival_schedules**: Future freeze scheduling

#### Key Functions

```sql
-- Check if semester should be frozen
should_freeze_semester(semester_uuid)

-- Schedule a future freeze
schedule_semester_freeze(semester_uuid, scheduled_time, initiated_by, reason)

-- Execute the freeze operation
execute_semester_freeze(semester_uuid)

-- Cancel scheduled freeze
cancel_semester_freeze(semester_uuid, cancelled_by, reason)
```

### API Endpoints

#### Schedule Freeze
```typescript
POST /api/admin/archival
Headers: { x-action: "schedule", x-user-id: "user-uuid" }
Body: {
  semesterId: "semester-uuid",
  scheduledAt: "2026-12-15T00:00:00Z",
  reason: "End of Fall 2026 semester"
}
```

#### Execute Freeze
```typescript
POST /api/admin/archival
Headers: { x-action: "execute", x-user-id: "user-uuid" }
Body: {
  semesterId: "semester-uuid",
  force: false
}
```

#### Get Status
```typescript
GET /api/admin/archival?action=status&semesterId=semester-uuid
GET /api/admin/archival?action=pending
GET /api/admin/archival?action=eligible
```

#### Cancel Freeze
```typescript
DELETE /api/admin/archival?semesterId=semester-uuid&reason=Administrative decision
```

### Cron Job Integration

#### Daily Tasks
```bash
# Check for eligible semesters and schedule freezes
0 2 * * * psql $DATABASE_URL -c "SELECT auto_freeze_eligible_semesters();"

# Execute pending freezes
0 3 * * * psql $DATABASE_URL -c "SELECT execute_semester_freeze(s.id) FROM check_pending_freezes() s;"

# Sync search index after archival
0 4 * * * psql $DATABASE_URL -c "SELECT sync_search_index();"
```

### Read-Only Enforcement

#### Database Triggers
- **INSERT/UPDATE prevention** on archived content
- **DELETE prevention** for read-only items
- **Cascade enforcement** through unit hierarchy

#### API Validation
- **Permission checks** before all operations
- **Archive status validation** in endpoints
- **User feedback** for blocked actions

#### Error Handling
```typescript
// Example error response
{
  "error": "Cannot modify announcement in read-only unit",
  "code": "ARCHIVAL_VIOLATION",
  "semesterId": "semester-uuid",
  "unitId": "unit-uuid"
}
```

## Global Search Architecture

### Purpose

Provides unified, high-performance search across all academic content with sub-second response times and advanced filtering capabilities.

### Architecture

```
User Query → Search Index → GIN/Vector Search → Ranked Results → Highlighted Snippets
```

### Core Features

#### Unified Search Index
- **Single table** for all content types
- **Optimized GIN indexes** for full-text search
- **Trigram indexes** for fuzzy matching
- **Vector integration** for semantic search

#### Advanced Filtering
- **Content type filtering** (units, announcements, files, discussions)
- **Unit and semester scope** restrictions
- **Archival content inclusion/exclusion**
- **Tag-based filtering**

#### Performance Optimization
- **Sub-second query times** with proper indexing
- **Result pagination** with efficient offset handling
- **Search result caching** for common queries
- **Background index synchronization**

### Database Schema

#### Search Index Table

```sql
CREATE TABLE search_index (
    id UUID PRIMARY KEY,
    item_id UUID NOT NULL,
    item_type TEXT NOT NULL,
    unit_id UUID NOT NULL,
    semester_id UUID,
    title TEXT NOT NULL,
    content TEXT,
    metadata JSONB,
    tags TEXT[],
    search_vector tsvector,
    created_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE,
    is_deleted BOOLEAN DEFAULT FALSE
);
```

#### Indexes

```sql
-- Full-text search
CREATE INDEX search_index_search_vector_gin ON search_index USING GIN (search_vector);

-- Trigram for fuzzy search
CREATE INDEX search_index_title_trgm ON search_index USING GIN (title gin_trgm_ops);

-- Filtering support
CREATE INDEX search_index_item_type ON search_index (item_type);
CREATE INDEX search_index_unit_id ON search_index (unit_id);
```

#### Search Functions

```sql
-- Main search function
global_search(query, user_uuid, filters, limit, offset)

-- Hybrid search with vectors
hybrid_global_search(query, user_uuid, query_vector, filters, limit, offset)

-- Search suggestions
get_search_suggestions(partial_query, user_uuid, limit)
```

### API Endpoints

#### Global Search
```typescript
POST /api/search/global
Body: {
  query: "machine learning algorithms",
  filters: {
    itemTypes: ["file", "announcement"],
    unitIds: ["unit-uuid"],
    semesterIds: ["semester-uuid"],
    includeArchived: false
  },
  limit: 20,
  offset: 0
}
```

#### Search Suggestions
```typescript
GET /api/search/global?q=machine&limit=10
```

### Search Features

#### Full-Text Search
- **PostgreSQL tsvector** for tokenization
- **Weighted ranking** (title > content > tags)
- **Stemming and stop-word removal**
- **Multi-language support** (configured for English)

#### Fuzzy Matching
- **Trigram similarity** for misspellings
- **Levenshtein distance** for approximate matches
- **Phonetic matching** for sound-alike terms

#### Vector Search Integration
- **Semantic similarity** using embeddings
- **Hybrid ranking** combining text and vector scores
- **Context-aware results** for academic content

#### Result Highlighting
- **Bold highlighting** of matching terms
- **Context snippets** around matches
- **Multiple field highlighting**
- **HTML-safe output** formatting

### Performance Optimization

#### Index Strategy
- **GIN indexes** for full-text search
- **B-tree indexes** for exact matches
- **Partial indexes** for active content
- **Composite indexes** for common filter combinations

#### Query Optimization
- **Materialized views** for complex aggregations
- **Query result caching** (Redis)
- **Connection pooling** for high load
- **Read replicas** for search operations

#### Monitoring Metrics
- **Query response times** (target < 500ms)
- **Index hit rates** and effectiveness
- **Search result relevance** scores
- **User search patterns** and popular terms

### Search Quality

#### Relevance Ranking
- **TF-IDF scoring** for term importance
- **Field weighting** (title > content > metadata)
- **Recency boosting** for recent content
- **User engagement** feedback integration

#### Search Analytics
- **Query frequency** tracking
- **Result click-through** rates
- **Search refinement** patterns
- **Zero-result queries** analysis

### Integration Points

#### RAG System
- **Vector embeddings** stored in same database
- **Unified search** across text and semantic
- **Context retrieval** for AI responses
- **Result ranking** optimization

#### Cloudinary Integration
- **File metadata** synchronization
- **OCR content** indexing
- **Preview generation** for search results
- **File type filtering**

#### Archival System
- **Read-only content** inclusion options
- **Historical search** across archived semesters
- **Time-based filtering** capabilities
- **Archive status** in search results

## Usage Examples

### Semester Archival

```typescript
// Schedule automatic freeze
await fetch('/api/admin/archival', {
  method: 'POST',
  headers: {
    'x-action': 'schedule',
    'x-user-id': 'admin-uuid',
  },
  body: JSON.stringify({
    semesterId: 'fall-2026-uuid',
    scheduledAt: '2026-12-15T00:00:00Z',
    reason: 'End of semester archival'
  })
});

// Check archival status
const status = await fetch('/api/admin/archival?action=status&semesterId=fall-2026-uuid');
console.log(status.archivalLogs);
```

### Global Search

```typescript
// Search across all content
const searchResults = await fetch('/api/search/global', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    query: 'machine learning algorithms',
    filters: {
      itemTypes: ['file', 'announcement'],
      includeArchived: false
    },
    limit: 20
  })
});

// Get search suggestions
const suggestions = await fetch('/api/search/global?q=machine&limit=10');
```

## Monitoring and Maintenance

### Archival System

#### Health Checks
```sql
-- Check for overdue freezes
SELECT * FROM check_pending_freezes() WHERE days_overdue > 0;

-- Verify read-only enforcement
SELECT COUNT(*) FROM units WHERE is_read_only = TRUE;

-- Archive statistics
SELECT * FROM get_embedding_statistics('unit-uuid');
```

#### Maintenance Tasks
- **Daily archival checks** and notifications
- **Monthly index optimization** and cleanup
- **Quarterly audit** of archival compliance
- **Annual backup** verification

### Search System

#### Performance Monitoring
```sql
-- Search index health
SELECT COUNT(*) FROM search_index WHERE is_deleted = FALSE;

-- Index usage statistics
SELECT schemaname, tablename, indexname, idx_scan, idx_tup_read 
FROM pg_stat_user_indexes 
WHERE tablename = 'search_index';

-- Search performance
EXPLAIN ANALYZE SELECT * FROM global_search('test query', 'user-uuid', '{}', 10, 0);
```

#### Maintenance Operations
- **Daily index synchronization** with source tables
- **Weekly index optimization** and statistics update
- **Monthly cleanup** of deleted items
- **Quarterly index rebuild** for performance

## Security Considerations

### Archival Security
- **Role-based access** for archival operations
- **Audit logging** of all administrative actions
- **Permission validation** before freeze execution
- **Data integrity** verification after archival

### Search Security
- **User access control** through enrollment verification
- **Content filtering** based on course enrollment
- **Search query sanitization** against injection
- **Result filtering** for sensitive content

## Troubleshooting

### Common Archival Issues

1. **Freeze Not Executing**
   - Check scheduled time vs current time
   - Verify database connectivity
   - Review error logs in archival_logs table

2. **Content Still Editable After Freeze**
   - Verify triggers are active
   - Check is_read_only flags
   - Review application-level validation

3. **Performance Issues During Freeze**
   - Monitor database load during operation
   - Consider off-peak scheduling
   - Optimize batch processing

### Common Search Issues

1. **Slow Search Performance**
   - Check index statistics with ANALYZE
   - Verify GIN indexes are being used
   - Monitor query execution plans

2. **Missing Search Results**
   - Sync search index with source tables
   - Check is_deleted flags
   - Verify user enrollment permissions

3. **Poor Search Relevance**
   - Adjust field weights in search_vector
   - Update ranking algorithms
   - Analyze search analytics

## Future Enhancements

### Archival System
- **Graduated archival** with multiple read-only levels
- **Content export** capabilities for archived semesters
- **Compliance reporting** for archival requirements
- **Automated cleanup** of very old archives

### Search System
- **Machine learning ranking** based on user behavior
- **Real-time search suggestions** as user types
- **Cross-lingual search** capabilities
- **Advanced analytics** for search optimization
