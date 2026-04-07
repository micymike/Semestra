$SUPABASE_URL = "https://xhwpzcqgjfhimxhozzxj.supabase.co"
$ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExNDQwNzAsImV4cCI6MjA4NjcyMDA3MH0.U6S4n5XDPjh8n3dkWCBTTV6IwH_ttyZlEyQLLJ5sMSg"

$headers = @{
    "apikey" = $ANON_KEY
    "Authorization" = "Bearer $ANON_KEY"
}

# Check files table
Write-Host "Checking files table..."
$response = Invoke-RestMethod -Uri "$SUPABASE_URL/rest/v1/files?select=id,title,file_url,file_type&limit=10" -Method GET -Headers $headers
Write-Host "Files found: $($response.Count)"
$response | Format-Table

if ($response.Count -gt 0) {
    $file = $response[0]
    Write-Host "`nTesting extract-text with: $($file.title) (ID: $($file.id))"
    
    $body = @{
        "fileId" = $file.id
        "maxChars" = 5000
    } | ConvertTo-Json
    
    $extractHeaders = @{
        "Content-Type" = "application/json"
        "apikey" = $ANON_KEY
        "Authorization" = "Bearer $ANON_KEY"
    }
    
    try {
        Write-Host "Calling extract-text function..."
        $extractResponse = Invoke-RestMethod -Uri "$SUPABASE_URL/functions/v1/extract-text" -Method POST -Headers $extractHeaders -Body $body
        Write-Host "Result:"
        $extractResponse | Format-List
        Write-Host "`nExtracted text (first 1000 chars):"
        Write-Host $extractResponse.text.Substring(0, [Math]::Min(1000, $extractResponse.text.Length))
    } catch {
        Write-Host "Error: $_"
        Write-Host $_.Exception.Response
    }
} else {
    Write-Host "No files found in database"
}