# InfraScan: how the system works

InfraScan finds road damage (potholes and cracks) in photos and dashcam video,
places each detection on a map, merges repeated sightings of the same damage
into one **issue**, and lets city staff review those issues.

This document describes the system as it runs today. For step-by-step server
setup and day-to-day commands, see [DEPLOYMENT.md](DEPLOYMENT.md). The README
has the detailed API and data contracts.

## At a glance

| | |
| --- | --- |
| Website | https://infrascan-web.vercel.app (React, hosted on Vercel) |
| API | https://155-138-236-67.sslip.io (FastAPI on a Vultr server; docs at `/docs`) |
| Server | Vultr `vc2-2c-4gb` (2 vCPU, 4 GB RAM, 80 GB SSD, $20/month), Atlanta, Ubuntu 24.04 |
| Media storage | Cloudflare R2 bucket (uploads, annotated evidence, database backups) |
| Sign-in | InfraScan's own accounts in PostgreSQL (no third-party auth) |
| Model | v1 "e7": YOLO26s trained on RDD2022 India + US and CMIRD, run with ONNX Runtime on CPU |
| Code | `deploy/vercel` branch, merged into `main` through pull requests |

## Architecture

```
                 ┌───────────────────────────────┐
 Browser ───────►│ infrascan-web.vercel.app      │  Vercel: static React app only
   │             └───────────────────────────────┘
   │ 1. sign in, ask for an upload URL, start a job, read results (HTTPS + bearer token)
   │ 2. PUT the photo/video straight to R2 with a signed URL
   ▼
 ┌──────────────────────────── Vultr server (Docker Compose) ─────────────────────────────┐
 │ caddy     HTTPS for 155-138-236-67.sslip.io (Let's Encrypt); only ports 80/443 open     │
 │   │                                                                                     │
 │   ▼                                                                                     │
 │ api       FastAPI: accounts, upload URLs, validation, jobs, issues, review, evidence   │
 │   │  publishes job IDs                                                                  │
 │   ▼                                                                                     │
 │ rabbitmq  job queue (internal)                                                          │
 │   │                                                                                     │
 │   ▼                                                                                     │
 │ worker    Celery: downloads media from R2, runs the ONNX model (ffmpeg for video),     │
 │           geolocates detections, links them to issues, saves annotated evidence to R2  │
 │                                                                                         │
 │ db        PostgreSQL 16 (internal): users, sessions, jobs, detections, issues          │
 └─────────────────────────────────────────────────────────────────────────────────────────┘
                                   │ nightly pg_dump
                                   ▼
                     Cloudflare R2: input/, evidence/, backups/
```

All services are defined in [`compose.prod.yaml`](compose.prod.yaml). Postgres
and RabbitMQ are reachable only on Docker's internal network.

## What happens when someone uploads a photo

1. **Sign-in.** The browser has a 15-minute access token (see Accounts below).
2. **Upload URL.** `POST /api/v1/inference/uploads` with the file type and size.
   The API returns a short-lived signed R2 URL for the key
   `input/<user-id>/<upload-id>.jpg|mp4`. Putting the user's ID in the key means
   nobody can start a job from someone else's upload.
3. **Upload.** The browser PUTs the file directly to R2, so large videos never
   pass through the server. This needs the bucket's CORS policy (DEPLOYMENT.md).
4. **Start the job.** `POST /api/v1/inference/jobs` with the upload ID and
   metadata. A photo needs its capture time and GPS position; the page fills
   them from the photo's EXIF data when present. A VIOFO A119 Mini 2 video
   needs only the camera's time zone, because its GPS track is embedded in the
   file. The API downloads the object and runs the same checks as a direct
   upload: real JPEG/MP4 bytes, size and dimensions, and the video codec, frame
   rate, length and GPS track. Rejected uploads are deleted from R2. A valid
   upload becomes an `inference_jobs` row (`pending`), and its ID goes on the
   queue. The API answers `202` with the job ID.
