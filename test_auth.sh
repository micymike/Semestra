#!/bin/bash
# Test email/password auth via GoTrue
RESPONSE=$(curl -sS -X POST 'http://localhost:8000/auth/v1/token?grant_type=password' \
  -H 'apikey: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyAgCiAgICAicm9sZSI6ICJhbm9uIiwKICAgICJpc3MiOiAic3VwYWJhc2UtZGVtbyIsCiAgICAiaWF0IjogMTY0MTc2OTIwMCwKICAgICJleHAiOiAxNzk5NTM1NjAwCn0.dc_X5iR_VP_qT0zsiyj_I_OZ2T9FtRU2BBNWN8Bu4GE' \
  -H 'Content-Type: application/json' \
  -d '{"email":"uniconnect693@gmail.com","password":"@13353Mike"}')

echo "Response: $RESPONSE"

# Check if we got an access_token
if echo "$RESPONSE" | grep -q "access_token"; then
  echo ""
  echo "=== AUTH SUCCESS ==="
  echo "$RESPONSE" | python3 -c "
import json, sys
d = json.load(sys.stdin)
user = d.get('user', {})
print(f\"User ID: {user.get('id')}\")
print(f\"Email: {user.get('email')}\")
print(f\"Email confirmed: {user.get('email_confirmed_at', 'NOT CONFIRMED')}\")
print(f\"Created at: {user.get('created_at')}\")
print(f\"App metadata: {user.get('app_metadata', {})}\")
print(f\"User metadata: {user.get('user_metadata', {})}\")
print(f\"Has access token: {'yes' if d.get('access_token') else 'no'}\")
print(f\"Token expires in: {d.get('expires_in', 'N/A')} seconds\")
"
else
  echo ""
  echo "=== AUTH FAILED ==="
fi