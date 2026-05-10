#!/usr/bin/env python3
"""
Backblaze B2 Upload Test
Testing Backblaze B2 capabilities for file storage and retrieval
"""

import boto3
import os
import requests
from datetime import datetime
from urllib.parse import quote

# Backblaze B2 Configuration
B2_APPLICATION_KEY_ID = "0056733bdc7e02a0000000001"
B2_APPLICATION_KEY = "semestra1"
B2_BUCKET_NAME = "semestra-files"  # Likely bucket name based on your app
B2_REGION = "us-west-002"  # or "us-east-005" or "eu-central-003"

# S3-compatible endpoint for Backblaze B2
B2_S3_ENDPOINT = f"https://s3.{B2_REGION}.backblazeb2.com"

def test_b2_s3_compatible():
    """Test Backblaze B2 using S3-compatible API"""
    print("🧪 Testing Backblaze B2 (S3-compatible API)")
    print("=" * 50)
    
    try:
        # Create test file first
        test_file = "backblaze_test.txt"
        test_content = f"Backblaze B2 Test File\nTimestamp: {datetime.now().isoformat()}\nEndpoint: {B2_S3_ENDPOINT}"
        
        with open(test_file, 'w') as f:
            f.write(test_content)
        
        # Create S3 client for Backblaze B2
        s3_client = boto3.client(
            's3',
            endpoint_url=B2_S3_ENDPOINT,
            aws_access_key_id=B2_APPLICATION_KEY_ID,
            aws_secret_access_key=B2_APPLICATION_KEY,
            region_name=B2_REGION
        )
        
        print(f"📤 Uploading {test_file}...")
        
        # Upload file with public ACL
        s3_client.upload_file(
            test_file,
            B2_BUCKET_NAME,
            test_file,
            ExtraArgs={
                'ContentType': 'text/plain',
                'ACL': 'public-read'  # Make file publicly accessible
            }
        )
        
        print("✅ Upload successful!")
        
        # Generate public URL (Backblaze Friendly URL format)
        public_url = f"https://f002.backblazeb2.com/file/{B2_BUCKET_NAME}/{test_file}"
        print(f"🌐 Public URL: {public_url}")
        
        # Test presigned URL
        print("🔗 Generating presigned URL...")
        presigned_url = s3_client.generate_presigned_url(
            'get_object',
            Params={'Bucket': B2_BUCKET_NAME, 'Key': test_file},
            ExpiresIn=3600
        )
        print(f"🔐 Presigned URL: {presigned_url}")
        
        # Test file access
        print("🌍 Testing file access...")
        response = requests.get(public_url)
        if response.status_code == 200:
            print("✅ Public URL accessible!")
            print(f"📄 Content: {response.text[:100]}...")
        else:
            print(f"❌ Public URL failed: {response.status_code}")
        
        # Test presigned URL access
        presigned_response = requests.get(presigned_url)
        if presigned_response.status_code == 200:
            print("✅ Presigned URL accessible!")
        else:
            print(f"❌ Presigned URL failed: {presigned_response.status_code}")
        
        return {
            'success': True,
            'public_url': public_url,
            'presigned_url': presigned_url,
            'bucket': B2_BUCKET_NAME,
            'endpoint': B2_S3_ENDPOINT
        }
        
    except Exception as e:
        print(f"❌ Backblaze B2 test failed: {str(e)}")
        return {'success': False, 'error': str(e)}

def list_buckets_first():
    """List buckets to find the correct bucket name"""
    print("\n🔍 Listing available buckets...")
    print("=" * 50)
    
    try:
        # Try S3-compatible approach to list buckets
        s3_client = boto3.client(
            's3',
            endpoint_url=B2_S3_ENDPOINT,
            aws_access_key_id=B2_APPLICATION_KEY_ID,
            aws_secret_access_key=B2_APPLICATION_KEY,
            region_name=B2_REGION
        )
        
        response = s3_client.list_buckets()
        buckets = response.get('Buckets', [])
        
        print(f"📦 Found {len(buckets)} buckets:")
        for bucket in buckets:
            print(f"  - {bucket['Name']}")
        
        # Return the first bucket that looks like it might be ours
        for bucket in buckets:
            if 'sem' in bucket['Name'].lower():
                return bucket['Name']
        
        return buckets[0]['Name'] if buckets else None
        
    except Exception as e:
        print(f"❌ Failed to list buckets: {str(e)}")
        return None

