#!/usr/bin/env python3
"""
Test Firebase credentials for push notifications
"""

import os
import json
import time
import base64
import requests
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
import jwt

# Firebase credentials from the service account file
FIREBASE_PROJECT_ID = 'semestra-6457c'
FIREBASE_CLIENT_EMAIL = 'firebase-adminsdk-fbsvc@semestra-6457c.iam.gserviceaccount.com'

# Read private key from environment or use the one from the JSON file
FIREBASE_PRIVATE_KEY = """-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQCyOmJjM1bmOtjp
+ROnthF/M+Guk6wdvGJLXiJAkUHceG/bYySyuejXuv9XCL8R6PLVngYcbFma3spt
ldPM8tIoVTaWsGfWd6DiJsxQs6oICzXO2JY6+zQhjxcvDDTi2+dGtnUQkYBu0gDD
vqTYZNffmODulz3zVMeO+S+S/aDjo/11gArU3A2y/Kuu0GSNrWt+heWp9ehgHz1m
4HE3NJ8NCrxVPY3qL/LE7DuUv9T+sllBBEoES6mf8Wjr4b3uLY/aZ76L0e85ezp2
9CkhyB8xpLp1TJRF1bj/qxEO3DzloqbnmBRZeV5lQZ3x22Giqsppwa+a+XfGJIzg
jT9E/ewLAgMBAAECggEAQR5V3lresEXmBS6tQMSkBe7l0UxBQagX3eOp7h9kifIz
JFxIB0knytKXAqy+awPK3cPcBbyMzKoEGh/4/9PkdzoTNOGFPvX8gUSduAq84C2A
XnACC9DGjlBirxztocmo6cw2X3RaEaOHBf386teFjDumS2ZVCzf5pcJj4Hfstd8T
Ej9+qUbZkdQSMmJWQ6HcB8ys/HMWAGfn/igvkpHIlKRHF80x2XO3Y/VoepOozOec
8oLewDE/YycFwI2okpA7hJEDMYVfwdRuMJiK5w65FN5MT95QJ1e3uRm8VRP0QqYh
ulCliHm6DELCZcBgQMWQYoMfEixkzLAT8Pa3/RxEKQKBgQDsbmzNhmHBSPNChp7S
3oGBrDChltqdK9WmmgzOLjvQ5yqYjIrhQf+ZdqQonrIyzlVnfxyC12VjR56YoFF/
nebo4jCfQPqamUNeEWskVnCQHUIWXmfEkP6fOhxBahBJqwmsagku2UN5yf2fai1uF
agX90Z5SmBK1EUS2yo2vED73ZwKBgQDA+rtDSQ1FiFQkSlMnXyLZ0hGlhfYHvNt/
ncy3qfJqPnxfwmASaxkHPKHKZTne9RjjaQcYQ4+vvVgVAEK7MSBLXeTj5Nh+g4lng
wb7HtF2KcIohpaCb9TQCWK+x9+N/VrZPP4W83OsUCFpkclkCLF9LU5ozOiNAYV3x
S2TEMvJzvQKBgQDANK0jECIcXc/Uv1gSmWyzHGaUluy2ZVJVFFtgqllaZPNN/MNS
iLLf8YFWvFylzPPFJaLqA22bHjgiYAKhHTZ0jgw30Rbtkj8CjEN42+y2PZG9Qxq0
m0MyNL7otwG55L/pVw9x8aBFeKnXEv+eICkqxORuxM5AgP9ZkqVIMm7d9QKBgDVe
4p14PahmTMcAm0C/Sfct5t19UA7Rx27XHvLD5UclO8y5bkST4i11xUPq9KivHBgY
qruPHXhCtQ8DziQHJtba2svpkRPAphTH4IiAtIIOH9WwZdvcE7c2adjxcsSL6b2/
FrCl9InEyaMQENfOB8jgZTwXrxomE4IhVMwCPxWNAoGAVWSmeWRk1OjQo4yRODon
bT5aQnXutFc4QgXX6B8tIDdcN2egm+usXTr5CJc9M+CMUGSMnFpXhUoeTHqFr7Dx
3sQ68ExtkdL5QeiPTtLXlNk9fnAg+olV4rGfDXp2uuNLnf5Wo+vyDSIw3TTTtytF
woOADTTP+nVG72cZ74nZNec=
-----END PRIVATE KEY-----"""

def test_firebase_auth():
    """Test Firebase authentication"""
    print("🔍 Testing Firebase Authentication...")
    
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
        
        # Sign JWT with private key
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
            print(f"✅ Access token obtained (length: {len(access_token)})")
            
            # Test sending a push notification
            test_push_notification(access_token)
            
        else:
            print(f"❌ OAuth failed: {token_response.text}")
            
    except Exception as e:
        print(f"❌ Authentication test failed: {str(e)}")

def test_push_notification(access_token):
    """Test sending a push notification"""
    print("\n📱 Testing Push Notification...")
    
    try:
        # Test FCM message
        fcm_url = f"https://fcm.googleapis.com/v1/projects/{FIREBASE_PROJECT_ID}/messages:send"
        
        message = {
            "message": {
                "notification": {
                    "title": "🧪 Python Test",
                    "body": "Test notification from Python script"
                },
                "data": {
                    "test": "true",
                    "source": "python"
                },
                "android": {
                    "priority": "high"
                },
                "topic": "test"  # Using topic for testing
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
        
        if response.status_code == 200:
            result = response.json()
            print("✅ Push notification sent successfully!")
            print(f"Message ID: {result.get('name')}")
        else:
            print(f"❌ Push notification failed: {response.text}")
            
    except Exception as e:
        print(f"❌ Push notification test failed: {str(e)}")

def test_expo_push():
    """Test Expo push service"""
    print("\n🚀 Testing Expo Push Service...")
    
    try:
        # Test Expo push notification
        expo_url = "https://exp.host/--/api/v2/push/send"
        
        message = {
            "to": "ExponentPushToken[TEST_TOKEN]",  # This will fail but tests the endpoint
            "title": "🧪 Python Expo Test",
            "body": "Test notification from Python script",
            "data": {
                "test": "true",
                "source": "python"
            },
            "sound": "default",
            "priority": "high"
        }
        
        response = requests.post(
            expo_url,
            json=message,
            headers={"Content-Type": "application/json"}
        )
        
        print(f"📡 Expo Response Status: {response.status_code}")
        print(f"Response: {response.text}")
        
    except Exception as e:
        print(f"❌ Expo push test failed: {str(e)}")

if __name__ == "__main__":
    print("🔥 Firebase Credentials Test")
    print("=" * 50)
    
    test_firebase_auth()
    test_expo_push()
    
    print("\n" + "=" * 50)
    print("✅ Test completed!")
