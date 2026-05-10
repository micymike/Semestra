#!/usr/bin/env python3
"""
Comprehensive Backblaze B2 Testing Suite for Backend Integration
Tests all scenarios before implementing in NestJS backend
"""

import boto3
import mimetypes
import requests
import time
import os
from botocore.exceptions import ClientError
from typing import Dict, Any, List

class BackblazeB2Tester:
    def __init__(self):
        # Backblaze B2 Credentials
        self.key_id = "0056733bdc7e02a0000000003" 
        self.application_key = "K005IGtgmWoJN4D0pSBrAkkkFo7MkuE"
        self.bucket_name = "semestra"
        self.region = "us-east-005"
        self.endpoint = "https://s3.us-east-005.backblazeb2.com"
        self.public_url_base = "https://f005.backblazeb2.com/file"
        
        # Initialize S3 client
        self.s3 = boto3.client(
            's3',
            endpoint_url=self.endpoint,
            aws_access_key_id=self.key_id,
            aws_secret_access_key=self.application_key,
            region_name=self.region
        )
        
        self.test_results = []
    
    def log_test(self, test_name: str, passed: bool, details: str = ""):
        """Log test result"""
        status = "✅ PASS" if passed else "❌ FAIL"
        self.test_results.append({
            "test": test_name,
            "status": status,
            "details": details,
            "timestamp": time.time()
        })
        print(f"{status}: {test_name}")
        if details:
            print(f"   Details: {details}")
    
    def test_1_basic_upload(self) -> bool:
        """Test 1: Basic file upload"""
        try:
            # Create test file
            test_file = "test-basic.txt"
            with open(test_file, "w") as f:
                f.write("Basic upload test - Backblaze B2 Integration")
            
            # Upload file
            self.s3.upload_file(
                test_file, 
                self.bucket_name, 
                f"tests/{test_file}",
                ExtraArgs={
                    'ACL': 'public-read',
                    'ContentType': 'text/plain'
                }
            )
            
            # Verify upload
            response = self.s3.head_object(Bucket=self.bucket_name, Key=f"tests/{test_file}")
            
            # Cleanup
            os.remove(test_file)
            self.s3.delete_object(Bucket=self.bucket_name, Key=f"tests/{test_file}")
            
            self.log_test("Basic Upload", True, f"Size: {response['ContentLength']} bytes")
            return True
            
        except Exception as e:
            self.log_test("Basic Upload", False, str(e))
            return False
    
    def test_2_content_type_detection(self) -> bool:
        """Test 2: Content type detection and handling"""
        try:
            test_files = [
                ("test.pdf", "application/pdf", "%PDF-1.4 test content"),
                ("test.jpg", "image/jpeg", "binary jpeg data"),
                ("test.html", "text/html", "<html><body>Test</body></html>"),
                ("test.json", "application/json", '{"test": "data"}'),
                ("test.txt", "text/plain", "Plain text content")
            ]
            
            for filename, expected_type, content in test_files:
                # Create test file
                with open(filename, "w" if not filename.endswith('.jpg') else "wb") as f:
                    if filename.endswith('.jpg'):
                        f.write(b"binary_jpeg_data")
                    else:
                        f.write(content)
                
                # Detect content type
                detected_type, _ = mimetypes.guess_type(filename)
                if detected_type is None:
                    detected_type = 'application/octet-stream'
                
                # Upload with detected content type
                self.s3.upload_file(
                    filename,
                    self.bucket_name,
                    f"tests/{filename}",
                    ExtraArgs={
                        'ACL': 'public-read',
                        'ContentType': detected_type
                    }
                )
                
                # Verify
                response = self.s3.head_object(Bucket=self.bucket_name, Key=f"tests/{filename}")
                
                # Cleanup
                os.remove(filename)
                self.s3.delete_object(Bucket=self.bucket_name, Key=f"tests/{filename}")
                
                if response.get('ContentType') != detected_type:
                    raise Exception(f"Content type mismatch: expected {detected_type}, got {response.get('ContentType')}")
            
            self.log_test("Content Type Detection", True, f"Tested {len(test_files)} file types")
            return True
            
        except Exception as e:
            self.log_test("Content Type Detection", False, str(e))
            return False
    
    def test_3_public_access(self) -> bool:
        """Test 3: Public URL accessibility"""
        try:
            test_file = "test-public.txt"
            test_content = "Public access test - should be visible in browser"
            
            # Create and upload file
            with open(test_file, "w") as f:
                f.write(test_content)
            
            file_key = f"tests/{test_file}"
            self.s3.upload_file(
                test_file,
                self.bucket_name,
                file_key,
                ExtraArgs={
                    'ACL': 'public-read',
                    'ContentType': 'text/plain'
                }
            )
            
            # Generate public URL
            public_url = f"{self.public_url_base}/{self.bucket_name}/{file_key}"
            
            # Test public access
            response = requests.get(public_url, timeout=10)
            
            # Cleanup
            os.remove(test_file)
            self.s3.delete_object(Bucket=self.bucket_name, Key=file_key)
            
            if response.status_code == 200 and test_content in response.text:
                self.log_test("Public Access", True, f"URL accessible: {public_url}")
                return True
            else:
                raise Exception(f"Status: {response.status_code}, Content mismatch")
                
        except Exception as e:
            self.log_test("Public Access", False, str(e))
            return False
    
    def test_4_large_file_upload(self) -> bool:
        """Test 4: Large file upload (>5MB)"""
        try:
            test_file = "test-large.txt"
            
            # Create 10MB test file
            with open(test_file, "w") as f:
                f.write("Large file test data " * 200000)  # ~10MB
            
            # Upload
            start_time = time.time()
            self.s3.upload_file(
                test_file,
                self.bucket_name,
                f"tests/{test_file}",
                ExtraArgs={
                    'ACL': 'public-read',
                    'ContentType': 'text/plain'
                }
            )
            upload_time = time.time() - start_time
            
            # Verify
            response = self.s3.head_object(Bucket=self.bucket_name, Key=f"tests/{test_file}")
            
            # Cleanup
            os.remove(test_file)
            self.s3.delete_object(Bucket=self.bucket_name, Key=f"tests/{test_file}")
            
            self.log_test("Large File Upload", True, 
                         f"Size: {response['ContentLength']} bytes, Time: {upload_time:.2f}s")
            return True
            
        except Exception as e:
            self.log_test("Large File Upload", False, str(e))
            return False
    
    def test_5_file_metadata(self) -> bool:
        """Test 5: File metadata handling"""
        try:
            test_file = "test-metadata.txt"
            metadata = {
                'unitId': 'test-unit-123',
                'originalName': 'original-filename.txt',
                'uploadedAt': '2025-01-01T00:00:00Z',
                'userId': 'user-456',
                'customField': 'custom-value'
            }
            
            # Create test file
            with open(test_file, "w") as f:
                f.write("Metadata test")
            
            # Upload with metadata
            self.s3.upload_file(
                test_file,
                self.bucket_name,
                f"tests/{test_file}",
                ExtraArgs={
                    'ACL': 'public-read',
                    'ContentType': 'text/plain',
                    'Metadata': metadata
                }
            )
            
            # Verify metadata
            response = self.s3.head_object(Bucket=self.bucket_name, Key=f"tests/{test_file}")
            
            # Cleanup
            os.remove(test_file)
            self.s3.delete_object(Bucket=self.bucket_name, Key=f"tests/{test_file}")
            
            # Check metadata (Backblaze B2 converts keys to lowercase)
            stored_metadata = response.get('Metadata', {})
            for key, value in metadata.items():
                lowercase_key = key.lower()
                if stored_metadata.get(lowercase_key) != value:
                    raise Exception(f"Metadata mismatch for {key}: expected {value}, got {stored_metadata.get(lowercase_key)}")
            
            self.log_test("File Metadata", True, f"Stored {len(metadata)} metadata fields")
            return True
            
        except Exception as e:
            self.log_test("File Metadata", False, str(e))
            return False
    
    def test_6_folder_structure(self) -> bool:
        """Test 6: Nested folder structure"""
        try:
            test_files = [
                ("units/unit1/documents/file1.txt", "Content 1"),
                ("units/unit1/videos/file2.mp4", "binary video data"),
                ("units/unit2/documents/file3.pdf", "PDF content"),
                ("units/unit2/images/file4.jpg", "binary image data"),
                ("shared/documents/file5.docx", "Document content")
            ]
            
            for file_path, content in test_files:
                # Create test file
                filename = os.path.basename(file_path)
                with open(filename, "w" if not file_path.endswith(('.mp4', '.jpg')) else "wb") as f:
                    if file_path.endswith(('.mp4', '.jpg')):
                        f.write(b"binary_data")
                    else:
                        f.write(content)
                
                # Upload
                content_type, _ = mimetypes.guess_type(filename)
                if content_type is None:
                    content_type = 'application/octet-stream'
                
                self.s3.upload_file(
                    filename,
                    self.bucket_name,
                    file_path,
                    ExtraArgs={
                        'ACL': 'public-read',
                        'ContentType': content_type
                    }
                )
                
                # Verify
                response = self.s3.head_object(Bucket=self.bucket_name, Key=file_path)
                
                # Cleanup
                os.remove(filename)
                self.s3.delete_object(Bucket=self.bucket_name, Key=file_path)
            
            self.log_test("Folder Structure", True, f"Tested {len(test_files)} nested paths")
            return True
            
        except Exception as e:
            self.log_test("Folder Structure", False, str(e))
            return False
    
    def test_7_error_handling(self) -> bool:
        """Test 7: Error handling and edge cases"""
        try:
            # Test uploading to non-existent bucket
            try:
                self.s3.head_object(Bucket="non-existent-bucket", Key="test.txt")
                raise Exception("Should have failed for non-existent bucket")
            except ClientError as e:
                # Backblaze B2 may return different error codes for non-existent bucket
                valid_error_codes = ['NoSuchBucket', '404', '403']
                if e.response['Error']['Code'] not in valid_error_codes:
                    raise Exception(f"Wrong error code: {e.response['Error']['Code']}")
            
            # Test accessing non-existent file
            try:
                self.s3.head_object(Bucket=self.bucket_name, Key="non-existent-file.txt")
                raise Exception("Should have failed for non-existent file")
            except ClientError as e:
                if e.response['Error']['Code'] != '404':
                    raise Exception(f"Wrong error code: {e.response['Error']['Code']}")
            
            # Test empty file upload
            empty_file = "test-empty.txt"
            with open(empty_file, "w") as f:
                f.write("")  # Empty file
            
            self.s3.upload_file(
                empty_file,
                self.bucket_name,
                f"tests/{empty_file}",
                ExtraArgs={
                    'ACL': 'public-read',
                    'ContentType': 'text/plain'
                }
            )
            
            # Verify empty file
            response = self.s3.head_object(Bucket=self.bucket_name, Key=f"tests/{empty_file}")
            
            # Cleanup
            os.remove(empty_file)
            self.s3.delete_object(Bucket=self.bucket_name, Key=f"tests/{empty_file}")
            
            if response['ContentLength'] != 0:
                raise Exception(f"Empty file size mismatch: {response['ContentLength']}")
            
            self.log_test("Error Handling", True, "All error cases handled correctly")
            return True
            
        except Exception as e:
            self.log_test("Error Handling", False, str(e))
            return False
    
    def test_8_performance_benchmarks(self) -> bool:
        """Test 8: Performance benchmarks"""
        try:
            sizes = [1024, 10240, 102400, 1048576]  # 1KB, 10KB, 100KB, 1MB
            results = []
            
            for size in sizes:
                test_file = f"test-{size}.txt"
                
                # Create test file of specific size
                with open(test_file, "w") as f:
                    f.write("x" * size)
                
                # Measure upload time
                start_time = time.time()
                self.s3.upload_file(
                    test_file,
                    self.bucket_name,
                    f"tests/{test_file}",
                    ExtraArgs={
                        'ACL': 'public-read',
                        'ContentType': 'text/plain'
                    }
                )
                upload_time = time.time() - start_time
                
                # Calculate throughput
                throughput = (size / 1024 / 1024) / upload_time  # MB/s
                
                results.append({
                    'size': size,
                    'time': upload_time,
                    'throughput': throughput
                })
                
                # Cleanup
                os.remove(test_file)
                self.s3.delete_object(Bucket=self.bucket_name, Key=f"tests/{test_file}")
            
            avg_throughput = sum(r['throughput'] for r in results) / len(results)
            
            self.log_test("Performance Benchmarks", True, 
                         f"Avg throughput: {avg_throughput:.2f} MB/s")
            return True
            
        except Exception as e:
            self.log_test("Performance Benchmarks", False, str(e))
            return False
    
    def run_all_tests(self) -> Dict[str, Any]:
        """Run all tests and return results"""
        print("🚀 Starting Backblaze B2 Integration Tests\n")
        
        tests = [
            self.test_1_basic_upload,
            self.test_2_content_type_detection,
            self.test_3_public_access,
            self.test_4_large_file_upload,
            self.test_5_file_metadata,
            self.test_6_folder_structure,
            self.test_7_error_handling,
            self.test_8_performance_benchmarks
        ]
        
        for test in tests:
            test()
            time.sleep(0.5)  # Brief pause between tests
        
        # Generate summary
        passed = sum(1 for result in self.test_results if "PASS" in result["status"])
        total = len(self.test_results)
        
        print(f"\n📊 Test Summary: {passed}/{total} tests passed")
        
        if passed == total:
            print("✅ All tests passed! Ready for backend integration.")
        else:
            print("❌ Some tests failed. Review and fix before backend integration.")
        
        return {
            "total_tests": total,
            "passed_tests": passed,
            "failed_tests": total - passed,
            "success_rate": (passed / total) * 100,
            "results": self.test_results
        }

def main():
    """Main test runner"""
    tester = BackblazeB2Tester()
    results = tester.run_all_tests()
    
    # Save results to file
    import json
    with open("backblaze-test-results.json", "w") as f:
        json.dump(results, f, indent=2)
    
    print(f"\n📄 Detailed results saved to: backblaze-test-results.json")
    
    return results["success_rate"] == 100.0

if __name__ == "__main__":
    success = main()
    exit(0 if success else 1)
