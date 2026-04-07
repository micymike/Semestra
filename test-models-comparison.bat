@echo off
echo ========================================
echo HuggingFace Model Comparison Test
echo ========================================
echo.

echo Testing multiple embedding models to find the best performer...
echo.

:: Run the model comparison test
node test-embedding-models.js

echo.
echo ========================================
echo Test completed! Check the results above.
echo ========================================
echo.

pause
