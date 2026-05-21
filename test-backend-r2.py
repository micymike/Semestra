#!/usr/bin/env python3
"""
Test backend R2 storage implementation
"""

import requests
import json
import base64
from datetime import datetime

# Backend configuration
BACKEND_URL = "http://localhost:3001"

def test_storage_health():
    """Test storage health endpoint"""
    print("🏥 Testing storage health...")
    
    try:
        response = requests.get(f"{BACKEND_URL}/storage/health")
        
        if response.status_code == 200:
            data = response.json()
            print(f"✅ Storage healthy: {data.get('accessible', False)}")
            print(f"📦 Bucket: {data.get('bucket', {}).get('name', 'Unknown')}")
            return True
        else:
            print(f"❌ Health check failed: {response.status_code}")
            print(f"Response: {response.text}")
            return False
    except Exception as e:
        print(f"❌ Health check error: {str(e)}")
        return False

def test_generate_upload_url():
    """Test generating upload URL"""
    print("\n🔗 Testing upload URL generation...")
    
    try:
        payload = {
            "unitId": "test-unit-123",
            "fileName": "backend-test.txt",
            "contentType": "text/plain",
            "description": "Test file via backend",
            "category": "NOTES",
            "tags": ["test", "backend"]
        }
        
        response = requests.post(
            f"{BACKEND_URL}/storage/generate-upload-url",
            headers={"Content-Type": "application/json"},
            json=payload
        )
        
        if response.status_code in [200, 201]:
            data = response.json()
            print(f"✅ Upload URL generated")
            print(f"📄 File ID: {data.get('fileId')}")
            print(f"🔗 Upload URL: {data.get('uploadUrl', '')[:80]}...")
            print(f"🌐 Public URL: {data.get('publicUrl')}")
            return data
        else:
            print(f"❌ Failed to generate upload URL: {response.status_code}")
            print(f"Response: {response.text}")
            return None
    except Exception as e:
        print(f"❌ Upload URL generation error: {str(e)}")
        return None

def test_direct_upload():
    """Test direct file upload"""
    print("\n📤 Testing direct file upload...")
    
    try:
        # Create test file content
        test_content = f"Backend R2 test file - {datetime.now().isoformat()}"
        
        # Prepare multipart form data
        files = {
            'file': ('backend-direct-test.txt', test_content, 'text/plain')
        }
        
        data = {
            'unitId': 'test-unit-123',
            'fileName': 'backend-direct-test.txt',
            'contentType': 'text/plain',
            'description': 'Direct upload test via backend',
            'category': 'NOTES',
            'tags': '["test", "backend", "direct"]'
        }
        
        response = requests.post(
            f"{BACKEND_URL}/storage/upload",
            files=files,
            data=data
        )
        
        if response.status_code in [200, 201]:
            result = response.json()
            print(f"✅ Direct upload successful!")
            print(f"📄 File ID: {result.get('fileId')}")
            print(f"🌐 Public URL: {result.get('publicUrl')}")
            return result
        else:
            print(f"❌ Direct upload failed: {response.status_code}")
            print(f"Response: {response.text}")
            return None
    except Exception as e:
        print(f"❌ Direct upload error: {str(e)}")
        return None

def test_file_info(file_id):
    """Test getting file information"""
    print(f"\n📄 Testing file info for: {file_id}")
    
    try:
        response = requests.get(f"{BACKEND_URL}/storage/file/{file_id}")
        
        if response.status_code == 200:
            data = response.json()
            print(f"✅ File info retrieved")
            file_data = data.get('file', {})
            print(f"📝 Title: {file_data.get('title')}")
            print(f"📁 Category: {file_data.get('category')}")
            print(f"🏷️  Tags: {file_data.get('tags')}")
            print(f"👤 Uploader: {file_data.get('uploader', {}).get('fullName')}")
            return data
        else:
            print(f"❌ Failed to get file info: {response.status_code}")
            print(f"Response: {response.text}")
            return None
    except Exception as e:
        print(f"❌ File info error: {str(e)}")
        return None

