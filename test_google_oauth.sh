#!/bin/bash
# Test Google OAuth authorize endpoint
RESP=$(curl -sS -D - 'https://db.semestra.co.ke/auth/v1/authorize?provider=google&redirect_to=https://app.semestra.co.ke/auth/callback' \
  -H 'apikey: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyAgCiAgICAicm9sZSI6ICJhbm9uIiwKICAgICJpc3MiOiAic3VwYWJhc2UtZGVtbyIsCiAgICAiaWF0IjogMTY0MTc2OTIwMCwKICAgICJleHAiOiAxNzk5NTM1NjAwCn0.dc_X5iR_VP_qT0zsiyj_I_OZ2T9FtRU2BBNWN8Bu4GE' 2>&1)

echo "$RESP" | head -20

# Extract the Location header
LOCATION=$(echo "$RESP" | grep -i '^location:' | tr -d '\r')
echo ""
echo "Redirect to Google: $LOCATION"

# Check if it contains the correct redirect URI
if echo "$LOCATION" | grep -q 'redirect_uri'; then
  REDIRECT_URI=$(echo "$LOCATION" | grep -oP 'redirect_uri=[^&]*' | urldecode 2>/dev/null || echo "$LOCATION" | grep -oP 'redirect_uri=[^&]*')
  echo ""
  echo "Google OAuth redirect_uri: $REDIRECT_URI"
fi