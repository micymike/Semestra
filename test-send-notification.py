#!/usr/bin/env python3
"""
Test sending push notification directly to the app
"""

import requests
import json
import sys

# Configuration
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
SUPABASE_URL = "https://xhwpzcqgjfhimxhozzxj.supabase.co"
SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExNDQwNzAsImV4cCI6MjA4NjcyMDA3MH0.U6S4n5XDPjh8n3dkWCBTTV6IwH_ttyZlEyQLLJ5sMSg"

def get_user_tokens():
    """Get push tokens from database"""
    try:
        # Use Supabase REST API directly
        headers = {
            "apikey": SUPABASE_ANON_KEY,
            "Authorization": f"Bearer {SUPABASE_ANON_KEY}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal"
        }
        
        # Query users table directly
        response = requests.get(
            f"{SUPABASE_URL}/rest/v1/users",
            headers=headers,
            params={
                "select": "id,email,fcm_token",
                "fcm_token": "not.is.null",
                "limit": "5"
            }
        )
        
        if response.status_code == 200:
            users = response.json()
            print(f"📱 Found {len(users)} users with push tokens:")
            for user in users:
                if user.get('fcm_token'):
                    print(f"  - {user.get('email', 'Unknown')} (token: {user['fcm_token'][:20]}...)")
            return [u for u in users if u.get('fcm_token')]
        else:
            print(f"❌ Error fetching users: {response.text}")
            return []
            
    except Exception as e:
        print(f"❌ Database error: {str(e)}")
        return []

def send_push_notification(token, title, message, data=None):
    """Send push notification to a single token"""
    try:
        payload = {
            "to": token,
            "title": title,
            "body": message,
            "data": data or {},
            "sound": "default",
            "priority": "high"
        }
        
        response = requests.post(
            EXPO_PUSH_URL,
            headers={"Content-Type": "application/json"},
            json=payload
        )
        
        return response
        
    except Exception as e:
        print(f"❌ Send error: {str(e)}")
        return None

def main():
    print("🚀 Testing Push Notification Sending")
    print("=" * 50)
    
    # Get users with tokens
    users = get_user_tokens()
    
    if not users:
        print("❌ No users found with push tokens")
        return
    
    # Test notification content
    test_title = "🧪 Python Test Notification"
    test_message = "This is a test notification sent from Python script!"
    test_data = {
        "type": "test",
        "source": "python_script",
        "timestamp": "2025-03-31T14:21:00Z"
    }
    
    print(f"\n📤 Sending notification:")
    print(f"  Title: {test_title}")
    print(f"  Message: {test_message}")
    print(f"  Data: {test_data}")
    
    # Send to each user
    success_count = 0
    for i, user in enumerate(users, 1):
        token = user['fcm_token']
        print(f"\n👤 User {i}: {user['email']}")
        print(f"🔑 Token: {token[:30]}...")
        
        response = send_push_notification(token, test_title, test_message, test_data)
        
        if response:
            print(f"📡 Status: {response.status_code}")
            if response.status_code == 200:
                result = response.json()
                print(f"✅ Success: {result}")
                success_count += 1
            else:
                print(f"❌ Failed: {response.text}")
        else:
            print(f"❌ No response received")
    
    print(f"\n📊 Summary:")
    print(f"  Total users: {len(users)}")
    print(f"  Successful sends: {success_count}")
    print(f"  Failed sends: {len(users) - success_count}")
    
    if success_count > 0:
        print(f"\n🎉 SUCCESS! Check your devices for notifications!")
    else:
        print(f"\n💥 All sends failed. Check token validity.")

if __name__ == "__main__":
    main()
