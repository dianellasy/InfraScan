# Deploying InfraScan

The backend runs on **one Vultr server** with Docker Compose: the FastAPI API
(with InfraScan's own sign-in), the Celery worker with the ONNX model,
PostgreSQL, RabbitMQ and Caddy for HTTPS. **Vercel hosts only the frontend.**
Media stays in Cloudflare R2.

Live:
- Web: https://infrascan-web.vercel.app (Vercel project `infrascan-web`)
- API: https://155-138-236-67.sslip.io (`/docs` for the API), Vultr `vc2-2c-4gb`
  in Atlanta, app in `/opt/infrascan`, SSH with keys only (`ssh root@155.138.236.67`)

```
Browser ──► https://infrascan-web.vercel.app            Vercel (static React app)
   │  └──── signed PUT URL ──► Cloudflare R2              photos, videos, evidence, DB backups
   ▼
https://<API_DOMAIN> ──► Vultr server (Ubuntu 24.04, Docker Compose)
                         ├─ caddy     HTTPS (Let's Encrypt), the only open ports
                         ├─ api       FastAPI + accounts (users, sessions)
                         ├─ worker    Celery: ONNX model, ffmpeg, geolocation, issues
                         ├─ rabbitmq  job queue          (internal only)
                         └─ db        PostgreSQL 16      (internal only, nightly backup to R2)
```

## 1. Create the server on Vultr

**Plan: Shared CPU → Regular Performance → `vc2-2c-4gb`** (2 vCPU, 4 GB RAM,
80 GB SSD, 3 TB transfer, **$20/month**). The 2 GB plans are too small for the
database, queue, API, model and image builds together. Dedicated CPU (`vx1`) is
not needed.

In the Vultr console, **Deploy → Deploy New Server**:

1. **Type:** Shared CPU. **Plan:** Regular Performance, 2 vCPU / 4 GB ($20/mo).
2. **Location:** near your users: Bangalore, Mumbai or Delhi for India;
   Los Angeles or Silicon Valley for California.
3. **Image:** Ubuntu 24.04 LTS x64.
4. **SSH key:** add your public key. On Windows, create one with
   `ssh-keygen -t ed25519` (press Enter at each prompt), then paste the
   contents of `C:\Users\<you>\.ssh\id_ed25519.pub`.
5. **Additional features:** IPv6 optional. Automatic backups ($4/mo) are
   optional; the nightly database dump to R2 already covers the data.
6. **Firewall group:** create one with inbound TCP 22 (SSH), TCP 80, TCP 443
   and UDP 443. Restricting 22 to your own IP is safer.
7. **Hostname:** `infrascan-api`. Deploy, then copy the server's **IPv4 address**.

## 2. Pick the API address

The API needs a hostname so Caddy can get an HTTPS certificate (the Vercel
site is HTTPS, and browsers block calls from it to plain HTTP).

- **Your own domain:** add a DNS `A` record, for example `api.yourdomain.dev`
  pointing to the server IP.
- **No domain:** use `<ip-with-dashes>.sslip.io`, for example
  `203-0-113-7.sslip.io` for `203.0.113.7`. It resolves to the IP with no
  setup and works with Let's Encrypt.

## 3. Set up the server

```bash
ssh root@<server-ip>
curl -fsSL https://raw.githubusercontent.com/dianellasy/InfraScan/deploy/vercel/deploy/setup-server.sh -o setup-server.sh
less setup-server.sh          # read it before running it
bash setup-server.sh
```

It installs Docker, enables the firewall (SSH, HTTP, HTTPS), adds 2 GB of
swap, turns on automatic security updates and fail2ban, clones the repository
to `/opt/infrascan`, and schedules the nightly backup.

## 4. Configure and start

```bash
cd /opt/infrascan
cp deploy/env.production.example .env
chmod 600 .env
openssl rand -hex 32      # run three times: AUTH_JWT_SECRET, POSTGRES_PASSWORD, RABBITMQ_PASSWORD
nano .env                 # API_DOMAIN, the three secrets, and the R2 values
docker compose -f compose.prod.yaml up -d --build
```

The first build takes a few minutes. Migrations run automatically before the
API starts. Check it:

```bash
docker compose -f compose.prod.yaml ps
curl https://<API_DOMAIN>/test          # "Hello InfraScan"
```

Create the first admin account (the password is asked for and not echoed):

```bash
docker compose -f compose.prod.yaml exec api python scripts/manage_users.py create you@example.com --role developer
```

## 5. Point the frontend at the server (Vercel)

In the `infrascan-web` Vercel project, set **Production** environment variable
`VITE_API_BASE_URL=https://<API_DOMAIN>`, then redeploy. From the repository:

```bash
cd "frontend/InfraScan frontend"
vercel env add VITE_API_BASE_URL production      # type the value at the prompt
vercel deploy --prod
```

On Windows, do not pipe the value from Windows PowerShell 5.1: it adds an
invisible byte-order mark. Type it at the prompt or use the dashboard.

## 6. Allow browser uploads to R2

In Cloudflare: **R2 → the bucket → Settings → CORS policy**:

```json
[
  {
    "AllowedOrigins": ["https://infrascan-web.vercel.app", "http://localhost:5173"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

## 7. Check the whole flow

1. Open https://infrascan-web.vercel.app, sign in (or create an account).
2. Upload a demo photo with a location. The job goes `pending → processing →
   completed` in a few seconds and shows the annotated image.
3. As the developer account, open **Detections** and review one.

Logs: `docker compose -f compose.prod.yaml logs -f api worker`.

## Day-to-day operations

| Task | Command (in `/opt/infrascan`) |
| --- | --- |
| Deploy the latest commit | `bash deploy/update.sh` |
| Service status | `docker compose -f compose.prod.yaml ps` |
| Logs | `docker compose -f compose.prod.yaml logs -f --tail=200 api worker` |
| Make someone an admin | `docker compose -f compose.prod.yaml exec api python scripts/manage_users.py set-role someone@example.com municipal_administrator` |
| Reset a password | `... manage_users.py set-password someone@example.com` |
| Block / unblock an account | `... manage_users.py disable someone@example.com` / `enable` |
| List accounts | `... manage_users.py list` |
| Back up now | `bash deploy/backup.sh` (also nightly at 03:30; copies go to R2 `backups/`) |
| Restore a backup | `docker compose -f compose.prod.yaml exec -T db pg_restore -U infrascan -d infrascan --clean --if-exists < backups/<file>.dump` |
| Close public sign-up | set `AUTH_ALLOW_SIGNUP=0` in `.env`, then `docker compose -f compose.prod.yaml up -d` |

## Settings (`/opt/infrascan/.env`)

| Name | Meaning |
| --- | --- |
| `API_DOMAIN` | Hostname of the API (Caddy gets its certificate) |
| `CORS_ALLOWED_ORIGINS` | Browser origins allowed to call the API, comma-separated |
| `AUTH_JWT_SECRET` | Signs access tokens (32+ bytes). Changing it signs everyone out |
| `AUTH_ALLOW_SIGNUP` | `1`: anyone can create a citizen account. `0`: admins only |
| `POSTGRES_PASSWORD`, `RABBITMQ_PASSWORD` | Internal passwords (never exposed) |
| `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Cloudflare R2 |
| `CELERY_WORKER_CONCURRENCY` | Jobs at once (default 1; 2 needs about 1 GB more memory) |

## Limits and costs

- $20/month server: the $350 credit lasts about 17 months.
- One inference job at a time. A photo takes under a second of model time; a
  10-minute dashcam video (60 sampled frames) takes about a minute. Jobs queue
  in RabbitMQ, so bursts wait rather than fail.
- One server is a single point of failure. Data is protected by the nightly
  backup to R2; the server itself can be rebuilt with this guide in 20 minutes.

## Updating the model

1. Put the new `best.pt` in `backend/inference/weights/`.
2. Export it with Ultralytics:
   `YOLO("best.pt").export(format="onnx", imgsz=640, dynamic=True, simplify=True, opset=17)`
3. Check it against Ultralytics on real photos:
   `python scripts/check_onnx_parity.py inference/weights/best.pt <photos...>`
4. Update `MODEL_NAME` and `MODEL_VERSION` in `inference/service.py`, commit,
   and run `bash deploy/update.sh` on the server.
