#!/usr/bin/env python3
"""
Check what's in the users table for push tokens
"""

import requests
import json

SUPABASE_URL = "https://xhwpzcqgjfhimxhozzxj.supabase.co"
SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExNDQwNzAsImV4cCI6MjA4NjcyMDA3MH0.U6S4n5XDPjh8n3dkWCBTTV6IwH_ttyZlEyQLLJ5sMSg"

def check_users_table():
    """Check the users table structure and content"""
    try:
        headers = {
            "apikey": SUPABASE_ANON_KEY,
            "Authorization": f"Bearer {SUPABASE_ANON_KEY}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal"
        }
        
        # First, get all users (limit 10)
        print("🔍 Checking users table...")
        response = requests.get(
            f"{SUPABASE_URL}/rest/v1/users",
            headers=headers,
            params={
                "select": "*",
                "limit": "10"
            }
        )
        
        if response.status_code == 200:
            users = response.json()
            print(f"📊 Found {len(users)} users in table")
            
            for i, user in enumerate(users, 1):
                print(f"\n👤 User {i}:")
                print(f"  ID: {user.get('id')}")
                print(f"  Email: {user.get('email')}")
                print(f"  FCM Token: {user.get('fcm_token', 'NULL')}")
                print(f"  Created: {user.get('created_at')}")
                
            # Count users with tokens
            users_with_tokens = [u for u in users if u.get('fcm_token') and u.get('fcm_token').strip()]
            print(f"\n📈 Summary:")
            print(f"  Total users: {len(users)}")
            print(f"  Users with tokens: {len(users_with_tokens)}")
            print(f"  Users without tokens: {len(users) - len(users_with_tokens)}")
            
            if users_with_tokens:
                print(f"\n🔑 Tokens found:")
                for user in users_with_tokens:
                    token = user['fcm_token']
                    print(f"  - {user.get('email')}: {token[:50]}...")
                    
        else:
            print(f"❌ Error fetching users: {response.status_code} - {response.text}")
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")

def main():
    print("🔍 Database Token Checker")
    print("=" * 40)
    check_users_table()

if __name__ == "__main__":
    main()
