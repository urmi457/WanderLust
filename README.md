# WanderLust
Travel discovery and booking platform (React + Vite client, Express + MongoDB server, Firebase auth).

## Team
Client: Suraiya Rahman Urmi (@urmi457). Server: Umme Mahria Hasan (@mahrianowmi).

The server is built with Express and MongoDB. It handles bookings, seat limits, image uploads and the search API.

## Quick start
Needs Node.js 22 or newer. In this folder:
```bash
npm run setup    # once: installs server and client packages
npm start        # runs both, then open http://localhost:5173
```
On Windows you can double-click `start-windows.bat` instead; it does both steps.
`run-tests-windows.bat` runs all the tests.

With no `server/.env` this runs in **demo mode**: a temporary database with sample data
(lost when you stop it). To use your own database, follow the setup below and run
`npm start` again. To try the admin panel, create `server/.env` with
`ADMIN_EMAILS=your@email.com` and sign in with that email.

## Setup
```bash
# server
cd server && cp .env.example .env   # then fill in real values (see "Secrets")
npm install
npm run seed                        # optional demo data
npm run reconcile-availability      # once, if you already have bookings (see "Booking capacity")
npm run dev

# client
cd client && cp .env.example .env
npm install && npm run dev
```

## Secrets
Real credentials must never be committed. `.env` files are git-ignored; the
committed `.env.example` files contain placeholders only (a test enforces it).

The server reads every secret from `process.env`, so it works the same with a local
`.env` (development) or with secrets injected by your host/secret manager (production):
set `MONGO_URI`, `IMGBB_API_KEY`, `FIREBASE_PROJECT_ID`, `ADMIN_EMAILS`, `CLIENT_URLS`
in your host's environment/secrets settings (Render/Railway/Vercel env vars, AWS Secrets
Manager or SSM, GCP Secret Manager, ...). The server refuses to start if `MONGO_URI` or
`FIREBASE_PROJECT_ID` is missing or still a placeholder.

**If a real MongoDB password or imgbb key was ever committed or pushed, treat it as
leaked and rotate it** (removing it from the file is not enough, it stays in git history):
1. MongoDB Atlas -> Database Access -> edit the user -> set a new password (or create a
   new user and delete the old one), then update `MONGO_URI`.
2. imgbb -> API -> generate a new key, then update `IMGBB_API_KEY`.
3. Update the values in your deployment's secret store and redeploy.
4. Optional: purge old values from history (`git filter-repo` / BFG) if the repo is public.

## Booking capacity
Each package has a `capacity` (seats per date, default 20, editable in the admin panel).
Bookings reserve seats atomically per package + day (`Availability` collection), so
simultaneous requests can't oversell. A booking that doesn't fit gets `409` with
`code: "FULLY_BOOKED"` and `remaining`. Cancelling/deleting frees seats; restoring a
cancelled booking needs free seats. Run `npm run reconcile-availability` once after
upgrading so existing bookings count towards capacity.

## List API (pagination, search, filters)
`GET` list endpoints return a plain array unless you send `skip`/`limit` (or `page`), then
they return `{ items, total, page, pages, skip, limit }` (limit max 100, default 12).
- `q`: text search (indexed full-text; matches whole words)
- `from`, `to`: date range (created date; bookings use the travel date). `YYYY-MM-DD`, `to` inclusive
- Packages: `minPrice`, `maxPrice`, `sort=newest|price_asc|price_desc`
- Bookings: `status`, `packageId`. Messages: `read=true|false`

## CORS
`CLIENT_URLS` is a comma-separated allowlist of browser origins. Unset, only
`http://localhost:5173` is allowed. `CLIENT_URL` (single value) still works.

## Tests
```bash
cd server && npm test      # Jest + Supertest, in-memory MongoDB (first run downloads a mongod binary)
cd client && npm test      # Vitest + React Testing Library
```
