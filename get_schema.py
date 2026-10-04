import urllib.request, json, sys

REF = 'xhwpzcqgjfhimxhozzxj'
KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MTE0NDA3MCwiZXhwIjoyMDg2NzIwMDcwfQ.XLo3IC9AH3x31H7LCPU9QPORITfpZh6IO_sMawFhfEg'
BASE = 'https://' + REF + '.supabase.co/rest/v1'

# Try various ways to get the OpenAPI spec
attempts = [
    ('GET root + accept openapi', BASE, {'apikey': KEY, 'Authorization': 'Bearer ' + KEY, 'Accept': 'application/openapi+json'}),
    ('GET root no slash', BASE.rstrip('/'), {'apikey': KEY, 'Authorization': 'Bearer ' + KEY, 'Accept': 'application/openapi+json'}),
    ('GET root just apikey', BASE, {'apikey': KEY, 'Accept': 'application/openapi+json'}),
]

for desc, url, headers in attempts:
    req = urllib.request.Request(url, headers=headers)
    try:
        resp = urllib.request.urlopen(req, timeout=15)
        data = resp.read().decode()
        print(desc + ': SUCCESS (' + str(len(data)) + ' bytes)')
        parsed = json.loads(data)
        defs = parsed.get('definitions', {})
        print('Tables in spec: ' + str(len(defs)))
        # Save the full spec
        with open('/tmp/openapi_spec.json', 'w') as f:
            json.dump(parsed, f, indent=2)
        # Print schema for each table
        for tname in sorted(defs.keys()):
            props = defs[tname].get('properties', {})
            required = defs[tname].get('required', [])
            cols = []
            for col, info in props.items():
                fmt = info.get('format', '')
                t = info.get('type', '')
                desc_col = info.get('description', '')
                nullable = col not in required
                cols.append(col + ': ' + t + (' (' + fmt + ')' if fmt else '') + ('' if nullable else ' NOT NULL'))
            print('  ' + tname + ': ' + ', '.join(cols))
        sys.exit(0)
    except urllib.error.HTTPError as e:
        body = e.read().decode()[:100]
        print(desc + ': HTTP ' + str(e.code) + ' - ' + body)
    except Exception as e:
        print(desc + ': ' + str(e))

# If OpenAPI fails, infer types from data
print('\nOpenAPI spec not available. Inferring types from data...')
with open('/tmp/discovered_tables.json', 'r') as f:
    tables = json.load(f)

def infer_type(value):
    if value is None:
        return 'text'
    if isinstance(value, bool):
        return 'boolean'
    if isinstance(value, int):
        return 'integer'
    if isinstance(value, float):
        return 'numeric'
    if isinstance(value, str):
        if value.startswith('{') and value.endswith('}'):
            return 'jsonb'
        if len(value) == 36 and value.count('-') == 4:
            return 'uuid'
        if 'T' in value and (value.endswith('Z') or '+' in value[-6:]):
            return 'timestamptz'
        if value.startswith('[') and value.endswith(']'):
            return 'jsonb'
    return 'text'

for tname, info in sorted(tables.items()):
    cols = info.get('columns', [])
    if not cols:
        print('  ' + tname + ': (empty table, no data to infer types)')
        continue
    # Query a few rows to get sample values
    url = BASE + '/' + tname + '?select=*&limit=5'
    req = urllib.request.Request(url, headers={'apikey': KEY, 'Authorization': 'Bearer ' + KEY})
    try:
        resp = urllib.request.urlopen(req, timeout=15)
        rows = json.loads(resp.read())
        col_types = {}
        for col in cols:
            samples = [r.get(col) for r in rows if r.get(col) is not None]
            if samples:
                col_types[col] = infer_type(samples[0])
            else:
                col_types[col] = 'text'
        print('  ' + tname + ' (' + str(info.get('count', '?')) + ' rows): ' + ', '.join(c + ':' + t for c, t in col_types.items()))
    except Exception as e:
        print('  ' + tname + ': Error - ' + str(e))