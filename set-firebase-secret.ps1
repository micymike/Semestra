$jsonFile = "semestra-6457c-firebase-adminsdk-fbsvc-c2d9f0d86c.json"
$json = Get-Content $jsonFile | ConvertFrom-Json
$privateKey = $json.private_key

npx supabase secrets set FIREBASE_PRIVATE_KEY=$privateKey
