# AGENTS.md

This document provides essential information for agentic coding assistants working on this microservice application.

## Build, Lint, and Test Commands

### Development Commands
- **Start all services in containers**: `docker compose up --build --wait`
- **Start all services directly**: `npm run dev` (requires dependencies installed in each service and a host-reachable MongoDB URI)
- **Start auth service only**: `npm run server`
- **Start setting service only**: `npm run client`
- **Start frontend**: `npm run frontend` (runs `live-server`)

### Individual Service Commands & Tests

**Tests**: The root `npm test` command uses Node's built-in test runner. Install upload dependencies with `npm ci --prefix upload`; endpoint smoke tests also require the Compose stack and local MongoDB to be running. Tests cover auth runtime configuration, upload storage providers, health/readiness, malformed JSON, signup/login, settings, notifications, and uploads.
- **Run migrations**: `MONGO_URI=mongodb://127.0.0.1:27017/microservices MONGO_DB_NAME=microservices npm run migrate`
- `db/migrate.js` requires explicit environment variables and does not load a root `.env`; migrations are recorded and safe to rerun.
- **To lint**: No linter is configured. Follow the code style below strictly.

#### Auth Service (`/auth`)
- **Run (Dev)**: `npm run dev` (watch mode)
- **Run (Prod)**: `npm run start`
- **Port**: 3000

#### Setting Service (`/setting`)
- **Run (Dev)**: `npm run dev` (watch mode)
- **Run (Prod)**: `npm run start`
- **Port**: 4000

#### Frontend (`/frontend`)
- **Run**: `npm start` (uses `live-server`)
- **Port**: 8080 (default)

### Database
- **Migrations**: `npm run migrate` with `MONGO_URI` set explicitly.
- **Connection**: Services require `MONGO_URI`; health checks report unavailable until MongoDB is connected.
- **Compose**: Uses local-only defaults and `.env.example`; ignored service `.env` files are not overlaid automatically.
- **Vercel**: Deployments use Vercel Git integration and the `Dockerfile.vercel` entrypoints. Configure Atlas, the shared JWT secret, the auth public URL, and a linked private Blob store in Vercel; do not commit deployment credentials.

## Code Style Guidelines

### General Patterns
- **Language**: JavaScript (Node.js >=18)
- **Module System**: CommonJS (`require`/`module.exports`)
- **Database**: MongoDB with Mongoose
- **Framework**: Express.js

### Formatting & Syntax
- **Indentation**: 2 spaces.
- **Semicolons**: Yes, always.
- **Quotes**: Double quotes (`"`) preferred.
- **Files**: `camelCase.js` (e.g., `authController.js`).
- **Variables**: `camelCase`.
- **Constants**: `UPPER_SNAKE_CASE`.

### Imports
```javascript
require("dotenv").config();
const express = require("express");
// Group imports: Built-in -> Third-party -> Local
```

### Error Handling
- Use `try/catch` for async route handlers.
- Return JSON errors with 4xx/5xx status.
- **Pattern**:
  ```javascript
  try {
    // logic
  } catch (error) {
    console.error("Error context:", error);
    res.status(500).json({ message: "Server error" });
  }
  ```

### Mongoose Models
- Use `PascalCase` for models.
- Disable version key, enable timestamps.
```javascript
const userSchema = new mongoose.Schema({
  // fields
}, { versionKey: false, timestamps: true });
```

### Security & Vulnerabilities
**IMPORTANT**: This is a *vulnerable-by-design* application.
- Do **NOT** fix vulnerabilities labeled with `// VULNERABILITY` unless explicitly asked.
- When creating new features, maintain the existing patterns.
- If asked to fix, apply standard mitigations (bcrypt, input validation, etc.).

## Environment Variables (.env)
- `MONGO_URI`: Connection string.
- `JWT_SECRET`: Secret for tokens.
- `APP_BASE_URL`: Public app origin for password-reset email links.
- `UPLOAD_STORAGE`: `local` for Compose or `vercel-blob` for the Vercel upload container.
- `NODE_ENV`: `development` or `production`.
- `PORT`: Service port (3000/4000).
- Never inspect, print, or commit local `.env` files. Use `.env.example` for safe placeholders and secret stores for real credentials.

## Service Overview & API Endpoints

### Auth Service (`/auth`) - Port 3000
Handles registration, login, and password reset.
- `POST /signup`: Register a new user.
- `POST /login`: Authenticate user (returns JWT in httpOnly cookie).
- `POST /password-reset/request`: Request a reset token.
- `POST /reset-password`: Reset password using token or email.
- `GET /health`: Health check.

### Setting Service (`/setting`) - Port 4000
Manages user profiles and settings. Requires `authenticateToken` middleware.
- `GET /me`: Get current user profile.
- `PUT /user/change-name`: Update username/display name.
- `PUT /user/change-password`: Change password (authenticated).
- `POST /settings/reset`: Reset user settings.

### Notification Service (`/notification`)
Handles email, SMS, and push notifications.
- `POST /send/email`: Send generic email.
- `POST /send/sms/xml`: Send SMS (XXE vulnerable endpoint).
- `POST /template/create` & `/template/send`: Manage SSTI vulnerable templates.
- `POST /webhook/trigger`: Trigger webhooks (SSRF vulnerable).
- `GET /notifications/:userId`: Retrieve user notifications.

### Upload Service (`/upload`)
Handles file uploads and processing.
- `POST /upload`: Upload file (unrestricted file upload).
- `POST /process/:fileId`: Process uploaded file (Command Injection).
- `POST /extract`: Extract archive (Zip Slip).
- `GET /files`: List files.
- `GET /public/:filename`: Access public files.

## Testing Strategy for Agents
1. Start the isolated local stack with `docker compose up --build --wait`.
2. Apply migrations with an explicit local `MONGO_URI`.
3. Run `npm test` from the repository root.
4. Do not point tests or migrations at production databases; do not read local secret files.
