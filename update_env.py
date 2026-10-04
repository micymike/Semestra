import re

env_path = '/root/Semestra/backend/.env'

with open(env_path, 'r') as f:
    content = f.read()

replacements = {
    'SUPABASE_URL': 'http://localhost:8000',
    'SUPABASE_SERVICE_ROLE_KEY': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyAgCiAgICAicm9sZSI6ICJzZXJ2aWNlX3JvbGUiLAogICAgImlzcyI6ICJzdXBhYmFzZS1kZW1vIiwKICAgICJpYXQiOiAxNjQxNzY5MjAwLAogICAgImV4cCI6IDE3OTk1MzU2MDAKfQ.DaYlNEoUrrEn2Ig7tqibS-PHK5vgusbcbo7X36XVt4Q',
    'EXPO_PUBLIC_SUPABASE_URL': 'http://13.140.148.126:8000',
    'EXPO_PUBLIC_SUPABASE_ANON_KEY': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyAgCiAgICAicm9sZSI6ICJhbm9uIiwKICAgICJpc3MiOiAic3VwYWJhc2UtZGVtbyIsCiAgICAiaWF0IjogMTY0MTc2OTIwMCwKICAgICJleHAiOiAxNzk5NTM1NjAwCn0.dc_X5iR_VP_qT0zsiyj_I_OZ2T9FtRU2BBNWN8Bu4GE',
}

lines = content.split('\n')
new_lines = []
changes = []
for line in lines:
    modified = False
    for key, value in replacements.items():
        if line.startswith(key + '='):
            old_val = line.split('=', 1)[1]
            new_lines.append(key + '=' + value)
            changes.append(key + ': ' + old_val[:40] + '... -> ' + value[:40] + '...')
            modified = True
            break
    if not modified:
        new_lines.append(line)

with open(env_path, 'w') as f:
    f.write('\n'.join(new_lines))

print('Updated ' + str(len(changes)) + ' variables:')
for c in changes:
    print('  ' + c)