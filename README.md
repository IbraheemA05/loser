# Microservice Vulnerable Application

A deliberately vulnerable microservices lab for learning application security. The examples are intentionally unsafe; run this project only in an isolated environment with synthetic data. Do not use it to host real accounts, credentials, or files.

## Why these five controls matter

1. **Credential hygiene:** a secret committed once can remain in Git history, clones, logs, and build artifacts after the visible file is removed. Keep local credentials untracked, use dummy examples, rotate anything that may have been committed, and inject deployment credentials through secret stores.
2. **Reproducible containers and database setup:** service code, routes, ports, and database expectations must agree. A health check that only proves a process is listening can hide a disconnected database; Compose now waits for MongoDB and each service's database-aware health check.
3. **Repeatable migrations and tests:** a successful image build does not prove that login, signup, settings, or database changes work. Migrations are tracked and rerunnable, and the smoke suite exercises the real proxied endpoints plus malformed JSON handling.
4. **Image integrity:** deploying a mutable `latest` tag can silently deploy different bytes from the ones tested. CI publishes the exact tested image artifacts, resolves registry digests, signs and verifies them with Cosign, attaches SBOM attestations, and asks Render to deploy those digests.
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
- Use GitHub Actions secrets for CI credentials and Render environment variables for service credentials.
- This repository previously tracked service `.env` files. Their removal from the current tree does **not** erase old Git history or existing clones. Rotate any real credentials that may have been present; review repository history and coordinate any history cleanup with collaborators.
- Do not print connection strings in logs. Service connection logs report status without echoing the configured URI.

## Vercel multi-service deployment

The root `vercel.json` configures five container services. Service names match their repository directories: `auth`, `frontend`, `notification`, `setting`, and `upload`. Only `frontend` has a public rewrite; it serves the static pages and proxies `/auth/*`, `/api/settings/*`, `/api/notifications/*`, and `/api/uploads/*` to internal backends. Those existing prefixes are stripped before requests reach each backend's root-level Express routes.

The frontend declares bindings to all four API services. Vercel injects the `AUTH_SERVICE_URL`, `SETTINGS_SERVICE_URL`, `NOTIFICATION_SERVICE_URL`, and `UPLOAD_SERVICE_URL` variables at runtime; do not define or hardcode these values yourself. The frontend server reads them when handling each API request. No backend-to-backend calls were found in the current code, so no backend bindings are configured.

To deploy:

1. Create a Vercel project connected to this repository with the repository root as the project root. Keep the service roots and `Dockerfile.vercel` entrypoints defined in `vercel.json`.
2. Configure `MONGO_URI` and `JWT_SECRET` as encrypted project environment variables for every environment in which the services will run. The same JWT secret must be shared by all services. The MongoDB provider must accept network connections from Vercel.
3. Configure `PORT=8080` for the Vercel services so the application listeners and container runtime use the same port.
4. Run the migrations against the target database before deploying: `MONGO_URI="mongodb://your-db-host:27017/microservices" MONGO_DB_NAME=microservices npm run migrate`. Do not run this against a production database unless that is the intended deployment target.
5. Test locally with `vercel dev` (requires the Vercel CLI and a working Docker daemon); Vercel injects service bindings for local service requests.

Vercel's container services are currently a beta feature and scale like functions rather than persistent servers. The upload service writes to local disk, which is not durable or shared across scaled instances; use object storage before relying on uploads in a deployed environment. The services are intentionally vulnerable, so restrict access and do not use real accounts or files.

## CI/CD and image verification

Pull requests to `main` and pushes to `main`:

1. Build all services with Docker Compose, start an isolated MongoDB, run migrations twice, and execute `npm test`.
2. Run an OWASP ZAP baseline scan against the local frontend. Findings are reported without blocking this intentionally vulnerable lab; scanner execution errors still fail the job.
3. Generate CycloneDX SBOMs and upload them with the exact tested image archive.
4. On `main`, run an optional Snyk dependency scan if `SNYK_TOKEN` is configured. Vulnerability findings are warnings; scanner/API failures fail the job.
5. On `main`, publish the tested images to Docker Hub, sign and verify each immutable registry digest with keyless Cosign, attest the associated SBOM, and request Render deployments by digest.
6. On main-branch pushes and manual runs, send a Telegram summary of the verify, Snyk, publish, and deploy job outcomes. Missing Telegram credentials produce a warning and skip the notification.

Configure these GitHub Actions secrets:

| Secret | Required? | Purpose |
| --- | --- | --- |
| `DOCKERHUB_USERNAME` | Yes for publishing | Docker Hub account owning the five image repositories |
| `DOCKERHUB_TOKEN` | Yes for publishing | Docker Hub access token with permission to push those repositories |
| `SNYK_TOKEN` | Optional | Enables the Snyk dependency scan on `main` |
| `TELEGRAM_BOT_TOKEN` | Optional | Telegram bot token for pipeline status notifications |
| `TELEGRAM_CHAT_ID` | Optional | Telegram chat or channel receiving pipeline status notifications |
| `RENDER_AUTH_DEPLOY_HOOK` | Optional for deployment | Auth service deploy hook URL |
| `RENDER_SETTINGS_DEPLOY_HOOK` | Optional for deployment | Settings service deploy hook URL |
| `RENDER_NOTIFICATION_DEPLOY_HOOK` | Optional for deployment | Notification service deploy hook URL |
| `RENDER_UPLOAD_DEPLOY_HOOK` | Optional for deployment | Upload service deploy hook URL |
| `RENDER_FRONTEND_DEPLOY_HOOK` | Optional for deployment | Frontend deploy hook URL |

If any Render hook is missing, CI publishes and signs the images but skips the deploy requests with a warning. Keep the workflow's `main` branch protected so only reviewed changes can access release credentials.

Telegram notifications are sent only from the main branch or manual workflow runs, and include job statuses plus a link to the run. The workflow never sends source code, secrets, or scanner report contents to Telegram.

## Render deployment

`render.yaml` uses Render's current image-backed service format. The backend services are private and the frontend is the only public service; private-service plans are paid, and all services should remain in the same Render region for private networking. The frontend receives each backend's Render `hostport` through `fromService` and Nginx proxies API calls over the private network.

Before creating or syncing the Blueprint:

1. Push a successful `main` build so the Docker Hub images exist. The image URLs in `render.yaml` use the `ibraheema05` namespace; if publishing under another Docker Hub account, update those URLs to match.
2. Make the images public, or add a Docker Hub registry credential in the Render workspace and associate it with the image-backed services.
3. Set the same externally managed `MONGO_URI` on each backend service. The Blueprint marks it as an unsynced secret because it must not be stored in this repository. Ensure the MongoDB provider permits connections from Render.
4. Keep the generated `JWT_SECRET` shared by all backend services. The auth service runs the database migration command before its deploy starts.
5. Create one Render deploy hook per service and add the URLs to the GitHub secrets listed above. The release workflow supplies each verified digest as the hook's `imgURL`; all image URL components other than the tag/digest must match the service's configured URL.

Render deploy hooks only queue deploys; check Render's service events and health after a release. The app intentionally contains exploitable vulnerabilities, and a public frontend still exposes those routes even when backend services are private. Restrict access to the lab and use no real user data.

## Vulnerability lab

See [VULNERABILITIES.md](./VULNERABILITIES.md) for the documented exercises and their implementation locations. The vulnerable behavior is intentional for the lab and must not be treated as production-ready security.
