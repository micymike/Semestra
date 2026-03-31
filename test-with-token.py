#!/usr/bin/env python3
"""
Test push notification with a specific token
"""

import requests
import json

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"

def test_notification_with_token(token):
    """Test sending notification to a specific token"""
    print(f"🧪 Testing with token: {token[:50]}...")
    
    payload = {
        "to": token,
        "title": "🔥 TEST NOTIFICATION",
        "body": "This is a test from Python! If you see this, push notifications are working!",
        "data": {
            "type": "test",
            "source": "python_test",
            "timestamp": "2025-03-31T14:25:00Z"
        },
        "sound": "default",
        "priority": "high"
    }
    
    try:
        response = requests.post(
            EXPO_PUSH_URL,
            headers={"Content-Type": "application/json"},
            json=payload
        )
        
        print(f"📡 Response Status: {response.status_code}")
        
        if response.status_code == 200:
            result = response.json()
            print(f"✅ SUCCESS! Notification sent")
            print(f"📱 Result: {json.dumps(result, indent=2)}")
            
            # Check if there are any errors in the response
            if 'data' in result and isinstance(result['data'], list):
                for item in result['data']:
                    if item.get('status') == 'error':
                        print(f"⚠️  Error for token: {item.get('message', 'Unknown error')}")
            
            return True
        else:
            print(f"❌ FAILED: {response.text}")
            return False
            
    except Exception as e:
        print(f"❌ Send error: {str(e)}")
        return False

def main():
    print("🚀 Push Notification Test with Token")
    print("=" * 40)
    
    # Option 1: Test with a known Expo token format (for testing)
    test_token = "ExponentPushToken[TEST_TOKEN_PLACEHOLDER]"
    
    print("📝 Options:")
    print("1. Test with placeholder token (will fail but shows format)")
    print("2. Enter your actual token when prompted")
    print()
    
    choice = input("Choose option (1 or 2): ").strip()
    
    if choice == "1":
        print("\n🧪 Testing with placeholder token...")
        test_notification_with_token(test_token)
        
    elif choice == "2":
        token = input("\n🔑 Enter your Expo push token: ").strip()
        if token:
            print(f"\n🧪 Testing with your token...")
            success = test_notification_with_token(token)
            
            if success:
                print(f"\n🎉 Check your device! You should see the notification.")
            else:
                print(f"\n💥 Token might be invalid or app not running.")
        else:
            print("❌ No token provided")
    else:
        print("❌ Invalid choice")

if __name__ == "__main__":
    main()
