#!/bin/bash
GROQ_KEY=$(grep '^GROQ_API_KEY=' /root/Semestra/backend/.env | cut -d= -f2)
echo "Key: ${GROQ_KEY:0:20}..."

echo "=== Testing models endpoint ==="
curl -sS --max-time 10 'https://api.groq.com/openai/v1/models' \
  -H "Authorization: Bearer $GROQ_KEY" 2>&1 | head -3

echo ""
echo "=== Testing chat completion ==="
curl -sS --max-time 15 'https://api.groq.com/openai/v1/chat/completions' \
  -H "Authorization: Bearer $GROQ_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"openai/gpt-oss-120b","messages":[{"role":"user","content":"Say hello"}],"max_tokens":10}' 2>&1

echo ""
echo "=== Checking recent backend errors ==="
docker logs semestra-backend --since=1h 2>&1 | grep -aE 'Groq|groq|404|AI|ai.*error' | tail -10