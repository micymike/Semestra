# Semestra Backend - Deployment Guide

## VPS Deployment (Recommended)

Domain: `api.semestra.co.ke`

### Quick Start (One-time setup)

```bash
# On the VPS as ubuntu user
git clone https://github.com/your-org/semestra.git /home/ubuntu/semestra-backend
cd /home/ubuntu/semestra-backend/backend
chmod +x deploy/*.sh
./deploy/setup-vps.sh
```

The script will:
1. Clone the repo (if needed)
2. Install Docker + Docker Compose
3. Install nginx + certbot
4. Configure nginx for `api.semestra.co.ke`
5. Prompt you to edit `.env` with production values
6. Build and start the backend containers
7. Request a TLS certificate via Let's Encrypt
8. Install the auto-deploy systemd timer

### Auto-Deploy

A systemd timer polls `git pull` every 3 minutes and rebuilds containers automatically.

```bash
# Check timer status
systemctl status deploy-pull.timer

# Check last deploy log
journalctl -u deploy-pull.service -n 50

# Trigger manual deploy
sudo systemctl start deploy-pull.service
```

### Manual Deployment

```bash
cd /home/ubuntu/semestra-backend/backend

# Pull latest code
git pull origin prod

# Rebuild and restart
docker compose build --no-cache
docker compose up -d

# Check logs
docker compose logs -f
```

### Service Management

```bash
# Start services
docker compose up -d

# Stop services
docker compose down

# Restart backend only
docker compose restart app

# View logs
docker compose logs -f app

# Health check
curl http://127.0.0.1:3001/file-extraction/health
```

### Architecture

| Service | Port | Description |
|---------|------|-------------|
| `app` | 3001 (host network) | NestJS backend |
| `redis` | 127.0.0.1:6379 | Cache layer |
| `nginx` | 80, 443 | Reverse proxy + TLS |

- `app` uses `network_mode: host` to access Redis on localhost
- Redis is bound to `127.0.0.1:6379` (not exposed externally)
- Nginx terminates TLS and proxies to `127.0.0.1:3001`

### Nginx Configuration

The nginx config is at `nginx/api.semestra.co.ke.conf`. After initial setup:

```bash
# Enable HTTPS (after certbot)
sudo certbot --nginx -d api.semestra.co.ke
```

### Environment Variables

Copy `deploy/.env.example` to `.env` and fill in:

```bash
cp deploy/.env.example .env
nano .env  # Edit with production values
```

Key variables:
- `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` - Database access
- `REDIS_HOST=127.0.0.1` / `REDIS_PORT=6379` - Cache
- `AZURE_OPENAI_*` / `AZURE_EMBEDDING_*` - AI services
- `AZURE_TUTOR_MODEL` - AI tutor deployment (runs first for the chat surface,
  falls back to Groq then `AZURE_DEPLOYMENT_NAME`; needs a pricing row in
  `src/ai/model-pricing.ts` or costs log at the fallback rate)
- `EXPO_PUBLIC_R2_*` - File storage
- `EXPO_PUBLIC_BACKEND_URL=https://api.semestra.co.ke` - Public URL

---

## Docker Deployment (Local)

```bash
# Build and run
docker compose build
docker compose up -d

# Or with custom .env
docker compose --env-file .env.production up -d
```

## Render Deployment (Legacy)

See `render.yaml` for Render.com configuration.

---

## Troubleshooting

### Backend won't start
```bash
docker compose logs app
# Check for missing env vars or build errors
```

### Health check fails
```bash
curl -v http://127.0.0.1:3001/file-extraction/health
docker compose exec app node dist/health-check.js
```

### Redis connection refused
```bash
docker compose ps redis
docker compose logs redis
# Redis should be on 127.0.0.1:6379
```

### Nginx 502 Bad Gateway
```bash
sudo nginx -t
sudo systemctl status nginx
# Backend must be listening on 127.0.0.1:3001
```

### Certificate issues
```bash
sudo certbot renew --dry-run
sudo systemctl reload nginx
```
