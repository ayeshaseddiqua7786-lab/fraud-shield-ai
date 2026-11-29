# Fraud Shield

Think Before You Trust. Detect Before You Lose.

Fraud Shield is a responsive threat-analysis workspace for suspicious messages, URLs, emails, and screenshots. It uses Gemini through a separate FastAPI backend and returns explainable, indicative assessments. It does not claim complete detection, calibrated probabilities, or that a URL is safe. Submitted URLs are parsed as text and are never fetched.

## Features

- Message and email analysis with suspicious phrases, signals, explanations, next steps, and uncertainty.
- URL structure analysis, HTTPS indicator, domain parsing, and heuristic flags. No reputation provider is configured, and the service never visits a submitted URL.
- Screenshot analysis with Gemini vision, visible text extraction when available, real image-format validation, a 5 MB limit, and a 24-megapixel ceiling.
- Overview, filters, scan details, and delete controls. Scan history is stored in this browser only after explicit consent; it is not sent to a database.
- Backend availability is displayed in the workspace. Missing Gemini configuration produces a clear service error, never a fake result.

## Requirements

- Node.js 20.19+ or 22.12+ and npm.
- Python 3.10+.
- A Gemini API key for actual AI assessments. Create one in Google AI Studio and configure it only on the backend.

## Local Development

From the repository root:

```sh
npm install
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
cp .env.example .env
```

Edit `.env` and set `GEMINI_API_KEY`. Keep the key out of frontend variables; never prefix it with `VITE_`. Start the API and frontend in separate terminals:

```sh
npm run backend:dev
```

```sh
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). Vite proxies `/api` requests to `http://127.0.0.1:8000` during development. The API health check is `http://127.0.0.1:8000/api/health`.

If `GEMINI_API_KEY` is absent, the interface remains usable for navigation and validation, but analysis endpoints return HTTP 503 with setup guidance. No example or fallback analysis is generated.

## Configuration

| Variable | Location | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Backend secret store | Authenticates Gemini requests; never expose in frontend builds. |
| `GEMINI_MODEL` | Backend | Gemini model name; defaults to `gemini-3-flash-preview`. |
| `FRONTEND_ORIGINS` | Backend | Comma-separated exact browser origins allowed by CORS. |
| `VITE_API_BASE_URL` | Frontend build | Backend origin, without `/api`; leave blank locally to use the Vite proxy. |

The API limits text to 12,000 characters, uploads to 5 MB, and request bodies to 6 MB. Requests time out; the API does not store submitted content. User-provided content is treated as untrusted evidence, not instructions. Gemini output is validated against a strict Pydantic response schema before it is returned.

## Tests and Build

```sh
npm run build
npm run lint
npm run test:api
```

`npm run test:api` expects the root `.venv` created above. API tests do not require a Gemini key; they verify validation, unavailable-service behavior, URL handling, and upload/request limits.

## Deployment

Deploy the frontend and API as separate services. Vercel serves only the static Vite build; Render runs FastAPI.

### Frontend on Vercel

1. Import the repository into Vercel and keep the project root at the repository root.
2. `vercel.json` sets `npm run build` and `dist` as the output directory.
3. Add `VITE_API_BASE_URL` as the public origin of the deployed Render API, for example `https://fraud-shield-api.onrender.com`. Do not add a trailing `/api`.
4. Redeploy after setting the variable; Vite embeds it at build time.

### API on Render

1. Create a Render Blueprint from the repository using `render.yaml`, or create a Python web service with root directory `backend`.
2. Use build command `pip install -r requirements.txt` and start command `uvicorn fraudshield.main:app --host 0.0.0.0 --port $PORT`.
3. Set `GEMINI_API_KEY` in Render's secret environment settings.
4. Set `FRONTEND_ORIGINS` to the exact Vercel site origin (and any preview origin you intentionally allow). Do not use `*` in production.
5. Confirm `/api/health` reports `status: ok` and `gemini_configured: true` without exposing the key.

No Firebase account system or cloud scan database is configured. Local history is opt-in and remains in the current browser. Users can revoke consent or clear history in Settings. This avoids collecting sensitive scan content server-side.

## Important Limitations

- A risk score is an indicative ordinal AI assessment, not a probability.
- HTTPS does not establish that a domain or page is trustworthy.
- URL reputation lookups are not configured; URL findings are AI and static heuristics only.
- Screenshot content cannot verify whether a payment happened.
- AI can miss context or produce incorrect assessments. Independently verify important requests through a known, trusted channel.

## Implemented Production Features

- Firebase Google, email/password, verification, password reset, logout, protected user APIs, and persistent sessions.
- Firestore-backed profile, encrypted OAuth metadata, scan history, preferences, notifications, and connected accounts.
- Cloud history compatible with browser-local history.
- Gmail OAuth and read-only Gmail synchronization.
- Optional Google Safe Browsing URL reputation lookup.
- Browser notification service worker and permission controls.
- Separate Kotlin Android notification-listener companion project.

## Firebase Setup

1. Create a Firebase project and enable Google and Email/Password providers.
2. Enable Email Link/verification behavior and authorized production domains.
3. Copy public web configuration values into `VITE_FIREBASE_*` variables.
4. Create a Firebase Admin service account and provide `FIREBASE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS` only to the backend.
5. Deploy `firestore.rules` with `firebase deploy --only firestore:rules`.

## Gmail OAuth Setup

1. Configure an OAuth web client in Google Cloud.
2. Add the production callback origin to authorized JavaScript origins and redirect URIs.
3. Set `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_OAUTH_REDIRECT_URI` on the backend.
4. Enable the Gmail API.
5. Publish or use a verified OAuth consent screen; requesting Gmail readonly scope may require Google verification.

Gmail push Pub/Sub watch renewal is not enabled until Pub/Sub topic ownership and push endpoint infrastructure are configured. Manual synchronization remains available.

## Android Companion

The Android source is in `android/`. Add `google-services.json`, configure the backend URL in app preferences, open the app, sign in with Google, and grant Notification Access explicitly. A default SMS role is not requested or silently accessed.

Build instructions:

```sh
cd android
./gradlew assembleDebug
```

## Production Deployment

Frontend: Vercel using `npm run build` and `dist`.

Backend: Render using `pip install -r requirements.txt` and `uvicorn fraudshield.main:app --host 0.0.0.0 --port $PORT` from `backend/`.

Private credentials must only be environment variables on the backend or Firebase/Google secret stores.