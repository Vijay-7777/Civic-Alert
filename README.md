# Civic Alert

Civic Alert is a civic safety platform for submitting and tracking community
reports. It is a React website with a
Node.js/Express API and a SQLite database.

> **Status:** under active development. It is not a replacement for emergency
> services. In an emergency, call your local emergency number.

## Features

- Anonymous or identified reports, with photo and location
- Report tracking by ID, and feedback on reports
- Hotspot map
- Dashboards for users, departments, department staff and admins
- Chat assistant for report tracking, nearby issues, weather and news
- Optional photo analysis and general chat with Gemini (or Ollama for chat)

## Structure

```text
frontend/          React website (Vite, TypeScript, Tailwind)
  src/pages/         One file per page; routes are in src/App.tsx
  src/components/    Shared, map, report, feedback and UI components
  src/lib/           Session, types, utilities
  e2e/               Browser tests
server/            Express API (TypeScript)
  src/routes/        API endpoints
  src/chat/          Chat assistant
  src/db.ts          Database schema and queries
  data/              SQLite database (not committed)
  scripts/seed.ts    Demo data
  test/              API tests
scripts/start.ps1  Starts both on Windows
```

## Setup

Requires Node.js 20.19+ (or 22.12+) and npm.

```powershell
npm.cmd --prefix server install
npm.cmd --prefix frontend install
Copy-Item server/.env.example server/.env
Copy-Item frontend/.env.example frontend/.env
```

Set `JWT_SECRET` in `server/.env` to a long random string, for example from:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

All other settings are optional; see the comments in the `.env.example` files.

To add demo departments and accounts to an empty database:

```powershell
npm.cmd --prefix server run seed
```

The demo passwords are public, so never use them on a real site.

## Run

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start.ps1
```

Or use two terminals, which reload when you edit code:

```powershell
npm.cmd --prefix server run dev
npm.cmd --prefix frontend run dev
```

Open <http://localhost:3000>. The dev server passes `/api` requests to the API
on port 4000.

For production, build the website and let Express serve both from one port.
Set `NODE_ENV=production` and use HTTPS, because login cookies are then sent
only over HTTPS. Behind a reverse proxy, also configure Express's `trust proxy`
setting so rate limits apply per visitor.

```powershell
npm.cmd --prefix frontend run build
npm.cmd --prefix server start
```

## Check

```powershell
npm.cmd --prefix server run typecheck
npm.cmd --prefix server test
npm.cmd --prefix frontend run test:e2e
```

The API tests use an in-memory database. `test:e2e` builds the site and clicks
through it in Microsoft Edge (Chrome on other systems; set `E2E_BROWSER` to
change it) with a temporary database. Neither calls outside services.

## Privacy rules in the API

- A typed address is sent to OpenStreetMap's Nominatim service to place the
  report on the map. The report's text, photo and reporter are not sent.
- The hotspot map gets only a category and an approximate position.
- Tracking by ID shows the report's status and content, never the reporter.
- Reporter details of an anonymous report are returned only to its author. If
  the author was signed in, the database still links the report to the account
  so it appears in their own list.
- Department accounts can see and update only their own department's reports.

Never commit `.env` files, API keys, databases or real reports.
