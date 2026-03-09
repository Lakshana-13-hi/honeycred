# 🍯 HoneyCred — Deploy Fake Credentials That Alert You When Stolen

> **Deception security in hours.** Plant fake API keys, DB passwords, and cloud credentials throughout your infrastructure. The moment an attacker tests them — you know exactly who, where, and when.

---

## How It Works

```
┌──────────────────────────────────────────────────────┐
│                                                      │
│  1. You generate a fake credential via dashboard/CLI │
│  2. Plant it in a .env file, config, or leak it      │
│  3. Attacker finds it, tries to use it               │
│  4. HoneyCred logs IP, user-agent, geo, headers      │
│  5. Fires your webhook (Slack, Discord, etc.)        │
│  6. Dashboard shows real-time alert                  │
│                                                      │
└──────────────────────────────────────────────────────┘
```

Each fake credential embeds a **unique tracking token** that ties back to a specific trap. When an attacker hits the `/trap/{token}` endpoint (embedded in the credential's flow), you get a full forensic snapshot.

---

## Quick Start

### Option 1: Docker Compose (recommended)

```bash
git clone https://github.com/YOUR_USERNAME/honeycred.git
cd honeycred
docker compose up -d
```

- Dashboard: http://localhost:3000
- API: http://localhost:8000/docs

### Option 2: Manual

**Backend:**
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

---

## Credential Types

| Type | Example |
|------|---------|
| `api_key` | `sk-aBcDeFgH...abc123` |
| `aws_access_key` | `AKIAabc123XYZ...` |
| `aws_secret` | `randomstring...abc123` |
| `db_password` | `honey_abc123_fa3b!` |
| `github_token` | `ghp_random...abc123` |
| `stripe_key` | `sk_live_abc123...` |

Each value has a **6-byte tracking token** embedded invisibly in the key material.

---

## CLI Usage

```bash
# Generate a standalone fake credential
python backend/plant.py generate --label "prod-stripe-key" --type stripe_key

# Plant directly into a config file
python backend/plant.py plant --file .env --label "db-backup" --type db_password

# Plant with webhook notification
python backend/plant.py plant \
  --file config/settings.yaml \
  --label "aws-prod" \
  --type aws_access_key \
  --webhook https://hooks.slack.com/services/YOUR/WEBHOOK

# List all active traps
python backend/plant.py list

# View recent attacker alerts
python backend/plant.py alerts
```

---

## Webhook Payload

When a trap fires, this JSON hits your webhook URL:

```json
{
  "event": "honeycred_triggered",
  "label": "prod-stripe-key",
  "cred_type": "stripe_key",
  "tracking_token": "a1b2c3d4e5f6",
  "triggered_at": "2025-01-15T14:32:01.123456",
  "attacker_ip": "1.2.3.4",
  "attacker_ua": "curl/7.88.1",
  "geo": "Moscow, Russia"
}
```

Works with **Slack**, **Discord**, **PagerDuty**, **n8n**, **Zapier** — anything that accepts POST JSON.

---

## Deployment to Production

### Railway / Render (backend)

```bash
# Set environment variable
DB_PATH=/data/honeycred.db

# Start command
uvicorn main:app --host 0.0.0.0 --port $PORT
```

### Vercel / Netlify (frontend)

```bash
cd frontend
# Set VITE_API_URL to your backend URL
VITE_API_URL=https://your-backend.railway.app npm run build
```

### AWS Lambda (serverless backend)

Use **Mangum** to wrap the FastAPI app:
```bash
pip install mangum
```

```python
# Add to main.py
from mangum import Mangum
handler = Mangum(app)
```

---

## API Reference

```
POST /api/credentials          Create a new honeycred
GET  /api/credentials          List all credentials
DELETE /api/credentials/{id}   Revoke a credential

GET  /api/alerts               Recent trigger alerts
GET  /api/stats                Dashboard stats

GET|POST /trap/{token}         The honeypot endpoint (embed this in your creds)
```

Full interactive docs: http://localhost:8000/docs

---

## Use Cases

- **Git repo leaks** — Plant tokens in git history; get alerted when someone scrapes and tests them
- **Insider threat detection** — Fake DB creds in config files; fires if someone goes poking
- **Phishing canaries** — Drop fake API keys in shared docs
- **Breach detection** — Know the moment stolen creds hit the wild
- **Pen test awareness** — Demonstrate deception tech to clients

---

## Architecture

```
honeycred/
├── backend/
│   ├── main.py          # FastAPI app — credential gen, trap handler, alerts
│   ├── plant.py         # CLI tool — generate & plant credentials
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── main.jsx     # React entry
│   │   └── App.jsx      # Full dashboard UI
│   ├── index.html
│   ├── vite.config.js
│   ├── nginx.conf
│   └── Dockerfile
└── docker-compose.yml
```

**Stack:** FastAPI · SQLite · React · Vite · Docker · nginx

---

## Security Notes

- This is a **defensive security tool** for use on your own infrastructure
- Trap endpoints return HTTP 401/403 to avoid tipping off attackers
- Geo lookup uses ip-api.com (free, no key required; rate limited)
- For production, consider replacing SQLite with PostgreSQL
- Add auth (API key or OAuth) to protect the dashboard in production

---

## License

MIT — use freely, deploy boldly.

---

*Built with 🍯 deception tech. Attackers walk into your trap. You get the alert.*
