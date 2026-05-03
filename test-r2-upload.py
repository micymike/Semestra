#!/usr/bin/env python3
"""
Test upload to Cloudflare R2
"""

import requests
import hashlib
import hmac
import time
import os
import base64
from datetime import datetime, timezone

# Configuration - updated with your credentials
R2_ACCOUNT_ID = "46e10faec67ce10a66ee4def08a0b646"
R2_ACCESS_KEY_ID = "a14ba3a1e30ad0725e63bee64e99611f"
R2_SECRET_ACCESS_KEY = "7c9c003ddf0b83416d4bedfaafe11ecf841c6793441c72389e95c4970d246261"
BUCKET_NAME = "learninghub"  # Your bucket name
R2_ENDPOINT = "46e10faec67ce10a66ee4def08a0b646.r2.cloudflarestorage.com"  # R2 endpoint
R2_PUBLIC_URL = "https://pub-597c32ee0b6c4a699226e89f97fb7a40.r2.dev"  # Public URL

def get_file_info(file_path):
    """Get file info for upload"""
    file_size = os.path.getsize(file_path)
    file_hash = hashlib.sha256()
    
    with open(file_path, 'rb') as f:
        while chunk := f.read(65536):
            file_hash.update(chunk)
    
    return {
        'file_size': file_size,
        'file_hash': file_hash.hexdigest(),
        'file_name': os.path.basename(file_path)
    }

def get_r2_auth_headers(method, path, content_type='', content_length=0):
    """Generate AWS V4 signature for R2"""
    # Current timestamp
    amz_date = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    date_stamp = time.strftime("%Y%m%d", time.gmtime())
    
    # Canonical request
    canonical_uri = path
    canonical_querystring = ""
    
    # Headers for PUT request
    headers = {
        'host': R2_ENDPOINT,
        'x-amz-date': amz_date,
        'x-amz-content-sha256': hashlib.sha256(''.encode()).hexdigest()
    }
    
    if content_type:
        headers['content-type'] = content_type
    
    if content_length > 0:
        headers['content-length'] = str(content_length)
    
    # Sort headers for signature
    signed_headers = sorted(headers.keys())
    canonical_headers = '\n'.join(f"{key}:{headers[key]}" for key in signed_headers)
    signed_headers_list = ';'.join(signed_headers)
    
    payload_hash = hashlib.sha256(''.encode()).hexdigest()
    
    canonical_request = f"{method}\n{canonical_uri}\n{canonical_querystring}\n{canonical_headers}\n{signed_headers_list}\n{payload_hash}"
    
    # String to sign
    algorithm = 'AWS4-HMAC-SHA256'
    credential_scope = f"{date_stamp}/auto/s3/aws4_request"
    string_to_sign = f"{algorithm}\n{amz_date}\n{credential_scope}\n{hashlib.sha256(canonical_request.encode()).hexdigest()}"
    
    # Sign the string
    signing_key = get_signature_key(date_stamp)
    signature = hmac.new(signing_key, string_to_sign.encode(), hashlib.sha256).hexdigest()
    
    # Create authorization header
    auth_header = f"{algorithm} Credential={R2_ACCESS_KEY_ID}/{credential_scope}, SignedHeaders={signed_headers_list}, Signature={signature}"
    
    result = {
        'Authorization': auth_header,
        'X-Amz-Date': amz_date,
        'X-Amz-Content-Sha256': payload_hash
    }
    
    if content_type:
        result['Content-Type'] = content_type
    
    return result

def get_signature_key(date_stamp):
    """Derive signing key"""
    k_date = hmac.new(f"AWS4{R2_SECRET_ACCESS_KEY}".encode(), date_stamp.encode(), hashlib.sha256).digest()
    k_region = hmac.new(k_date, "auto".encode(), hashlib.sha256).digest()
    k_service = hmac.new(k_region, "s3".encode(), hashlib.sha256).digest()
    k_signing = hmac.new(k_service, "aws4_request".encode(), hashlib.sha256).digest()
    return k_signing

def create_bucket():
    """Create R2 bucket"""
    try:
        headers = get_r2_auth_headers('PUT', f'/{BUCKET_NAME}/')
        
        response = requests.put(
            f"https://{R2_ENDPOINT}/{BUCKET_NAME}/",
            headers=headers
        )
        
        if response.status_code in [200, 409]:  # 409 means bucket already exists
            print(f"✅ Bucket '{BUCKET_NAME}' is ready!")
            return True
        else:
            print(f"❌ Error creating bucket: {response.status_code}")
            print(f"Response: {response.text}")
            return False
            
    except Exception as e:
        print(f"❌ Error creating bucket: {str(e)}")
        return False

def upload_file(file_path):
    """Upload file to R2"""
    try:
        file_info = get_file_info(file_path)
        
        # Get upload URL
        headers = get_r2_auth_headers('PUT', f'/{BUCKET_NAME}/{file_info["file_name"]}', 'text/plain', file_info['file_size'])
        
        print(f"📤 Uploading {file_info['file_name']} ({file_info['file_size']} bytes)")
        
        # Upload file
        with open(file_path, 'rb') as f:
            response = requests.put(
                f"https://{R2_ENDPOINT}/{BUCKET_NAME}/{file_info['file_name']}",
                headers=headers,
                data=f.read()
            )
        
        if response.status_code == 200:
            print(f"✅ Upload successful!")
            public_url = f"{R2_PUBLIC_URL}/{file_info['file_name']}"
            print(f"🌐 Public URL: {public_url}")
            return public_url
        else:
            print(f"❌ Upload failed: {response.status_code}")
            print(f"Response: {response.text}")
            return None
            
    except Exception as e:
        print(f"❌ Upload error: {str(e)}")
        return None

def main():
    print("🚀 Cloudflare R2 Upload Test")
    print("=" * 40)
    
    if not all([R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT]):
        print("❌ Please configure R2 credentials:")
        print("   - R2_ACCOUNT_ID")
        print("   - R2_ACCESS_KEY_ID") 
        print("   - R2_SECRET_ACCESS_KEY")
        print("   - R2_ENDPOINT (e.g., 'your-account-id.r2.cloudflarestorage.com')")
        return
    
    # Create bucket
    print(f"🪣 Creating/accessing bucket '{BUCKET_NAME}'...")
    if not create_bucket():
        print("\n❌ Could not create/access bucket!")
        return
    
    # Test file - create a simple test file
    test_file = "r2_test_upload.txt"
    test_content = f"Test upload to Cloudflare R2 bucket {BUCKET_NAME}\nTimestamp: {datetime.now().isoformat()}"
    
    with open(test_file, 'w') as f:
        f.write(test_content)
    
    print(f"📝 Created test file: {test_file}")
    
    # Upload file
    public_url = upload_file(test_file)
    
    if public_url:
        print("\n🎉 Test completed successfully!")
        print(f"📁 File is accessible at: {public_url}")
    else:
        print("\n❌ Test failed!")
    
    # Cleanup
    if os.path.exists(test_file):
        os.remove(test_file)
        print(f"🧹 Cleaned up test file")

if __name__ == "__main__":
    main()
