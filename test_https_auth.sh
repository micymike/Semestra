#!/bin/bash
# Test email/password auth via HTTPS
RESPONSE=$(curl -sS -X POST 'https://db.semestra.co.ke/auth/v1/token?grant_type=password' \
  -H 'apikey: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyAgCiAgICAicm9sZSI6ICJhbm9uIiwKICAgICJpc3MiOiAic3VwYWJhc2UtZGVtbyIsCiAgICAiaWF0IjogMTY0MTc2OTIwMCwKICAgICJleHAiOiAxNzk5NTM1NjAwCn0.dc_X5iR_VP_qT0zsiyj_I_OZ2T9FtRU2BBNWN8Bu4GE' \
  -H 'Content-Type: application/json' \
  -d '{"email":"uniconnect693@gmail.com","password":"@13353Mike"}')

if echo "$RESPONSE" | grep -q "access_token"; then
  echo "=== EMAIL/PASSWORD AUTH: SUCCESS ==="
  echo "$RESPONSE" | python3 -c "
import json, sys
d = json.load(sys.stdin)
u = d.get('user', {})
print(f\"User: {u.get('email')} (ID: {u.get('id')})\")
print(f\"Providers: {u.get('app_metadata',{}).get('providers',[])}\")
"
else
  echo "=== EMAIL/PASSWORD AUTH: FAILED ==="
  echo "$RESPONSE"
fi

echo ""

# Test Google OAuth endpoint (just check if it's configured)
echo "=== Testing Google OAuth configuration ==="
GOOGLE_RESP=$(curl -sS 'https://db.semestra.co.ke/auth/v1/settings' \
  -H 'apikey: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyAgCiAgICAicm9sZSI6ICJhbm9uIiwKICAgICJpc3MiOiAic3VwYWJhc2UtZGVtbyIsCiAgICAiaWF0IjogMTY0MTc2OTIwMCwKICAgICJleHAiOiAxNzk5NTM1NjAwCn0.dc_X5iR_VP_qT0zsiyj_I_OZ2T9FtRU2BBNWN8Bu4GE')

echo "$GOOGLE_RESP" | python3 -c "
import json, sys
d = json.load(sys.stdin)
external = d.get('external', {})
print(f\"External providers: {list(external.keys())}\")
print(f\"Google enabled: {external.get('google', False)}\")
" 2>&1 || echo "Could not parse settings"