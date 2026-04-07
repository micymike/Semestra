# Test script for PDF extraction using PowerShell
# Tests the extract-text edge function with a sample file ID

Write-Host "🧪 Testing PDF Extraction Edge Function" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

# Your Supabase project details
$supabaseUrl = "https://xhwpzcqgjfhimxhozzxj.supabase.co"
$supabaseAnonKey = "YOUR_ANON_KEY_HERE"  # Replace with your actual anon key
$functionUrl = "$supabaseUrl/functions/v1/extract-text"

# Test file ID (replace with an actual file ID from your database)
$testFileId = "file_1775312073273_83h9lc4ib"

Write-Host "📋 Test Configuration:" -ForegroundColor Yellow
Write-Host "   Function URL: $functionUrl" -ForegroundColor White
Write-Host "   Test File ID: $testFileId" -ForegroundColor White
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
Write-Host "📊 Expected Response Structure:" -ForegroundColor Yellow
Write-Host "{" -ForegroundColor White
Write-Host "  `"fileId`": `"string`"," -ForegroundColor White
Write-Host "  `"fileName`": `"string`"," -ForegroundColor White
Write-Host "  `"text`": `"extracted text content...`"," -ForegroundColor White
Write-Host "  `"charCount`": number," -ForegroundColor White
Write-Host "  `"method`": `"pdf-parse`"" -ForegroundColor White
Write-Host "}" -ForegroundColor White
Write-Host ""
Write-Host "🔍 Check Supabase Dashboard for function logs if extraction fails" -ForegroundColor Cyan
