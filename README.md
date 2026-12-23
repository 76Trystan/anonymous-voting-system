# Anonymous Voting Web App

A lightweight, private polling system that allows users to participate in anonymous votes in real time. Built with **React** for the frontend and **Node.js/Express** for the backend.

---

## Purpose

Built for organisations that need a simple, trustworthy way to run anonymous votes — the kind of scenario where existing tools either do too much, cost too much, or simply aren't designed for it. Most popular polling platforms are built around audience engagement or quizzes, not genuine anonymous balloting. This app fills that gap: no accounts, no persistent data, just a clean and fair vote.

Originally built for a university club AGM.

---

## Features

- Create a voting session and share a 6-digit key with participants
- Admin can lock a session to prevent new users from joining mid-vote
- Create polls with multiple options and a configurable maximum number of votes per user
- Voters join and cast ballots anonymously — no account required
- Live vote counts visible only to the admin as results come in (voters can't see tallies while voting)
- Votes are never linked to a voter: the server only records that a user has voted, not what they chose
- Close polls and move to the next one without ending the session
- Full poll history retained for the duration of the session
- Responsive, minimal UI with click-to-toggle multi-select voting
- Refreshing the page keeps you in your session (admin or voter)
- Rate limiting on session creation and failed key lookups; idle sessions expire after 12 hours

---

## Demo

<https://secure-voting-system-1.onrender.com/>

> Render.com hibernates the site when inactive — it may take up to a minute to wake on first visit.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19 (Create React App) |
| Backend | Node.js, Express 5 |
| Styling | Custom CSS, Inter (Google Fonts) |
| Communication | REST API (polled every 1 s) |
| Persistence | None — all data is held in memory |
| Middleware | CORS, express-rate-limit |

---

## Getting Started

### Prerequisites

- Node.js 18+
- npm

### Backend

```bash
cd backend
npm install
npm start             # Starts on http://localhost:5000
```

### Frontend

```bash
cd dashboard
npm install
npm start             # Dev server on http://localhost:3000
```

By default the frontend points at the hosted Render backend. To run fully locally, start the dashboard with:

```bash
REACT_APP_BACKEND_URL=http://localhost:5000 npm start
```

### Environment variables

| Variable | Service | Default | Purpose |
|----------|---------|---------|---------|
| `PORT` | backend | `5000` | Port the API listens on |
| `FRONTEND_ORIGINS` | backend | Render frontend + `http://localhost:3000` | Comma-separated list of origins allowed by CORS |
| `REACT_APP_BACKEND_URL` | dashboard | Render backend | API base URL (read at build time) |

---

## Deployment

Both services are hosted on **Render.com** (free tier):

| Service | URL |
|---------|-----|
| Frontend | <https://secure-voting-system-1.onrender.com/> |
| Backend | <https://secure-voting-system-ybp8.onrender.com/> |

There is no CI/CD pipeline — deployments are triggered manually via the Render dashboard.

---

## Limitations

- **No persistence.** All session data lives in server memory. A backend restart wipes every active session and all poll history.
- **No authentication.** The admin role is assigned to whoever creates the session. Anyone with the session key can join as a voter; there is no password or invite flow.
- **Anonymity relies on the server operator.** The server stores only vote tallies and a per-user "voted" flag, never who chose what. Someone with access to the running server could still watch tallies change as individual votes arrive.
- **One person can join more than once.** Anyone with the key can join from several tabs or devices before the session is locked. Compare the participant count to the room headcount before locking.
- **No end-to-end encryption.** Traffic between the browser and the backend is over HTTPS on Render, but vote data is stored in plaintext in memory and is not encrypted at rest.
- **Single-server, single-process.** There is no horizontal scaling, no database, and no message queue. Sessions are capped at 500 per server and 1,000 participants each.
- **Polling-based updates.** The frontend refreshes state by hitting the backend every second. This is simple but inefficient — it does not scale to many simultaneous sessions and adds unnecessary load when nothing has changed (no WebSocket or SSE).
- **Session keys are short.** 6-digit numeric keys mean only 1,000,000 possible values. Failed lookups are rate limited per IP, which makes guessing slow but not impossible for a determined attacker.
- **Free-tier hibernation.** The Render free tier spins down the backend after inactivity, causing a cold-start delay of up to a minute for the first visitor.
