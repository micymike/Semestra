#!/usr/bin/env python3
"""
Run R2 storage migration
"""

import os
import subprocess
import psycopg2
from datetime import datetime

# Database configuration from .env
DATABASE_URL = "postgresql://postgres:semestra%402026@db.xhwpzcqgjfhimxhozzxj.supabase.co:5432/postgres"

def run_migration():
    """Run the R2 storage migration"""
    print("🔄 Running R2 storage migration...")
    
    try:
        # Read migration file
        migration_file = "database/migrations/migrate_to_r2_storage.sql"
        
        if not os.path.exists(migration_file):
            print(f"❌ Migration file not found: {migration_file}")
            return False
        
        with open(migration_file, 'r') as f:
            migration_sql = f.read()
        
        # Connect to database
        conn = psycopg2.connect(DATABASE_URL)
        cursor = conn.cursor()
        
        # Run migration
        print("📝 Executing migration SQL...")
        cursor.execute(migration_sql)
        conn.commit()
        
        print("✅ Migration completed successfully!")
        
        # Check migration status
        cursor.execute("SELECT * FROM get_migration_progress()")
        progress = cursor.fetchone()
        
        if progress:
            total, pending, migrating, completed, failed, percentage = progress
            print(f"\n📊 Migration Progress:")
            print(f"  📁 Total files: {total}")
            print(f"  ⏳ Pending: {pending}")
            print(f"  🔄 Migrating: {migrating}")
            print(f"  ✅ Completed: {completed}")
            print(f"  ❌ Failed: {failed}")
            print(f"  📈 Completion: {percentage}%")
        
        cursor.close()
        conn.close()
        
        return True
        
    except Exception as e:
        print(f"❌ Migration failed: {str(e)}")
        return False

def test_migration():
    """Test migration by checking new columns"""
    print("\n🧪 Testing migration...")
    
    try:
        conn = psycopg2.connect(DATABASE_URL)
        cursor = conn.cursor()
        
        # Check if new columns exist
        cursor.execute("""
            SELECT column_name, data_type, column_default 
            FROM information_schema.columns 
            WHERE table_name = 'files' 
            AND column_name IN ('storage_provider', 'r2_key', 'migration_status')
            ORDER BY column_name
        """)
        
        columns = cursor.fetchall()
        
        if columns:
            print("✅ New columns found:")
            for col in columns:
                print(f"  📄 {col[0]} ({col[1]}) - Default: {col[2]}")
        else:
            print("❌ New columns not found")
            return False
        
        # Check migration status view
        cursor.execute("SELECT * FROM migration_status LIMIT 5")
        status_view = cursor.fetchall()
        
        if status_view:
            print("\n📊 Migration Status View:")
            for row in status_view:
                print(f"  📁 {row[0]} - {row[1]}: {row[2]} files")
        
        # Test migration function
        cursor.execute("SELECT * FROM get_migration_progress()")
        progress = cursor.fetchone()
        
        if progress:
            total, pending, migrating, completed, failed, percentage = progress
            print(f"\n📈 Current Migration Status: {percentage}% complete")
        
        cursor.close()
        conn.close()
        
        return True
        
    except Exception as e:
        print(f"❌ Migration test failed: {str(e)}")
        return False

def main():
    print("🚀 R2 Storage Migration Runner")
    print("=" * 40)
    
    # Check if migration file exists
    migration_file = "database/migrations/migrate_to_r2_storage.sql"
    if not os.path.exists(migration_file):
        print(f"❌ Migration file not found: {migration_file}")
        print("💡 Please ensure the migration file exists before running this script.")
        return
    
    print(f"📄 Migration file: {migration_file}")
    print(f"🗄️  Database: {DATABASE_URL.split('@')[1] if '@' in DATABASE_URL else 'Unknown'}")
    
    # Run migration
    if run_migration():
        # Test migration
        if test_migration():
            print("\n🎉 R2 storage migration completed successfully!")
            print("\n📋 Next steps:")
            print("1. Start the backend service: npm run start:dev")
            print("2. Test the implementation: python test-backend-r2.py")
            print("3. Update frontend to use new R2 endpoints")
            print("4. Monitor migration progress in production")
        else:
            print("\n⚠️ Migration completed but tests failed")
    else:
        print("\n❌ Migration failed. Please check the error above and try again.")

if __name__ == "__main__":
    main()
