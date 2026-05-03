#!/usr/bin/env python3
"""
Simple Cloudflare R2 Upload Test using boto3
"""

import boto3
import os
from datetime import datetime

# Configuration
R2_ACCESS_KEY_ID = "a14ba3a1e30ad0725e63bee64e99611f"
R2_SECRET_ACCESS_KEY = "7c9c003ddf0b83416d4bedfaafe11ecf841c6793441c72389e95c4970d246261"
BUCKET_NAME = "learninghub"
R2_ENDPOINT = "https://46e10faec67ce10a66ee4def08a0b646.r2.cloudflarestorage.com"
R2_PUBLIC_URL = "https://pub-597c32ee0b6c4a699226e89f97fb7a40.r2.dev"

def upload_file_simple(file_path):
    """Upload file to R2 using boto3"""
    try:
        # Create S3 client for R2
        s3_client = boto3.client(
            's3',
            endpoint_url=R2_ENDPOINT,
            aws_access_key_id=R2_ACCESS_KEY_ID,
            aws_secret_access_key=R2_SECRET_ACCESS_KEY,
            region_name='auto'  # R2 uses 'auto' region
        )
        
        file_name = os.path.basename(file_path)
        
        print(f"📤 Uploading {file_name}...")
        
        # Upload file
        s3_client.upload_file(
            file_path,
            BUCKET_NAME,
            file_name,
            ExtraArgs={
                'ContentType': 'text/plain',
                'ACL': 'public-read'  # Make file public
            }
        )
        
        # Generate public URL
        public_url = f"{R2_PUBLIC_URL}/{file_name}"
        print(f"✅ Upload successful!")
        print(f"🌐 Public URL: {public_url}")
        
        return public_url
        
    except Exception as e:
        print(f"❌ Upload error: {str(e)}")
        return None

def main():
    print("🚀 Cloudflare R2 Simple Upload Test")
    print("=" * 45)
    print(f"🪣 Using existing bucket '{BUCKET_NAME}'...")
    
    # Test file
    test_file = "r2_simple_test.txt"
    test_content = f"Simple R2 upload test\nTimestamp: {datetime.now().isoformat()}"
    
    with open(test_file, 'w') as f:
        f.write(test_content)
    
    print(f"📝 Created test file: {test_file}")
    
    # Upload file
    public_url = upload_file_simple(test_file)
    
    if public_url:
        print("\n🎉 Test completed successfully!")
        print(f"📁 File accessible at: {public_url}")
    else:
        print("\n❌ Test failed!")
    
    # Cleanup
    if os.path.exists(test_file):
        os.remove(test_file)
        print(f"🧹 Cleaned up test file")

if __name__ == "__main__":
    main()
