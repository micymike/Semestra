# Production Deployment Guide

## Docker Deployment

### Local Development with Docker
```bash
# Build and run with Docker
npm run docker:build
npm run docker:run

# Or use Docker Compose
npm run docker:compose
```

### Production Deployment on Render

1. **Create Render Account**
   - Sign up at [render.com](https://render.com)
   - Connect your GitHub repository

2. **Configure Environment Variables**
   - Go to your service settings on Render
   - Add these environment variables:
     ```
     NODE_ENV=production
     PORT=3001
     HF_TOKEN=your_huggingface_token
     SUPABASE_URL=your_supabase_url
     SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_key
     DATABASE_URL=your_database_url
     ```

3. **Deploy**
   ```bash
   # Push to GitHub (auto-deploy)
   git push origin main
   
   # Or use Render CLI
   npm run deploy:render
   ```

4. **Update Mobile App**
   Update your frontend `.env.production`:
   ```
   EXPO_PUBLIC_BACKEND_URL=https://your-app-name.onrender.com
   EXPO_PUBLIC_FILE_EXTRACTION_URL=https://your-app-name.onrender.com
   ```

## Mobile App Configuration

### React Native (Expo)
```typescript
// lib/embedding-client.ts
const BASE_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'https://your-app-name.onrender.com';
```

### Build Commands
```bash
# Production build
expo build:android --release-channel production
expo build:ios --release-channel production
```

## Scaling Considerations

### 1. Horizontal Scaling
- Use Render's "Starter" to "Standard" tier upgrade
- Add multiple instances behind a load balancer

### 2. Caching
- Redis is included in docker-compose.yml
- Configure Redis in your application for:
  - Embedding cache
  - Session storage
  - Rate limiting

### 3. File Storage
- Use Supabase storage for documents
- Consider CDN for static assets

### 4. Monitoring
- Render provides basic monitoring
- Add health checks: `/file-extraction/health`
- Monitor HuggingFace API usage

## Security

### 1. API Keys
- Store all API keys in Render environment variables
- Never commit secrets to Git

### 2. Rate Limiting
- Nginx configuration includes rate limiting
- Monitor API usage

### 3. HTTPS
- Render provides automatic SSL
- Mobile apps should use HTTPS endpoints

## Troubleshooting

### Common Issues
1. **CORS Issues**: Removed for mobile apps
2. **Timeout**: Increase `REQUEST_TIMEOUT_MS` for large files
3. **Memory**: Consider upgrading Render plan for large file processing
4. **HuggingFace Limits**: Monitor API usage and upgrade if needed

### Health Check
```bash
curl https://your-app-name.onrender.com/file-extraction/health
```

### Logs
```bash
# Docker logs
npm run docker:logs

# Render logs: Check Render dashboard
```

## Performance Optimization

### 1. Embeddings
- Batch processing (10 embeddings per request)
- Cache frequently used embeddings

### 2. File Processing
- Stream large files
- Use background workers for heavy processing

### 3. Database
- Use connection pooling
- Optimize Supabase queries

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NODE_ENV` | Yes | Set to `production` |
| `PORT` | Yes | Usually `3001` |
| `HF_TOKEN` | Yes | HuggingFace API token |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase service key |
| `DATABASE_URL` | Optional | Database connection |
| `REDIS_URL` | Optional | Redis connection |

## Support

- Render documentation: [docs.render.com](https://docs.render.com)
- HuggingFace API: [huggingface.co/docs/api-inference](https://huggingface.co/docs/api-inference)
- Supabase: [supabase.com/docs](https://supabase.com/docs)
