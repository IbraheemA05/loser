# Microservice Vulnerable Application

A deliberately vulnerable microservices lab for learning application security. The examples are intentionally unsafe; run this project only in an isolated environment with synthetic data. Do not use it to host real accounts, credentials, or files.

## Why these five controls matter

1. **Credential hygiene:** a secret committed once can remain in Git history, clones, logs, and build artifacts after the visible file is removed. Keep local credentials untracked, use dummy examples, rotate anything that may have been committed, and inject deployment credentials through secret stores.
2. **Reproducible containers and database setup:** service code, routes, ports, and database expectations must agree. A health check that only proves a process is listening can hide a disconnected database; Compose now waits for MongoDB and each service's database-aware health check.
3. **Repeatable migrations and tests:** a successful image build does not prove that login, signup, settings, or database changes work. Migrations are tracked and rerunnable, and the smoke suite exercises the real proxied endpoints plus malformed JSON handling.
4. **Deployment verification:** the Vercel Git integration builds the source on repository updates. CI separately exercises the application, builds the Vercel container entrypoints, and publishes CycloneDX SBOM artifacts so deployment configuration is validated before merge.
5. **Accurate documentation:** lab instructions are part of the teaching material. Setup, API routing, vulnerabilities, CI, deployment, and secret requirements should describe behavior that the code actually implements.

## Services and local URLs

| Component | Local URL / port | Purpose |
| --- | --- | --- |
| Frontend | `http://localhost:8080` | Nginx serves the UI and proxies same-origin API requests |
| Authentication | `http://localhost:3001` | Signup, login, password reset |
| Settings | `http://localhost:4000` | Profile and user settings |
| Notifications | `http://localhost:5000` | Email, SMS, templates, and webhooks |
| Uploads | `http://localhost:6000` | File upload and processing |
| MongoDB | `mongodb://localhost:27017/microservices` | Local development database |

Use the frontend URL for normal browser work. Backend ports are bound to loopback for local debugging; they are not exposed on the public network by Compose.

## Local setup

Requirements: Node.js 22+, npm, and Docker Compose v2.

```sh
npm ci
npm ci --omit=dev --prefix frontend
npm ci --prefix upload
docker compose up --build --detach --wait
MONGO_URI=mongodb://127.0.0.1:27017/microservices MONGO_DB_NAME=microservices npm run migrate
npm test
```

Compose starts MongoDB and all five services, and waits for their health checks. `npm run migrate` explicitly targets the local database; the migration command intentionally does not load an implicit root `.env` file. `npm test` requires the services to be running and uses a temporary test account that it removes afterward.

To stop the services while retaining local database and upload data:

```sh
docker compose down
```

To remove the local Compose volumes as well (this deletes local database and upload data):

```sh
docker compose down --volumes
```

Compose uses the checked-in `.env.example` files and local-only defaults. It does not overlay ignored service `.env` files, preventing a forgotten local credential from being passed to containers by accident. If a custom **test-only** MongoDB or JWT secret is needed, set `COMPOSE_MONGO_URI`, `COMPOSE_MONGO_DB_NAME`, or `COMPOSE_JWT_SECRET` in the shell or an ignored root `.env` file. Never point the lab or smoke tests at production data.

For direct, non-Compose service development, install each service's dependencies and provide its own local `.env`. The examples are placeholders only:

```sh
npm ci --prefix auth
npm ci --prefix setting
npm ci --prefix notification
npm ci --prefix upload
npm ci --prefix frontend
```

The root `npm run dev` command starts the local services, but direct service runs need a MongoDB URI reachable from the host (usually `mongodb://127.0.0.1:27017/microservices`), not the Compose-only hostname `mongo`.

## Database migrations and tests

Run migrations with explicit connection settings:

```sh
MONGO_URI=mongodb://127.0.0.1:27017/microservices \
MONGO_DB_NAME=microservices \
npm run migrate
```

Migrations in `db/migrations/` execute in sorted order and are recorded in the `_migrations` collection. Running the command again skips already-applied migrations. The CI pipeline runs migrations twice against a fresh MongoDB instance, then runs the smoke suite. The suite checks health and database readiness, malformed JSON responses, signup/login cookies, profile retrieval/name changes, and authenticated notification/upload routes.

## Credentials and secret rotation

- Never commit `.env` files, tokens, database URLs, or private keys. `.env.example` files contain non-production placeholders and are intentionally trackable.
- Use GitHub Actions secrets for CI credentials and Vercel environment variables for deployed service credentials.
- This repository previously tracked service `.env` files. Their removal from the current tree does **not** erase old Git history or existing clones. Rotate any real credentials that may have been present; review repository history and coordinate any history cleanup with collaborators.
- Do not print connection strings in logs. Service connection logs report status without echoing the configured URI.

## Vercel multi-service deployment

The root `vercel.json` configures five container services: `auth`, `frontend`, `notification`, `setting`, and `upload`. The catch-all public rewrite routes requests to the frontend. The backend services remain internal, and the frontend proxies the existing browser API paths (`/auth/*`, `/api/settings/*`, `/api/notifications/*`, and `/api/uploads/*`) to them after stripping each prefix.

