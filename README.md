# Microblog App

A Twitter-like microblogging web application built with Node.js, Express, React, and SQLite.

## Features

- User registration and login (JWT auth)
- Post short text updates (280 character limit)
- Global chronological feed (newest first, paginated)
- Like / unlike posts (idempotent, can't like your own)
- Reply to posts (one level deep only)
- View user profiles and their posts
- Edit display name and bio
- Delete your own posts (cascade deletes replies)
- Structured JSON logging (pino)
- XSS sanitization on all user input

## Constraints

- No private messaging
- No retweets / reposts
- No follower graph — global feed only

## Tech Stack

- **Backend:** Node.js, Express, Knex.js, SQLite (better-sqlite3)
- **Frontend:** React, Vite
- **Auth:** JWT (jsonwebtoken), bcryptjs
- **Validation:** Zod
- **Logging:** Pino (structured JSON)
- **Testing:** Jest, Supertest

## Getting Started

### Backend

```bash
cd microblog-app/server
npm install
npx knex migrate:latest
npm run dev
```

Server runs on http://localhost:3000

### Frontend

```bash
cd microblog-app/client
npm install
npm run dev
```

Frontend runs on http://localhost:5174 (proxies API calls to backend)

## Running Tests

```bash
cd microblog-app/server
npm test
```

16 tests covering auth, registration, posts, replies, likes, feed, and edge cases.

## Exporting Logs

Start the server with log capture:

```bash
node src/server.js 2>&1 | tee server.log
```

Then export to JSON and Markdown:

```bash
node scripts/export-logs.js server.log final-logs
```

This generates `final-logs.json` and `final-logs.md`.

## API Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | /api/register | No | Register new user |
| POST | /api/login | No | Login, returns JWT |
| GET | /api/me | Yes | Get current user profile |
| PATCH | /api/me | Yes | Update display name / bio |
| GET | /api/users/:username | No | Get user profile |
| GET | /api/users/:username/posts | No | Get user's posts |
| GET | /api/feed | No | Global feed (top-level posts) |
| POST | /api/posts | Yes | Create a post |
| GET | /api/posts/:id | No | Get post detail + replies |
| DELETE | /api/posts/:id | Yes | Delete own post |
| POST | /api/posts/:id/replies | Yes | Reply to a post |
| POST | /api/posts/:id/like | Yes | Like a post |
| POST | /api/posts/:id/unlike | Yes | Unlike a post |

## Project Structure

```
microblog-app/
├── server/
│   ├── src/
│   │   ├── server.js          # Express app setup
│   │   ├── db.js              # Knex database connection
│   │   ├── logger.js          # Pino logger config
│   │   ├── middleware/auth.js  # JWT auth middleware
│   │   └── routes/
│   │       ├── auth.js        # Register + login
│   │       ├── users.js       # Profile endpoints
│   │       └── posts.js       # Posts, replies, likes, feed
│   ├── migrations/            # Knex DB migrations
│   ├── __tests__/             # Jest + Supertest tests
│   └── scripts/export-logs.js # Log export utility
├── client/
│   ├── src/
│   │   ├── App.jsx            # All React components + routing
│   │   ├── main.jsx           # Entry point
│   │   └── index.css          # Styles
│   └── vite.config.js         # Vite config with API proxy
├── microblog-requirements.md  # Formal requirements document
└── microblog-implementation-plan.md  # Architecture + API spec
```
