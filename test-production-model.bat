@echo off
echo ========================================
echo Production Model Test
echo ========================================
echo.

echo Testing BAAI/bge-small-en-v1.5 with academic/educational queries...
echo This verifies your current model is working correctly with real use cases.
echo.

:: Run the production model test
node test-production-model.js

echo.
echo ========================================
echo Production test completed! Check results above.
echo ========================================
echo.

pause
