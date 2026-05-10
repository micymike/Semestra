import boto3
from botocore.exceptions import ClientError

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

# Test accessing non-existent file
try:
    response = s3.head_object(Bucket=bucket_name, Key="non-existent-file.txt")
    print("Should not reach here")
except ClientError as e:
    print("Error code:", e.response['Error']['Code'])
    print("Error message:", e.response['Error']['Message'])
    print("Full error:", e)
