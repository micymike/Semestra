# Test script for Supabase document embeddings
# Usage: .\test-embeddings.ps1 -SupabaseUrl "https://your-project.supabase.co" -AnonKey "your-key" -FileId "test-123"

param(
    [string]$SupabaseUrl = "https://your-project.supabase.co",
    [string]$AnonKey = "your-anon-key",
    [string]$FileId = "test-file-$(Get-Random)",
    [string]$UnitId = "test-unit-456",
    [string]$FileName = "test-document.txt",
    [string]$DocumentPath = ".\test-document.txt"
)

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Testing Supabase Document Embeddings" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Configuration
Write-Host "Configuration:" -ForegroundColor Yellow
Write-Host "  Supabase URL: $SupabaseUrl"
Write-Host "  File ID: $FileId"
Write-Host "  Unit ID: $UnitId"
Write-Host "  File Name: $FileName"
Write-Host ""

# Read the test document
if (-not (Test-Path $DocumentPath)) {
    Write-Host "Error: Document not found at $DocumentPath" -ForegroundColor Red
    exit 1
}

$fileContent = Get-Content $DocumentPath -Raw
Write-Host "Document loaded: $(($fileContent.Length)) characters" -ForegroundColor Green
Write-Host ""

# Test 1: Call the process-embeddings function
Write-Host "[TEST 1] Calling process-embeddings function..." -ForegroundColor Cyan
Write-Host ""

$body = @{
    fileId = $FileId
    text = $fileContent
    unitId = $UnitId
    fileName = $FileName
} | ConvertTo-Json

try {
    $response = Invoke-WebRequest -Uri "$SupabaseUrl/functions/v1/process-embeddings" `
        -Method POST `
        -Headers @{
            "Authorization" = "Bearer $AnonKey"
            "apikey" = "$AnonKey"
            "Content-Type" = "application/json"
        } `
        -Body $body `
        -Verbose

    Write-Host "Status: $($response.StatusCode)" -ForegroundColor Green
    Write-Host "Response: $($response.Content)" -ForegroundColor Green
} catch {
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Response: $($_.Exception.Response.Content)" -ForegroundColor Red
}

Write-Host ""
Write-Host "[TEST 1] Complete" -ForegroundColor Green
Write-Host ""

# Wait a moment for processing
Write-Host "Waiting 3 seconds for processing..." -ForegroundColor Yellow
Start-Sleep -Seconds 3

# Test 2: Check if embeddings were created
Write-Host "[TEST 2] Checking if embeddings were created..." -ForegroundColor Cyan
Write-Host ""

try {
    $response = Invoke-WebRequest -Uri "$SupabaseUrl/rest/v1/document_embeddings?file_id=eq.$FileId&select=*" `
        -Method GET `
        -Headers @{
            "Authorization" = "Bearer $AnonKey"
            "apikey" = "$AnonKey"
            "Content-Type" = "application/json"
        } `
        -Verbose

    $embeddings = $response.Content | ConvertFrom-Json
    Write-Host "Found $($embeddings.Count) embeddings" -ForegroundColor Green
    
    if ($embeddings.Count -gt 0) {
        Write-Host "First embedding:" -ForegroundColor Yellow
        Write-Host "  Chunk Index: $($embeddings[0].chunk_index)"
        Write-Host "  Chunk Text: $($embeddings[0].chunk_text.Substring(0, [Math]::Min(100, $embeddings[0].chunk_text.Length)))..."
        Write-Host "  Embedding Vector Length: $(($embeddings[0].embedding | ConvertFrom-Json).Count)"
    }
} catch {
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host ""
Write-Host "[TEST 2] Complete" -ForegroundColor Green
Write-Host ""

# Test 3: Check embedding job status
Write-Host "[TEST 3] Checking embedding job status..." -ForegroundColor Cyan
Write-Host ""

try {
    $response = Invoke-WebRequest -Uri "$SupabaseUrl/rest/v1/embedding_jobs?file_id=eq.$FileId&select=*" `
        -Method GET `
        -Headers @{
            "Authorization" = "Bearer $AnonKey"
            "apikey" = "$AnonKey"
            "Content-Type" = "application/json"
        } `
        -Verbose

    $jobs = $response.Content | ConvertFrom-Json
    Write-Host "Found $($jobs.Count) job(s)" -ForegroundColor Green
    
    if ($jobs.Count -gt 0) {
        $job = $jobs[0]
        Write-Host "Job Status:" -ForegroundColor Yellow
        Write-Host "  ID: $($job.id)"
        Write-Host "  Status: $($job.status)"
        Write-Host "  Total Chunks: $($job.total_chunks)"
        Write-Host "  Processed Chunks: $($job.processed_chunks)"
        Write-Host "  Created At: $($job.created_at)"
        
        if ($job.error) {
            Write-Host "  Error: $($job.error)" -ForegroundColor Red
        }
    }
} catch {
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "All tests completed" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "1. Check the Supabase dashboard for embedding_jobs table"
Write-Host "2. Verify document_embeddings table has entries for your file"
Write-Host "3. Check the function logs in Supabase for any errors"
Write-Host "4. Query embeddings with: SELECT * FROM document_embeddings WHERE file_id = '$FileId'"
Write-Host ""
