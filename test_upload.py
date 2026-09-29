#!/usr/bin/env python3
"""
Test upload to Blackblaze bucket
"""

import requests
import hashlib
import hmac
import time
import os
import base64
from datetime import datetime, timezone

# Configuration
BUCKET_NAME = "semestra"  # Updated to match existing bucket
BUCKET_ID = "6687e3d3fb1dac379ec0021a"  # Existing bucket ID
S3_ENDPOINT = "https://s3.us-east-005.backblazeb2.com"  # S3 endpoint for uploads
KEY_ID = "0056733bdc7e02a0000000002"  # Updated from your screenshot
APPLICATION_KEY = "K005nGZFlD0oH8zu3Ml6keknPNTCWuY"  # Removed extra '8'
BLACKBLAZE_URL = "https://api.backblazeb2.com/b2api/v1"

def get_auth_header():
    """Create proper B2 authorization header"""
    auth_string = f"{KEY_ID}:{APPLICATION_KEY}"
    auth_bytes = auth_string.encode('utf-8')
    auth_b64 = base64.b64encode(auth_bytes).decode('utf-8')
    return f"Basic {auth_b64}"

def authorize_account():
    """Authorize account and get API URL and auth token"""
    try:
        response = requests.post(
            "https://api.backblazeb2.com/b2api/v1/b2_authorize_account",
            headers={
                'Authorization': get_auth_header(),
                'Content-Type': 'application/json'
            },
            # Explicitly send an empty JSON object
            json={} 
        )
        
        if response.status_code == 200:
            return response.json()
        else:
            print(f"❌ Error authorizing account: {response.status_code}")
            print(f"Response: {response.text}")
            return None
            
    except Exception as e:
        print(f"❌ Authorization error: {str(e)}")
        return None

def get_file_info(file_path):
    """Get file info for upload"""
    file_size = os.path.getsize(file_path)
    file_hash = hashlib.sha1()
    
    with open(file_path, 'rb') as f:
        while chunk := f.read(65536):
            file_hash.update(chunk)
    
    return {
        'file_size': file_size,
        'file_hash': file_hash.hexdigest(),
        'file_name': os.path.basename(file_path)
    }

def get_account_info():
    """Get account info including account ID"""
    try:
        response = requests.post(
            f"{BLACKBLAZE_URL}/b2_get_account_info",
            headers={
                'Authorization': get_auth_header(),
                'Content-Type': 'application/json'
            },
            json={}
        )
        
        if response.status_code == 200:
            return response.json()
        else:
            print(f"❌ Error getting account info: {response.status_code}")
            print(f"Response: {response.text}")
            return None
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return None

def create_bucket(bucket_name, account_id, auth_token, api_url):
    """Create a new bucket"""
    try:
        response = requests.post(
            f"{api_url}/b2_create_bucket",
            headers={
                'Authorization': auth_token,
                'Content-Type': 'application/json'
            },
            json={
                'accountId': account_id,
                'bucketName': bucket_name,
                'bucketType': 'allPrivate'
            }
        )
        
        if response.status_code == 200:
            bucket_info = response.json()
            print(f"✅ Created bucket '{bucket_name}' successfully!")
            return bucket_info.get('bucketId')
        else:
            print(f"❌ Error creating bucket: {response.status_code}")
            print(f"Response: {response.text}")
            return None
            
    except Exception as e:
        print(f"❌ Error creating bucket: {str(e)}")
        return None

def get_bucket_id(account_id, auth_token, api_url):
    """Get bucket ID from bucket name, create if doesn't exist"""
    try:
        json_data = {}
        if account_id:
            json_data['accountId'] = account_id
            
        response = requests.post(
            f"{api_url}/b2_list_buckets",
            headers={
                'Authorization': auth_token,
                'Content-Type': 'application/json'
            },
            json=json_data
        )
        
        if response.status_code == 200:
            buckets = response.json().get('buckets', [])
            for bucket in buckets:
                if bucket.get('bucketName') == BUCKET_NAME:
                    return bucket.get('bucketId')
            
            # Bucket not found, let's create it
            print(f"📦 Bucket '{BUCKET_NAME}' not found, creating it...")
            return create_bucket(BUCKET_NAME, account_id, auth_token, api_url)
        elif response.status_code == 404:
            # Bucket listing endpoint not found, try creating bucket directly
            print(f"📦 Bucket listing failed (404), trying to create bucket '{BUCKET_NAME}' directly...")
            return create_bucket(BUCKET_NAME, account_id, auth_token, api_url)
        else:
            print(f"❌ Error listing buckets: {response.status_code}")
            print(f"Response: {response.text}")
            return None
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return None

