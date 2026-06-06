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
- Live vote counts visible to the admin as results come in
- Close polls and move to the next one without ending the session
- Full poll history retained for the duration of the session
- Responsive, minimal UI with click-to-toggle multi-select voting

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
| Middleware | CORS |

---

## Getting Started

### Prerequisites

- Node.js 18+
- npm

### Backend

```bash
cd backend
npm install
node server.js        # Starts on http://localhost:5000
```

### Frontend

```bash
cd dashboard
npm install
npm start             # Dev server on http://localhost:3000
```

By default the frontend points at the hosted Render backend. To run fully locally, update the constant in `dashboard/src/App.js`:

```js
const BACKEND_URL = "http://localhost:5000";
```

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
- **Anonymity is shallow.** Votes are not linked to user identities in the UI, but the server assigns each user a `userId` and tracks which users have voted. A determined server operator could correlate vote timing with user IDs.
- **No end-to-end encryption.** Traffic between the browser and the backend is over HTTPS on Render, but vote data is stored in plaintext in memory and is not encrypted at rest.
- **Single-server, single-process.** There is no horizontal scaling, no database, and no message queue. High concurrency or large sessions may cause race conditions on the in-memory vote counters.
- **Polling-based updates.** The frontend refreshes state by hitting the backend every second. This is simple but inefficient — it does not scale to many simultaneous sessions and adds unnecessary load when nothing has changed (no WebSocket or SSE).
- **Session keys are short.** 6-digit numeric keys mean only 1,000,000 possible values. Under load, key collisions become more likely, and brute-forcing an active session key is trivial.
- **No rate limiting.** The API has no rate limiting or abuse protection, making it vulnerable to vote-spamming or denial-of-service from repeated requests.
- **Free-tier hibernation.** The Render free tier spins down the backend after inactivity, causing a cold-start delay of up to a minute for the first visitor.
