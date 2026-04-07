#!/usr/bin/env python3
"""
Test if the permission forcing worked by checking for tokens
"""

import requests
import json
import time

SUPABASE_URL = "https://xhwpzcqgjfhimxhozzxj.supabase.co"
SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExNDQwNzAsImV4cCI6MjA4NjcyMDA3MH0.U6S4n5XDPjh8n3dkWCBTTV6IwH_ttyZlEyQLLJ5sMSg"

def check_tokens_after_delay():
    """Check tokens after waiting a bit"""
    print("⏰ Waiting 10 seconds for permission dialog and token registration...")
    time.sleep(10)
    
    print("🔍 Checking for new tokens...")
    
    headers = {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {SUPABASE_ANON_KEY}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
    }
    
    response = requests.get(
        f"{SUPABASE_URL}/rest/v1/users",
        headers=headers,
        params={
            "select": "id,email,fcm_token,created_at",
            "fcm_token": "not.is.null",
            "order": "created_at.desc",
            "limit": "5"
        }
    )
    
    if response.status_code == 200:
        users = response.json()
        print(f"📊 Found {len(users)} users with tokens:")
        
        for user in users:
            if user.get('fcm_token'):
                token = user['fcm_token']
                created = user.get('created_at')
                print(f"  ✅ {user.get('email')}")
                print(f"     Token: {token[:30]}...")
                print(f"     Created: {created}")
                
                # Check if it's an Expo token
                if token.startswith('ExponentPushToken['):
                    print(f"     📱 Type: Expo Push Token")
                else:
                    print(f"     📱 Type: Other ({token[:10]}...)")
            else:
                print(f"  ❌ {user.get('email')}: No token")
        
        users_with_tokens = [u for u in users if u.get('fcm_token')]
        print(f"\n📈 Summary:")
        print(f"  Total users checked: {len(users)}")
        print(f"  Users with tokens: {len(users_with_tokens)}")
        print(f"  Users without tokens: {len(users) - len(users_with_tokens)}")
        
        if users_with_tokens:
            print(f"\n🎉 SUCCESS! Tokens are being registered!")
            print(f"📱 Push notifications should now work!")
        else:
            print(f"\n⚠️ No tokens found yet.")
            print(f"💡 Make sure users:")
            print(f"   1. Open the app")
            print(f"   2. Click 'Allow' when permission dialog appears")
            print(f"   3. Wait for token registration")
    else:
        print(f"❌ Error checking tokens: {response.status_code} - {response.text}")

def main():
    print("🚀 Testing Permission Force Results")
    print("=" * 40)
    print("This script checks if the permission forcing worked.")
    print("Make sure you've opened the app and granted permission!")
    print()
    
    check_tokens_after_delay()

if __name__ == "__main__":
    main()
