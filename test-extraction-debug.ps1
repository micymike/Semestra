# Test script for PDF extraction using PowerShell
# Tests the extract-text edge function with the actual file ID from logs

Write-Host "🧪 Testing PDF Extraction Edge Function" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

# Your Supabase project details
$supabaseUrl = "https://xhwpzcqgjfhimxhozzxj.supabase.co"
$supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExNDQwNzAsImV4cCI6MjA4NjcyMDA3MH0.U6S4n5XDPjh8n3dkWCBTTV6IwH_ttyZlEyQLLJ5sMSg"
$functionUrl = "$supabaseUrl/functions/v1/extract-text"

# Test file ID from your logs
$testFileId = "file_1775321010428_9lofhp6f0"

Write-Host "📋 Test Configuration:" -ForegroundColor Yellow
Write-Host "   Function URL: $functionUrl" -ForegroundColor White
Write-Host "   Test File ID: $testFileId" -ForegroundColor White
Write-Host "   File Name: Document 2_The Formal Compensation Model" -ForegroundColor White
Write-Host ""

# Test the extraction
Write-Host "🚀 Sending extraction request..." -ForegroundColor Green
Write-Host ""

$headers = @{
    "Authorization" = "Bearer $supabaseAnonKey"
    "Content-Type" = "application/json"
}

$body = @{
    fileId = $testFileId
    maxChars = 50000
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri $functionUrl -Method Post -Headers $headers -Body $body
    $response | ConvertTo-Json -Depth 10
    
    Write-Host ""
    Write-Host "📊 Extraction Results:" -ForegroundColor Yellow
    Write-Host "   Characters extracted: $($response.charCount)" -ForegroundColor White
    Write-Host "   Method used: $($response.method)" -ForegroundColor White
    Write-Host "   Text preview: $($response.text.Substring(0, [Math]::Min(200, $response.text.Length)))..." -ForegroundColor White
    
} catch {
    Write-Host "❌ Error occurred:" -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    if ($_.Exception.Response) {
        Write-Host "Status Code: $($_.Exception.Response.StatusCode)" -ForegroundColor Red
        Write-Host "Content: $($_.Exception.Response.Content | ConvertFrom-Json)" -ForegroundColor Red
    }
}

Write-Host ""
Write-Host "✅ Test completed!" -ForegroundColor Green
Write-Host ""
Write-Host "🔍 Next steps:" -ForegroundColor Cyan
Write-Host "1. If extraction succeeds, check the files table for extracted_text" -ForegroundColor White
Write-Host "2. Then test the process-embeddings function" -ForegroundColor White
Write-Host "3. Finally test the AI chat with the extracted content" -ForegroundColor White