def get_upload_url(file_info, bucket_id, auth_token, api_url):
    """Get upload URL from Blackblaze"""
    try:
        # Get upload URL
        response = requests.post(
            f"{api_url}/b2_get_upload_url",
            headers={
                'Authorization': auth_token,
                'Content-Type': 'application/json'
            },
            json={
                'bucketId': bucket_id
            }
        )
        
        if response.status_code == 200:
            return response.json()
        else:
            print(f"❌ Error getting upload URL: {response.status_code}")
            print(f"Response: {response.text}")
            return None
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return None

def make_file_public(file_id, auth_token, api_url):
    """Make a file publicly accessible"""
    try:
        response = requests.post(
            f"{api_url}/b2_update_file_metadata",
            headers={
                'Authorization': auth_token,
                'Content-Type': 'application/json'
            },
            json={
                'fileId': file_id,
                'metadata': {
                    'b2-content-disposition': 'inline'
                }
            }
        )
        
        if response.status_code == 200:
            print(f"✅ File made public!")
            return True
        else:
            print(f"❌ Error making file public: {response.status_code}")
            print(f"Response: {response.text}")
            return False
            
    except Exception as e:
        print(f"❌ Error making file public: {str(e)}")
        return False

def get_public_url(file_name, bucket_id):
    """Generate public URL for the file"""
    return f"{S3_ENDPOINT}/{bucket_id}/{file_name}"

def upload_file(file_path, upload_info, auth_token):
    """Upload file to Blackblaze"""
    try:
        file_info = get_file_info(file_path)
        
        # Prepare headers for upload
        headers = {
            'Authorization': upload_info['authorizationToken'],
            'X-Bz-File-Name': file_info['file_name'],
            'X-Bz-Content-Sha1': file_info['file_hash'],
            'Content-Type': 'application/octet-stream',
            'Content-Length': str(file_info['file_size'])
        }
        
        print(f"📤 Uploading {file_info['file_name']} ({file_info['file_size']} bytes)")
        print(f"🔗 Upload URL: {upload_info['uploadUrl']}")
        
        # Upload file
        with open(file_path, 'rb') as f:
            response = requests.post(
                upload_info['uploadUrl'],
                headers=headers,
                data=f.read()
            )
        
        if response.status_code == 200:
            result = response.json()
            print(f"✅ Upload successful!")
            print(f"📁 File ID: {result.get('fileId')}")
            print(f"🔗 Download URL: {result.get('downloadUrl')}")
            
            # Generate public URL
            public_url = get_public_url(file_info['file_name'], BUCKET_ID)
            print(f"🌐 Public URL: {public_url}")
            
            return result
        else:
            print(f"❌ Upload failed: {response.status_code}")
            print(f"Response: {response.text}")
            return None
            
    except Exception as e:
        print(f"❌ Upload error: {str(e)}")
        return None

def main():
    print("🚀 Blackblaze Upload Test")
    print("=" * 40)
    
    # Authorize account first
    print("🔐 Authorizing account...")
    auth_info = authorize_account()
    
    if not auth_info:
        print("\n❌ Could not authorize account!")
        return
    
    api_url = auth_info.get('apiUrl', BLACKBLAZE_URL)
    auth_token = auth_info.get('authorizationToken')
    account_id = auth_info.get('accountId')
    
    print(f"✅ Authorized! API URL: {api_url}")
    print(f"✅ Account ID: {account_id}")
    
    # Use the returned API URL, ensure it has the full path
    current_api_url = api_url
    if not current_api_url.endswith('/b2api/v1'):
        current_api_url = current_api_url + '/b2api/v1'
    
    print(f"🔧 Using API URL: {current_api_url}")
    
    # Use existing bucket ID
    print(f"🔍 Using existing bucket '{BUCKET_NAME}'...")
    bucket_id = BUCKET_ID
    print(f"✅ Using bucket ID: {bucket_id}")
    
    # Test file - create a simple test file
    test_file = "test_upload.txt"
    test_content = f"Test upload to Blackblaze bucket {BUCKET_NAME}\nTimestamp: {datetime.now().isoformat()}"
    
    with open(test_file, 'w') as f:
        f.write(test_content)
    
    print(f"📝 Created test file: {test_file}")
    
    # Get upload info
    file_info = get_file_info(test_file)
    upload_info = get_upload_url(file_info, bucket_id, auth_token, current_api_url)
    
    if upload_info:
        # Upload file
        result = upload_file(test_file, upload_info, auth_token)
        
        if result:
            print("\n🎉 Test completed successfully!")
        else:
            print("\n❌ Test failed!")
    else:
        print("\n❌ Could not get upload URL!")
    
    # Cleanup
    if os.path.exists(test_file):
        os.remove(test_file)
        print(f"🧹 Cleaned up test file")

if __name__ == "__main__":
    main()
