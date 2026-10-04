// Read Supabase access token from Windows Credential Manager using keytar
const path = require('path');

// Find keytar in supabase's node_modules
const keytarPaths = [
  path.join(process.env.APPDATA, 'npm', 'node_modules', 'supabase', 'node_modules', 'keytar'),
  path.join(process.env.APPDATA, 'npm', 'node_modules', 'keytar'),
];

let keytar = null;
for (const p of keytarPaths) {
  try {
    keytar = require(p);
    break;
  } catch (e) {
    // try next
  }
}

if (!keytar) {
  // Try to find it recursively
  const fs = require('fs');
  const supabasePath = path.join(process.env.APPDATA, 'npm', 'node_modules', 'supabase');
  function findKeytar(dir, depth) {
    if (depth > 5) return null;
    try {
      const items = fs.readdirSync(dir, { withFileTypes: true });
      for (const item of items) {
        const fullPath = path.join(dir, item.name);
        if (item.isDirectory()) {
          if (item.name === 'keytar') {
            try {
              return require(fullPath);
            } catch (e) {
              return findKeytar(fullPath, depth + 1);
            }
          }
          const found = findKeytar(fullPath, depth + 1);
          if (found) return found;
        }
      }
    } catch (e) {}
    return null;
  }
  keytar = findKeytar(supabasePath, 0);
}

if (!keytar) {
  console.error('keytar not found');
  process.exit(1);
}

// Try to get the credential
// The service is "Supabase CLI" and the account is "supabase"
keytar.getPassword('Supabase CLI', 'supabase').then(token => {
  if (token) {
    process.stdout.write(token);
  } else {
    console.error('Token not found');
    process.exit(1);
  }
}).catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});