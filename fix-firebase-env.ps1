# Fix Firebase Private Key Environment Variable
$jsonContent = Get-Content "semestra-6457c-firebase-adminsdk-fbsvc-c2d9f0d86c.json" -Raw
$creds = $jsonContent | ConvertFrom-Json
$privateKey = $creds.private_key

Write-Host "Setting FIREBASE_PRIVATE_KEY with correct format..."
Write-Host "Private key length: $($privateKey.Length)"

# Set the environment variable using npx supabase
$env:FIREBASE_PRIVATE_KEY = $privateKey
$privateKey | npx supabase secrets set FIREBASE_PRIVATE_KEY

Write-Host "Firebase private key updated successfully!"

# Also set other Firebase variables for completeness
$projectId = $creds.project_id
$clientEmail = $creds.client_email

npx supabase secrets set FIREBASE_PROJECT_ID="$projectId"
npx supabase secrets set FIREBASE_CLIENT_EMAIL="$clientEmail"

Write-Host "All Firebase environment variables updated!"
Write-Host "Project ID: $projectId"
Write-Host "Client Email: $clientEmail"
