import boto3
from botocore.exceptions import ClientError

# Test metadata handling
key_id = "0056733bdc7e02a0000000003" 
application_key = "K005IGtgmWoJN4D0pSBrAkkkFo7MkuE"
bucket_name = "semestra"
region = "us-east-005"
endpoint = "https://s3.us-east-005.backblazeb2.com"

s3 = boto3.client(
    's3',
    endpoint_url=endpoint,
    aws_access_key_id=key_id,
    aws_secret_access_key=application_key,
    region_name=region
)

# Create test file
test_file = "debug-metadata.txt"
with open(test_file, "w") as f:
    f.write("Debug metadata test")

metadata = {
    'unitId': 'test-unit-123',
    'originalName': 'original-filename.txt',
    'uploadedAt': '2025-01-01T00:00:00Z',
    'userId': 'user-456',
    'customField': 'custom-value'
}

# Upload with metadata
try:
    s3.upload_file(
        test_file,
        bucket_name,
        f"tests/{test_file}",
        ExtraArgs={
            'ACL': 'public-read',
            'ContentType': 'text/plain',
            'Metadata': metadata
        }
    )
    
    # Check metadata
    response = s3.head_object(Bucket=bucket_name, Key=f"tests/{test_file}")
    print("Response metadata:", response.get('Metadata', {}))
    print("All response keys:", response.keys())
    
    # Cleanup
    s3.delete_object(Bucket=bucket_name, Key=f"tests/{test_file}")
    
except Exception as e:
    print("Error:", e)

import os
os.remove(test_file)
