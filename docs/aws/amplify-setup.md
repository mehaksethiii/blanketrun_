# Amplify Frontend Deployment

## Status: Configuration ready — not deployed (requires approval)

## What's ready
- `amplify.yml` at repo root — Amplify build spec
- `client/public/_redirects` — SPA client-side routing fix
- `client/src/api/client.js` already reads `VITE_API_URL` env var

## Blockers before deployment

### 1. Backend must be hosted first
The React app calls `/api/*`. In production `VITE_API_URL` must point to
a live Express server. Options (cheapest first):

| Option | Cost | Notes |
|--------|------|-------|
| AWS App Runner | ~$5/mo | Best fit — auto-scales, no VPC config needed |
| EC2 t3.micro | Free Tier 750h/mo | Needs manual setup + Elastic IP |
| ECS Fargate | ~$10/mo | Good for containers |

### 2. MongoDB must be accessible from the backend host
Current: local Docker. For production use MongoDB Atlas M0 (free) or
DocumentDB. Update `MONGO_URI` in the backend environment.

### 3. Environment variables to set in Amplify Console
```
VITE_API_URL = https://<your-backend-url>
```

### 4. Backend CORS update
Set `CLIENT_URL` on the Express server to the Amplify app URL
(e.g. `https://main.d1234abc.amplifyapp.com`).

### 5. SSE (live tracking) compatibility
Amplify serves static files only — SSE `/api/tracking/stream` goes
directly to the backend. No change needed as long as VITE_API_URL is set.

## Steps to deploy (after approval)
1. Push `feature/aws-integration` to GitHub (or connect via Amplify Console manual upload).
2. In Amplify Console → New app → Host web app → Connect branch.
3. Set `VITE_API_URL` in environment variables.
4. Deploy.
