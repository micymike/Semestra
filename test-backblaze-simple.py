#!/usr/bin/env python3
"""
Simple Backblaze B2 Test - Try different key formats
"""

import boto3
import requests

def test_key_formats():
    """Test different ways to use the Backblaze credentials"""
    
    # Your provided credentials
    key_id = "0056733bdc7e02a0000000001"
    key_name = "semestra1"
    
    print("🔑 Testing different key formats...")
    print("=" * 50)
    
    # Test 1: Use keyName as the secret key
    print("\n🧪 Test 1: keyName as secret key")
    try:
        s3_client = boto3.client(
            's3',
            endpoint_url='https://s3.us-west-002.backblazeb2.com',
            aws_access_key_id=key_id,
            aws_secret_access_key=key_name,
            region_name='us-west-002'
        )
        
        response = s3_client.list_buckets()
        print("✅ SUCCESS: Using keyName as secret key!")
        buckets = response.get('Buckets', [])
        for bucket in buckets:
            print(f"  📦 {bucket['Name']}")
        return True
        
    except Exception as e:
        print(f"❌ Failed: {str(e)}")
    
    # Test 2: Try native API to get proper credentials
    print("\n🧪 Test 2: Native API authorization")
    try:
        auth_response = requests.post(
            "https://api.backblazeb2.com/b2api/v2/b2_authorize_account",
            json={
                "accountId": key_id.split('000')[0],  # Extract account ID
                "applicationKeyId": key_id,
                "applicationKey": key_name
            }
        )
        
        if auth_response.status_code == 200:
            print("✅ Native API works!")
            data = auth_response.json()
            print(f"🔐 Account ID: {data.get('accountId')}")
            print(f"🌐 API URL: {data.get('apiUrl')}")
            print(f"⏰ Token expires: {data.get('allowed', {}).get('capabilities', [])}")
            return data
        
        print(f"❌ Native API failed: {auth_response.status_code}")
        print(f"Response: {auth_response.text}")
        
    except Exception as e:
        print(f"❌ Native API error: {str(e)}")
    
    return False

def check_existing_buckets():
    """Try to find existing buckets with different approaches"""
    print("\n🔍 Checking for existing buckets...")
    print("=" * 50)
    
    key_id = "0056733bdc7e02a0000000001"
    key_name = "semestra1"
    
    # Try different regions
    regions = ['us-west-002', 'us-east-005', 'eu-central-003']
    
    for region in regions:
        print(f"\n🌍 Testing region: {region}")
        try:
            s3_client = boto3.client(
                's3',
                endpoint_url=f'https://s3.{region}.backblazeb2.com',
                aws_access_key_id=key_id,
                aws_secret_access_key=key_name,
                region_name=region
            )
            
            response = s3_client.list_buckets()
            buckets = response.get('Buckets', [])
            print(f"✅ Found {len(buckets)} buckets:")
            for bucket in buckets:
                print(f"  📦 {bucket['Name']}")
                
        except Exception as e:
            print(f"❌ Region {region} failed: {str(e)[:100]}...")

if __name__ == "__main__":
    print("🚀 Backblaze B2 Simple Test")
    print("=" * 50)
    
    # Test key formats first
    if test_key_formats():
        print("\n✅ Credentials work! Checking buckets...")
        check_existing_buckets()
    else:
        print("\n❌ Credentials need checking")
        print("💡 Check your Backblaze dashboard for:")
        print("   - Correct Application Key ID")
        print("   - Correct Application Key (secret)")
        print("   - Existing bucket names")
