# Semestra Database Setup

This directory contains the complete database schema and security policies for the Semestra academic platform.

## Files Overview

- `schema.prisma` - Prisma ORM schema defining all models and relationships
- `rls_policies.sql` - Row Level Security policies for data isolation
- `schema.sql` - Raw SQL schema (for reference/migration)

## Database Hierarchy

```
Institution
└── Faculty
    └── Department
        └── Cohort
            └── Academic Year
                └── Semester
                    └── Unit
                        ├── Announcements
                        ├── Files
                        └── Discussions
```

## Key Features

### Row Level Security (RLS)
- Complete data isolation between departments/cohorts/units
- Users can only access content from units they're enrolled in
- Role-based permissions (student, class_rep, lecturer, admin)
- Automatic audit logging for all critical operations

### Performance Optimizations
- Strategic indexes for fast queries
- Vector embeddings for AI search (pgvector)
- Efficient relationship queries
- Scalable list rendering support

### Data Integrity
- Foreign key constraints throughout
- Unique constraints for hierarchy integrity
- Automatic timestamp updates
- Audit trail for all changes

## Setup Instructions

1. **Install Prisma dependencies**:
   ```bash
   npm install prisma @prisma/client
   ```

2. **Set up environment variables**:
   ```bash
   cp .env.example .env
   # Edit .env with your database credentials
   ```

3. **Generate Prisma client**:
   ```bash
   npm run db:generate
   ```

4. **Push schema to database**:
   ```bash
   npm run db:push
   ```

5. **Apply RLS policies**:
   ```bash
   # Run the RLS policies SQL file in your database
   psql $DATABASE_URL -f database/rls_policies.sql
   ```

## Security Model

### Access Control
- **Students**: Can view content in enrolled units, participate in discussions, upload files
- **Class Reps**: All student permissions + create announcements, moderate discussions
- **Lecturers**: All permissions + manage unit structure, verified status
- **Admins**: Full system access across all institutions

### Data Isolation
- Users cannot query existence of data outside their enrolled units
- Department-level isolation prevents cross-department data leakage
- Cohort-based access control for historical data
- Unit-level permissions for content interaction

## AI & Search Features

### Vector Embeddings
- Documents automatically chunked and embedded using Azure OpenAI
- Unit-specific search context
- Fast similarity search with pgvector

### Semantic Search
- RAG-based Q&A system powered by Azure OpenAI
- Context-aware responses
- Unit-restricted knowledge base

## Migration Strategy

When updating the schema:

1. Update `schema.prisma`
2. Run `npm run db:generate`
3. Use `npm run db:migrate` for production changes
4. Update RLS policies if needed
5. Test with `npm run db:studio`

## Monitoring & Maintenance

- Monitor audit logs for security events
- Check query performance with indexes
- Regular backup of vector embeddings
- Review RLS policy effectiveness

## Troubleshooting

### Common Issues
- **RLS blocking queries**: Check user enrollment status
- **Slow searches**: Verify vector indexes are created
- **Permission errors**: Review role assignments
- **Migration conflicts**: Use `prisma migrate reset` for development

### Debug Commands
```bash
# Check RLS policies
SELECT * FROM pg_policies WHERE tablename = 'units';

# Test user access
SELECT user_can_access_unit('unit-uuid', 'user-uuid');

# View audit logs
SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 10;
```