5. **Inference (worker).**
   - **Photo:** the model runs once.
   - **Video:** up to 60 frames are sampled with ffmpeg, and each frame gets the
     time and GPS position of that moment from the dashcam's track.
   - For each detection the worker estimates its ground position from the camera
     position and the box location in the image (prototype geometry: flat road,
     assumed camera height and pitch).
   - The worker draws the boxes, stores the annotated image in R2 under
     `evidence/<job-id>/`, and records `detection_records`.
6. **Issues.** Each located detection is matched to an existing issue of the
   same type within 8 m (`INFRASCAN_ISSUE_MATCH_RADIUS_M`); if none, a new issue
   is created as `pending_review`. Detections under 0.5 confidence, or without a
   location, are flagged for review.
7. **Results.** The page polls `GET /api/v1/jobs/<id>` until the job is
   `completed`, then shows the annotated images, the detections and the linked
   issues, with links to the map.

A photo takes a few seconds end to end. Jobs run one at a time
(`CELERY_WORKER_CONCURRENCY=1`), and extra jobs wait in the queue.

## Accounts and roles

The API has its own accounts (`backend/app/services/accounts.py`). Supabase was
used earlier and has been removed.

- **Sign-up:** `POST /api/v1/auth/register` creates a **citizen** account.
  Set `AUTH_ALLOW_SIGNUP=0` to allow only admin-created accounts.
- **Passwords:** stored only as argon2id hashes.
- **Sessions:** a sign-in returns a 15-minute access token (HS256 JWT signed
  with `AUTH_JWT_SECRET`) and a 30-day refresh token. Only a hash of the
  refresh token is stored. The website refreshes before expiry. Each refresh
  replaces the refresh token, and reusing an old one ends all of that user's
  sessions (protection against stolen tokens).
- **Rate limits:** sign-in and sign-up are limited per client address.
- **Roles:**

| Role | Can upload | Sees jobs, detections, evidence | Detections register and review decisions |
| --- | --- | --- | --- |
| `citizen` | yes | own only | no |
| `maintenance_crew`, `city_engineer` | yes | own only | no |
| `municipal_administrator`, `developer` | yes | everyone's | yes |

Issues (the map and the review queue) are visible to every signed-in user.
Roles are changed on the server with `scripts/manage_users.py` (DEPLOYMENT.md);
a change applies within 15 minutes.

A shared developer account, `developers@infrascan.test`, exists for the team.
Its password is not in the repository; ask the project lead.

## Website pages

| Page | Route | Who |
| --- | --- | --- |
| Sign in / Create an account | shown when signed out | everyone |
| Overview | `#/overview` | signed in |
| Upload and job results | `#/`, `#/jobs/<id>` | signed in |
| Issue map | `#/map` | signed in |
| Issue detail | `#/issues/<id>` | signed in |
| Review queue | `#/review` | signed in |
| Detections register | `#/detections` | administrators, developers |
| Detection review (validate or reject, with a note) | `#/detections/<id>` | administrators, developers |
| Analytics dashboard (issues, hotspots, telemetry, CSV) | `#/analytics` | administrators, developers |

Every page shares the left sidebar (navigation plus the signed-in account).

The look follows apple.com (pure white, neutral grays, one blue accent, pill buttons). Colors,
radii and spacing are design tokens in `src/index.css`, and shared layout and components are
in `src/theme.css`; see "Frontend design" in the README. On phones the sidebar becomes a
translucent top bar, and the map's selected-issue card moves below the map.

## Data

PostgreSQL tables (migrations in `backend/alembic/versions`, newest
`a7c9e1f3b485`):

| Table | Holds |
| --- | --- |
| `users`, `auth_sessions` | Accounts and refresh-token sessions |
| `inference_jobs` | One per upload: owner, status, capture time and GPS, model version |
| `input_media` | Each upload's type, file name and R2 key (not the file itself) |
| `detection_records` | Each detection: class, confidence, severity, box, location, capture time, issue |
| `evidence_media` | R2 keys of annotated images |
| `issues` | Merged road issues: type, severity, status, location, review decision and note |
| `issue_types` | Fixed list: longitudinal crack, transverse crack, alligator crack, pothole |

R2 holds `input/` (uploads), `evidence/` (annotated images) and `backups/`
(nightly database dumps).

