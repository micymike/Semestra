#!/bin/bash
echo "=== Testing Groq API ==="

# Test DNS resolution
echo "1. DNS resolution for api.groq.com:"
nslookup api.groq.com 2>&1 | head -5
echo ""

# Test API connectivity
echo "2. Testing Groq API connection:"
RESP=$(curl -sS --max-time 10 'https://api.groq.com/openai/v1/models' \
  -H 'Authorization: Bearer gsk_jHiftl8s7L*/lnOQWlw7pQWGdyb3FYxtLfNdMZhybkiqqanb8ZnH0N' 2>&1)

if echo "$RESP" | grep -q '"data"'; then
  echo "API connection: OK"
  echo ""
  echo "3. Available models with 'oss' or 'gpt':"
  echvo "$RESP" | python3 -c "
import json, sys
d = json.load(sys.stdin)
models = [m['id'] for m in d.get('data', [])]
for m in sorted(models):
    if 'oss' in m or 'gpt' in m:
        print(f'  {m}')
"
  echo ""
  echo "4. Testing chat completion with openai/gpt-oss-120b:"
  CHAT_RESP=$(curl -sS --max-time 15 'https://api.groq.com/openai/v1/chat/completions' \
    -H 'Authorization: Bearer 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' \
    -H 'Content-Type: application/json' \
    -d '{"model":"openai/gpt-oss-120b","messages":[{"role":"user","content":"Say hello"}],"max_tokens":10}')
  echo "$CHAT_RESP" | python3 -c "
import json, sys
d = json.load(sys.stdin)
if 'error' in d:
    print(f'  ERROR: {d[\"error\"][\"message\"]}')
elif 'choices' in d:
    print(f'  SUCCESS: {d[\"choices\"][0][\"message\"][\"content\"][:50]}')
else:
    print(f'  Unexpected response: {str(d)[:200]}')
" 2>&1
else
  echo "API connection FAILED"
  echo "$RESP" | head -5
fi