def test_download_url(file_id):
    """Test getting download URL"""
    print(f"\n🔗 Testing download URL for: {file_id}")
    
    try:
        response = requests.get(f"{BACKEND_URL}/storage/download-url/{file_id}")
        
        if response.status_code == 200:
            data = response.json()
            print(f"✅ Download URL generated")
            print(f"🔗 Download URL: {data.get('downloadUrl', '')[:80]}...")
            print(f"📄 File name: {data.get('fileName')}")
            print(f"📏 File size: {data.get('fileSize')} bytes")
            return data
        else:
            print(f"❌ Failed to get download URL: {response.status_code}")
            print(f"Response: {response.text}")
            return None
    except Exception as e:
        print(f"❌ Download URL error: {str(e)}")
        return None

def test_unit_files():
    """Test getting unit files"""
    print("\n📁 Testing unit files listing...")
    
    try:
        response = requests.get(
            f"{BACKEND_URL}/storage/unit/test-unit-123/files",
            params={
                'page': 1,
                'limit': 10,
                'sortBy': 'created_at',
                'sortOrder': 'desc'
            }
        )
        
        if response.status_code == 200:
            data = response.json()
            print(f"✅ Unit files retrieved")
            print(f"📊 Total files: {data.get('total', 0)}")
            print(f"📄 Page {data.get('page', 0)} of {data.get('totalPages', 0)}")
            
            files = data.get('files', [])
            for file in files[:3]:  # Show first 3 files
                print(f"  📄 {file.get('title')} ({file.get('fileType')})")
            
            return data
        else:
            print(f"❌ Failed to get unit files: {response.status_code}")
            print(f"Response: {response.text}")
            return None
    except Exception as e:
        print(f"❌ Unit files error: {str(e)}")
        return None

def test_file_operations(file_id):
    """Test file update and delete operations"""
    print(f"\n🔄 Testing file operations for: {file_id}")
    
    # Test update
    try:
        update_payload = {
            "title": "Updated Test File",
            "description": "Updated description",
            "category": "ASSIGNMENTS",
            "tags": ["updated", "test"]
        }
        
        response = requests.post(
            f"{BACKEND_URL}/storage/file/{file_id}/update",
            headers={"Content-Type": "application/json"},
            json=update_payload
        )
        
        if response.status_code == 200:
            print("✅ File updated successfully")
        else:
            print(f"⚠️ File update failed: {response.status_code}")
            print(f"Response: {response.text}")
    except Exception as e:
        print(f"⚠️ File update error: {str(e)}")
    
    # Test delete (commented out to keep test files)
    """
    try:
        response = requests.delete(f"{BACKEND_URL}/storage/file/{file_id}")
        
        if response.status_code == 200:
            print("✅ File deleted successfully")
        else:
            print(f"❌ File delete failed: {response.status_code}")
            print(f"Response: {response.text}")
    except Exception as e:
        print(f"❌ File delete error: {str(e)}")
    """

def main():
    print("🚀 Backend R2 Storage Implementation Test")
    print("=" * 50)
    
    # Test storage health
    if not test_storage_health():
        print("\n❌ Storage health check failed. Please check R2 configuration.")
        return
    
    # Test upload URL generation
    upload_result = test_generate_upload_url()
    if upload_result:
        file_id = upload_result.get('fileId')
        
        # Test file info
        test_file_info(file_id)
        
        # Test download URL
        test_download_url(file_id)
    
    # Test direct upload
    direct_result = test_direct_upload()
    if direct_result:
        direct_file_id = direct_result.get('fileId')
        
        # Test file info for direct upload
        test_file_info(direct_file_id)
        
        # Test download URL for direct upload
        test_download_url(direct_file_id)
        
        # Test file operations
        test_file_operations(direct_file_id)
    
    # Test unit files listing
    test_unit_files()
    
    print("\n🎉 Backend R2 storage test completed!")
    print("💡 Check the results above to verify all functionality is working.")

if __name__ == "__main__":
    main()
