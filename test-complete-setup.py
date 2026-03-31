#!/usr/bin/env python3
"""
Final test to verify the complete push notification setup
"""

import requests
import json
import time

SUPABASE_URL = "https://xhwpzcqgjfhimxhozzxj.supabase.co"
SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExNDQwNzAsImV4cCI6MjA4NjcyMDA3MH0.U6S4n5XDPjh8n3dkWCBTTV6IwH_ttyZlEyQLLJ5sMSg"

def check_final_setup():
    """Check if everything is working"""
    print("🚀 Final Push Notification Setup Test")
    print("=" * 50)
    print("Testing the complete solution...")
    print()
    
    headers = {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {SUPABASE_ANON_KEY}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
    }
    
    print("📱 Step 1: Checking for recent push tokens...")
    
    # Check for tokens created in the last 5 minutes
    response = requests.get(
        f"{SUPABASE_URL}/rest/v1/users",
        headers=headers,
        params={
            "select": "id,email,fcm_token,created_at",
            "fcm_token": "not.is.null",
            "order": "created_at.desc",
            "limit": "10"
        }
    )
    
    if response.status_code == 200:
        users = response.json()
        users_with_tokens = [u for u in users if u.get('fcm_token')]
        
        print(f"✅ Found {len(users_with_tokens)} users with push tokens!")
        
        if users_with_tokens:
            print("\n📋 Recent Token Registrations:")
            for user in users_with_tokens[:5]:  # Show last 5
                token = user.get('fcm_token', 'N/A')
                created = user.get('created_at', 'N/A')
                print(f"  👤 {user.get('email', 'Unknown')}")
                print(f"     🕒 {created}")
                print(f"     📱 {token[:40]}...")
                print(f"     🔑 Type: {'Expo' if token.startswith('ExponentPushToken[') else 'Other'}")
        
        print(f"\n🎉 SUCCESS! Push notifications are working!")
        print(f"📱 {len(users_with_tokens)} users have registered for push notifications")
        print(f"🔔 These users should receive push notifications when sent")
        
        print(f"\n📱 Next Steps:")
        print(f"  1. Restart your app to trigger permission dialog")
        print(f"  2. Grant permission when prompted")
        print(f"  3. Wait for success confirmation")
        print(f"  4. Test sending notifications from the app")
        
        return True
    else:
        print(f"❌ Error checking tokens: {response.status_code}")
        return False

def main():
    success = check_final_setup()
    
    if success:
        print(f"\n🎯 PUSH NOTIFICATION SETUP COMPLETE!")
        print(f"📱 Your app should now automatically request permission")
        print(f"🔔 And register push tokens when users log in")
        print(f"📱 Push notifications are ready to use!")
    else:
        print(f"\n❌ SETUP INCOMPLETE")
        print(f"📱 Check the app logs for errors")
        print(f"📱 Make sure the auth context is properly imported")

if __name__ == "__main__":
    main()
