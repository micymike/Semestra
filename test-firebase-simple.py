#!/usr/bin/env python3
"""
Simple test of Firebase credentials using the JSON file directly
"""

import json
import time
import requests
import jwt
from cryptography.hazmat.primitives import serialization

# Load credentials from the JSON file
with open('semestra-6457c-firebase-adminsdk-fbsvc-c2d9f0d86c.json', 'r') as f:
    creds = json.load(f)

FIREBASE_PROJECT_ID = creds['project_id']
FIREBASE_CLIENT_EMAIL = creds['client_email']
FIREBASE_PRIVATE_KEY = creds['private_key']  # This will have \n that need to be converted

def test_firebase_auth():
    """Test Firebase authentication"""
    print("🔍 Testing Firebase Authentication...")
    print(f"Project ID: {FIREBASE_PROJECT_ID}")
    print(f"Client Email: {FIREBASE_CLIENT_EMAIL}")
    print(f"Private Key Length: {len(FIREBASE_PRIVATE_KEY)}")
    
    try:
        # Create JWT for Firebase
        now = int(time.time())
        
        payload = {
            "iss": FIREBASE_CLIENT_EMAIL,
            "scope": "https://www.googleapis.com/auth/firebase.messaging",
            "aud": "https://oauth2.googleapis.com/token",
            "exp": now + 3600,
            "iat": now
        }
        
        # Load private key - the \n in JSON will be converted automatically
        private_key = serialization.load_pem_private_key(
            FIREBASE_PRIVATE_KEY.encode(),
            password=None
        )
        
        encoded_jwt = jwt.encode(payload, private_key, algorithm="RS256")
        
        print(f"✅ JWT created successfully (length: {len(encoded_jwt)})")
        
        # Exchange JWT for OAuth token
        token_response = requests.post(
            "https://oauth2.googleapis.com/token",
            data={
                "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                "assertion": encoded_jwt
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"}
        )
        
        print(f"📡 OAuth Response Status: {token_response.status_code}")
        
        if token_response.status_code == 200:
            token_data = token_response.json()
            access_token = token_data.get("access_token")
            print(f"✅ Access token obtained successfully!")
            print(f"Token length: {len(access_token)}")
            print(f"Token type: {token_data.get('token_type')}")
            print(f"Expires in: {token_data.get('expires_in')} seconds")
            
            return access_token
        else:
            print(f"❌ OAuth failed: {token_response.text}")
            return None
            
    except Exception as e:
        print(f"❌ Authentication test failed: {str(e)}")
        import traceback
        traceback.print_exc()
        return None

def test_fcm_send(access_token):
    """Test sending an FCM message"""
    if not access_token:
        print("❌ No access token, skipping FCM test")
        return
        
    print("\n📱 Testing FCM Message...")
    
    try:
        fcm_url = f"https://fcm.googleapis.com/v1/projects/{FIREBASE_PROJECT_ID}/messages:send"
        
        # Test message to a topic (doesn't require valid device token)
        message = {
            "message": {
                "notification": {
                    "title": "🧪 Python FCM Test",
                    "body": "Test notification from Python script"
                },
                "data": {
                    "test": "true",
                    "source": "python",
                    "timestamp": str(int(time.time()))
                },
                "android": {
                    "priority": "high"
                },
                "topic": "test"
            }
        }
        
        response = requests.post(
            fcm_url,
            json=message,
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json"
            }
        )
        
        print(f"📡 FCM Response Status: {response.status_code}")
        print(f"Response: {response.text}")
        
        if response.status_code == 200:
            result = response.json()
            print("✅ FCM message sent successfully!")
            print(f"Message ID: {result.get('name')}")
        else:
            print(f"❌ FCM message failed")
            
    except Exception as e:
        print(f"❌ FCM test failed: {str(e)}")

if __name__ == "__main__":
    print("🔥 Firebase Credentials Test (Simple)")
    print("=" * 50)
    
    access_token = test_firebase_auth()
    test_fcm_send(access_token)
    
    print("\n" + "=" * 50)
    print("✅ Test completed!")