def test_b2_native_api():
    """Test Backblaze B2 using native API"""
    print("\n🧪 Testing Backblaze B2 (Native API)")
    print("=" * 50)
    
    try:
        # Get authorization token
        auth_url = "https://api.backblazeb2.com/b2api/v2/b2_authorize_account"
        auth_response = requests.post(
            auth_url,
            json={
                "accountId": B2_APPLICATION_KEY_ID.split('000')[0],  # Extract account ID
                "applicationKeyId": B2_APPLICATION_KEY_ID,
                "applicationKey": B2_APPLICATION_KEY
            }
        )
        
        if auth_response.status_code != 200:
            print(f"❌ Authorization failed: {auth_response.status_code}")
            return
        
        auth_data = auth_response.json()
        api_url = auth_data['apiUrl']
        auth_token = auth_data['authorizationToken']
        
        print(f"✅ Authorized! API URL: {api_url}")
        
        # List buckets
        buckets_url = f"{api_url}/b2api/v2/b2_list_buckets"
        buckets_response = requests.get(
            buckets_url,
            headers={'Authorization': auth_token}
        )
        
        if buckets_response.status_code == 200:
            buckets = buckets_response.json()['buckets']
            print(f"📦 Found {len(buckets)} buckets:")
            for bucket in buckets:
                print(f"  - {bucket['bucketName']} ({bucket['bucketType']})")
        
        return {'success': True, 'auth_data': auth_data}
        
    except Exception as e:
        print(f"❌ Native API test failed: {str(e)}")
        return {'success': False, 'error': str(e)}

def compare_costs():
    """Compare costs between R2 and Backblaze B2"""
    print("\n💰 Cost Comparison (per TB/month)")
    print("=" * 50)
    
    storage_gb = 1000  # 1 TB
    download_gb = 3000  # 3 TB downloads (common for student app)
    
    # Cloudflare R2 costs
    r2_storage_cost = storage_gb * 0.015  # $15 per TB
    r2_download_cost = 0  # Free egress
    r2_total = r2_storage_cost + r2_download_cost
    
    # Backblaze B2 costs
    b2_storage_cost = storage_gb * 0.00695  # $6.95 per TB
    b2_free_download = storage_gb * 3  # 3x storage free
    b2_paid_download = max(0, download_gb - b2_free_download)
    b2_download_cost = b2_paid_download * 0.01  # $0.01 per GB
    b2_total = b2_storage_cost + b2_download_cost
    
    print(f"Scenario: {storage_gb}GB storage, {download_gb}GB downloads")
    print(f"\nCloudflare R2:")
    print(f"  Storage: ${r2_storage_cost:.2f}")
    print(f"  Downloads: ${r2_download_cost:.2f}")
    print(f"  Total: ${r2_total:.2f}")
    
    print(f"\nBackblaze B2:")
    print(f"  Storage: ${b2_storage_cost:.2f}")
    print(f"  Free downloads: {b2_free_download}GB")
    print(f"  Paid downloads: ${b2_download_cost:.2f}")
    print(f"  Total: ${b2_total:.2f}")
    
    savings = r2_total - b2_total
    if savings > 0:
        print(f"\n💰 Backblaze saves: ${savings:.2f}/month")
    else:
        print(f"\n💰 R2 saves: ${-savings:.2f}/month")

def setup_instructions():
    """Print setup instructions"""
    print("\n📋 Setup Instructions")
    print("=" * 50)
    print("1. Create Backblaze B2 account: https://www.backblaze.com/b2/")
    print("2. Create a new bucket")
    print("3. Generate Master Application Key")
    print("4. Update variables in this script:")
    print(f"   - B2_APPLICATION_KEY_ID")
    print(f"   - B2_APPLICATION_KEY")
    print(f"   - B2_BUCKET_NAME")
    print(f"   - B2_REGION")

if __name__ == "__main__":
    print("🚀 Backblaze B2 Test Suite")
    print("=" * 50)
    
    setup_instructions()
    
    # Run cost comparison
    compare_costs()
    
    # Test if credentials are provided
    if B2_APPLICATION_KEY_ID == "your_application_key_id_here":
        print("\n⚠️  Please update credentials to run tests")
    else:
        # First, list available buckets
        actual_bucket = list_buckets_first()
        if actual_bucket:
            print(f"\n📦 Using bucket: {actual_bucket}")
            # Update bucket name for this test
            B2_BUCKET_NAME = actual_bucket
        
        # Test S3-compatible API
        s3_result = test_b2_s3_compatible()
        
        # Test native API
        native_result = test_b2_native_api()
        
        print("\n🎉 Test Complete!")
        if s3_result and s3_result.get('success'):
            print("✅ S3-compatible API works")
        if native_result and native_result.get('success'):
            print("✅ Native API works")
        
        # Cleanup test file
        if os.path.exists("backblaze_test.txt"):
            os.remove("backblaze_test.txt")
            print("🧹 Cleaned up test file")