The frontend declares runtime bindings to all four backend services. Vercel injects `AUTH_SERVICE_URL`, `SETTINGS_SERVICE_URL`, `NOTIFICATION_SERVICE_URL`, and `UPLOAD_SERVICE_URL`; do not set these yourself. The current source has no backend-to-backend calls. Keep the `Dockerfile.vercel` entrypoints and service roots synchronized with `vercel.json`.

### Prepare Vercel

1. Connect the repository to Vercel using the repository's root as the project root. Enable Vercel Git integration for preview and production deployments.
2. Set `MONGO_URI` to the MongoDB Atlas connection string and `MONGO_DB_NAME` to the intended database name. Provide them to every backend service. Configure Atlas network access for the deployment; do not use a broad public allowlist as a shortcut.
3. Set the same strong `JWT_SECRET` for all backend services. The auth container requires it at runtime. Also set `APP_BASE_URL` for auth to the public frontend origin (for example, `https://your-project.vercel.app`); the password-reset email uses this value instead of a localhost URL.
4. If password-reset email is enabled, configure the auth service's `user` and `pass` SMTP credentials. Keep all values in Vercel's encrypted environment settings, not in this repository.
5. Create a **private** Vercel Blob store and connect it to the project. When connecting it, select the option to add a read-write token environment variable (`BLOB_READ_WRITE_TOKEN`) for the environments that need storage access. Keep the token in Vercel's encrypted environment settings. The Vercel upload container selects Blob storage; local Compose explicitly selects disk storage.
6. Run migrations against the intended Atlas database before serving traffic:

   ```sh
   MONGO_URI="mongodb+srv://<user>:<password>@<cluster>/<database>" \
   MONGO_DB_NAME="<database>" \
   npm run migrate
   ```

   Use a database user with only the required permissions. Back up the current database before transferring it. Atlas is a MongoDB hosting move, not a change to the application's database engine.
7. Test the service bindings with `vercel dev` after linking the project and pulling the required development environment. The local Compose stack remains available for regular development and disk-backed lab exercises.

### Moving existing data

Provision Atlas first, then transfer MongoDB data from the actual current database using a controlled backup/restore or Atlas migration workflow. This repository does not contain or inspect live database credentials, and migrations must not be run against an unintended database.

Uploaded file bytes stored on a previous Render container's disk are separate from MongoDB records and will not be copied by a database dump. Export those files before retiring the old service if they must be retained. After restoring MongoDB into Atlas, run the file migration utility in an environment that has the Atlas URI and Blob token securely configured:

```sh
vercel env run -e preview -- env \
  UPLOADS_SOURCE_DIR=/path/to/exported/uploads \
  UPLOADS_SOURCE_PREFIX=/app/uploads \
  node upload/migrate-to-blob.js
```

Run this from the linked repository after configuring the target environment's `MONGO_URI` and `BLOB_READ_WRITE_TOKEN` in Vercel. `UPLOADS_SOURCE_PREFIX` must match the old absolute upload directory recorded in MongoDB; `UPLOADS_SOURCE_DIR` is the exported directory preserving its relative layout. The utility refuses records outside that source prefix, source-directory escapes, and missing files. Back up the target database and exported files before running it. It updates each migrated file record to the new Blob pathname; local files that are no longer available cannot be recovered by this utility. Use production only when that is the intended target and the backup/maintenance plan is ready.

Vercel uses Blob for durable uploads. The Blob store is private, but the application's existing unauthenticated `/public/:filename` route still serves matching files through the app. Disk-specific upload behaviors can differ between local Compose and Vercel; use the local provider to reproduce filesystem-dependent lab behavior. The application is intentionally vulnerable: restrict access to the deployed lab and never use real accounts, credentials, or files.

## CI and deployment

Pull requests to `main`, pushes to `main`, and manual workflow runs execute GitHub Actions:

1. Build the Compose stack with an isolated MongoDB, run migrations twice, and run unit plus endpoint smoke tests.
2. Run an OWASP ZAP baseline scan. Findings are reported without blocking this intentionally vulnerable lab; scanner/tool failures still fail the job.
3. Build all five Vercel container entrypoints and upload CycloneDX SBOMs as CI artifacts.
4. On `main`, run an optional Snyk dependency scan when `SNYK_TOKEN` is configured. Findings are warnings; scanner/API failures fail the job.
5. On main-branch pushes and manual runs, send an optional Telegram summary of CI outcomes.

Vercel Git integration independently builds and deploys repository updates. GitHub Actions does not publish separate Docker Hub images, invoke Vercel deployments, or report Vercel deployment status.

Configure these optional GitHub Actions secrets:

| Secret | Purpose |
| --- | --- |
| `SNYK_TOKEN` | Enables the Snyk dependency scan on `main` |
| `TELEGRAM_BOT_TOKEN` | Telegram bot token for CI status notifications |
| `TELEGRAM_CHAT_ID` | Telegram chat or channel receiving CI notifications |

Missing optional secrets produce a warning and skip the associated notification or scan. Telegram messages contain job statuses and a link to the run, not source code, secrets, or scanner report contents.

## Vulnerability lab

See [VULNERABILITIES.md](./VULNERABILITIES.md) for the documented exercises and their implementation locations. The vulnerable behavior is intentional for the lab and must not be treated as production-ready security.
