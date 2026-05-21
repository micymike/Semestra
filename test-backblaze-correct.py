import boto3
import mimetypes
from botocore.exceptions import ClientError

def upload_to_b2_smart():
    # Credentials
    key_id = "0056733bdc7e02a0000000003" 
    application_key = "K005IGtgmWoJN4D0pSBrAkkkFo7MkuE"
    bucket_name = "semestra"
    endpoint = 'https://s3.us-east-005.backblazeb2.com'
    region = 'us-east-005'

    # The file you want to upload
    file_path = "test.txt" 
    
    # 🔍 STEP 1: Detect the content type automatically
    # If it can't guess, it defaults to 'application/octet-stream' (download)
    content_type, _ = mimetypes.guess_type(file_path)
    if content_type is None:
        content_type = 'application/octet-stream'
    
    print(f"📄 File: {file_path}")
    print(f"🏷️  Detected Type: {content_type}")

    # Initialize client
    s3 = boto3.client(
        's3',
        endpoint_url=endpoint,
        aws_access_key_id=key_id,
        aws_secret_access_key=application_key,
        region_name=region
    )

    try:
        print(f"📤 Uploading to {bucket_name}...")
        
        # 🚀 STEP 2: Pass the detected ContentType in ExtraArgs
        s3.upload_file(
            file_path, 
            bucket_name, 
            file_path, 
            ExtraArgs={
                'ACL': 'public-read',
                'ContentType': content_type
            }
        )
        
        public_url = f"https://f005.backblazeb2.com/file/{bucket_name}/{file_path}"
        print(f"✅ SUCCESS!")
        print(f"🔗 View in browser: {public_url}")
        
    except ClientError as e:
        print(f"❌ Upload Failed: {e}")

if __name__ == "__main__":
    upload_to_b2_smart()
