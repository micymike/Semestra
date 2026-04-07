#!/bin/bash

# Extract the private key properly from JSON
PRIVATE_KEY=$(python -c "
import json
with open('semestra-6457c-firebase-adminsdk-fbsvc-c2d9f0d86c.json', 'r') as f:
    creds = json.load(f)
print(creds['private_key'])
")

echo "Setting FIREBASE_PRIVATE_KEY..."
echo "$PRIVATE_KEY" | npx supabase secrets set FIREBASE_PRIVATE_KEY

echo "Firebase private key set successfully!"