## The model

- Weights: `backend/inference/weights/best.onnx`, exported from `best.pt`
  (kept for re-export). Classes: longitudinal crack, transverse crack,
  alligator crack, pothole.
- `backend/inference/service.py` reproduces Ultralytics' preprocessing and
  NMS with NumPy, so neither PyTorch nor Ultralytics is needed on the server.
  `scripts/check_onnx_parity.py` confirms the ONNX model matches Ultralytics.
- Quality (test split, confidence 0.25): pothole precision 0.56, recall 0.46.
  This is below the PRD target, and severity is a heuristic based on box size.
  Details: `ml/MODEL_CARD.md`. The v2 candidate (`ml/MODEL_CARD_V2.md`) is
  not deployed.
- Licence: trained partly on CMIRD (CC BY-NC-SA 4.0), so not for commercial use.

## Repository layout

| Path | Contents |
| --- | --- |
| `backend/main.py` | FastAPI app: startup, CORS, routes |
| `backend/app/api/` | Routes (`v1/routes/*`), token checks (`auth.py`), rate limits |
| `backend/app/services/` | Accounts, job submission, job processing, issue linking, issue queries |
| `backend/app/models/`, `backend/alembic/` | Database models and migrations |
| `backend/app/adapters/` | R2 storage, Celery queue, and the in-process queue used on Vercel (legacy) |
| `backend/inference/` | Model (`service.py`), video (`video.py`), geolocation, GPS telemetry, Celery tasks |
| `backend/scripts/` | `manage_users.py`, `upload_backup.py`, `check_onnx_parity.py`, `configure_r2_cors.py` |
| `backend/tests/` | Backend tests (pytest; database tests start a throwaway PostgreSQL) |
| `frontend/InfraScan frontend/` | React + Vite app (`src/auth`, `src/issues`, `src/detections`, `src/pages`, `src/components`) |
| `compose.yaml` | Local development stack |
| `compose.prod.yaml`, `deploy/` | Production stack, Caddy config, server setup, update and backup scripts |
| `ml/` | Training, evaluation, model cards and experiment logs |

## Development

- **Backend:** `cp .env.example .env`, fill it in, then `docker compose up --build`.
  Tests: `cd backend && python -m pytest` (needs PostgreSQL binaries and ffmpeg).
- **Frontend:** `cd "frontend/InfraScan frontend" && npm ci && npm run dev`, with
  `VITE_API_BASE_URL` pointing at the API. Tests: `npm test`; also `npx tsc -b`
  and `npx eslint .`.
- **Shipping a change:** merge to `main` (or the deployed branch), then on the
  server run `bash deploy/update.sh`. For the frontend, run
  `vercel deploy --prod` in the frontend folder.

## Decisions and history

- **Supabase was dropped.** It was used only for sign-in. Once the team had a
  server, keeping accounts in our own PostgreSQL removed a service and its
  settings, and kept user IDs, roles and job ownership in one place.
- **The backend moved off Vercel.** Vercel worked for the frontend, but the
  model, ffmpeg and background jobs hit its limits: 225 MB of project files,
  5-minute functions, no worker process, and Celery-on-Queues failing at build
  time. With the Vultr credit, one $20/month server runs the original Docker
  Compose design unchanged, and Vercel hosts only the static frontend. The
  Vercel-specific code (`app/adapters/background_queue.py`, `VERCEL=1`
  switches) is harmless on the server and is kept in case it is needed again.
- **ONNX instead of PyTorch:** about 60 MB instead of about 1 GB, faster start,
  and the same detections.
- **Direct-to-R2 uploads:** keep large dashcam videos off the API server.

## Known limits

- Geolocation is a prototype: it assumes a flat road and a camera height and
  pitch, with no lens calibration for the A119 Mini 2.
- Model quality is below the PRD target (see The model).
- One server: if it goes down the site is down. Data is backed up nightly to R2,
  and the server can be rebuilt with DEPLOYMENT.md.
- No password-reset email. Admins reset passwords with `manage_users.py`.
- Roads, analytics and issue creation API routes return 501 (not built yet).
