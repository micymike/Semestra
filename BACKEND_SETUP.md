# Semestra File Upload - Backend Architecture

## Problem Solved

The previous approach had issues:
- ❌ R2 presigned URLs don't support CORS from React Native
- ❌ Base64 encoding large files caused hangs
- ❌ Complex Edge Function logic with signature mismatches
- ❌ No server-side validation or security

## Solution: Node.js Backend

A simple Express backend handles all file operations securely:

```
React Native App
    ↓ (FormData + JWT)
Node.js Backend (localhost:3001)
    ↓ (Verified JWT + File)
Cloudflare R2
    ↓ (File stored)
Supabase Database
    ↓ (Metadata saved)
React Native App (File URL returned)
```

## Setup Instructions

### 1. Install Backend Dependencies

```bash
cd backend
npm install
```

### 2. Start Backend (Development)

```bash
npm run dev
```

Server runs on `http://localhost:3001`

### 3. Update App Configuration

The `app.json` already has R2 credentials in `extra` section. For the app to use the backend:

**Option A: Local Development**
- Backend URL defaults to `http://localhost:3001`
- Works on Android emulator/device on same network

**Option B: Production**
- Set `EXPO_PUBLIC_BACKEND_URL` environment variable
- Example: `EXPO_PUBLIC_BACKEND_URL=https://api.semestra.com`

### 4. Test Upload

The app will now:
1. Pick a file via DocumentPicker
2. Send to backend with JWT token
3. Backend verifies user is enrolled
4. Backend uploads to R2
5. Backend saves metadata to Supabase
6. Returns file URL to app

## File Structure

```
backend/
├── src/
│   └── index.ts          # Main Express server
├── .env                  # Credentials (already configured)
├── .env.example          # Template
├── package.json          # Dependencies
├── tsconfig.json         # TypeScript config
└── README.md             # API documentation
```

## Key Features

✅ **Secure**: JWT authentication on all endpoints
✅ **Fast**: Direct file streaming to R2 (no base64)
✅ **Reliable**: Server-side error handling
✅ **Scalable**: Can be deployed to production
✅ **Simple**: Minimal code, easy to maintain

## API Endpoints

### Upload File
```
POST /api/files/upload
Headers: Authorization: Bearer <jwt>
Body: FormData with file, unitId, category
```

### Get Unit Files
```
GET /api/files/unit/:unitId?page=1&pageSize=20
Headers: Authorization: Bearer <jwt>
```

### Delete File
```
DELETE /api/files/:fileId
Headers: Authorization: Bearer <jwt>
```

## Environment Variables

All configured in `backend/.env`:

- `SUPABASE_URL` - Supabase project
- `SUPABASE_SERVICE_ROLE_KEY` - Admin access
- `R2_ACCOUNT_ID` - Cloudflare account
- `R2_ACCESS_KEY_ID` - R2 credentials
- `R2_SECRET_ACCESS_KEY` - R2 credentials
- `R2_BUCKET_NAME` - Storage bucket
- `R2_PUBLIC_URL` - Public access URL

## Troubleshooting

### Backend not responding
```bash
curl http://localhost:3001/health
```

### File upload still hangs
1. Check backend is running
2. Verify JWT token is valid
3. Check network connectivity
4. Review backend logs

### R2 upload fails
- Verify credentials in `.env`
- Check bucket exists
- Ensure account ID is correct

## Next Steps

1. ✅ Backend created and configured
2. ✅ BaasService updated to use backend
3. ⏭️ Start backend: `npm run dev`
4. ⏭️ Test file upload in app
5. ⏭️ Deploy backend to production (Heroku, Railway, etc.)

## Production Deployment

### Option 1: Heroku
```bash
cd backend
heroku create semestra-backend
git push heroku main
```

### Option 2: Railway
```bash
railway link
railway up
```

### Option 3: Docker
```bash
docker build -t semestra-backend .
docker run -p 3001:3001 --env-file .env semestra-backend
```

Update `EXPO_PUBLIC_BACKEND_URL` in app to production URL.
