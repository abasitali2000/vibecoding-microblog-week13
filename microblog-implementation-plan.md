# Microblog App Implementation Plan

This document is the implementation plan for the MVP microblog app defined in `microblog-requirements.md`.

## 1. Proposed tech stack

- Backend: Node.js + Express
- Database: SQLite (development) / Postgres (prod switch)
- Auth: JWT in HTTP-only secure cookie (or Authorization Bearer for API)
- ORM/DB: Prisma (Postgres-compatible, SQLite support) OR knex.js w/ migrations
- Frontend: React (Vite or create-react-app)
- API testing: Jest + Supertest
- Linting/format: ESLint + Prettier
- Logging: pino / winston with structured JSON output

> Note: This keeps the stack simple, high quality, and maintainable.

---

## 2. DB schema

### users
- id: UUID PK (or integer autoincrement for SQLite; Postgres UUID via `gen_random_uuid()`)
- username: text NOT NULL UNIQUE (store lowercase)
- email: text NOT NULL UNIQUE
- password_hash: text NOT NULL
- display_name: text NOT NULL
- bio: text DEFAULT '' CHECK (length(bio) <= 160)
- created_at: timestamp NOT NULL DEFAULT current_timestamp
- updated_at: timestamp NOT NULL DEFAULT current_timestamp

### posts
- id: UUID PK
- author_id: UUID NOT NULL, FK -> users(id) ON DELETE CASCADE
- content: text NOT NULL CHECK (trim(content) != '' AND length(content) <= 280)
- is_reply: boolean NOT NULL DEFAULT false
- replied_to_id: UUID NULL, FK -> posts(id) ON DELETE CASCADE
- created_at: timestamp NOT NULL DEFAULT current_timestamp
- updated_at: timestamp NOT NULL DEFAULT current_timestamp

Constraints:
- replies must be one level deep: `CHECK (replied_to_id IS NULL OR (SELECT replied_to_id FROM posts WHERE id = replied_to_id) IS NULL)` (practical responsibility in app logic if DB can't reference self-check)
- `is_reply = true` when `replied_to_id` set; else false

### likes
- id: UUID PK
- user_id: UUID NOT NULL, FK -> users(id) ON DELETE CASCADE
- post_id: UUID NOT NULL, FK -> posts(id) ON DELETE CASCADE
- created_at: timestamp NOT NULL DEFAULT current_timestamp

Unique constraint:
- UNIQUE(user_id, post_id)

### sessions (optional token blacklist or refresh)
- id: UUID PK
- user_id: UUID NOT NULL, FK -> users(id) ON DELETE CASCADE
- token_jti: text NOT NULL UNIQUE
- expires_at: timestamp NOT NULL
- created_at: timestamp NOT NULL DEFAULT current_timestamp

---

## 3. API spec

### Authentication

1. Register user
- Method: POST
- Path: /api/register
- Body:
  - username
  - email
  - password
  - display_name
  - bio (optional)
- Auth: no
- Success: 201
  - { id, username, email, display_name, bio, created_at }
- Errors: 400/409

2. Login
- Method: POST
- Path: /api/login
- Body:
  - email
  - password
- Auth: no
- Success: 200
  - { token, user: { id, username, display_name, bio } }
- Errors: 400/401

3. Get current user
- Method: GET
- Path: /api/me
- Auth: yes
- Success: 200
  - { id, username, display_name, email, bio }
- Errors: 401

### Users / Profiles

4. Get user profile
- Method: GET
- Path: /api/users/:username
- Auth: no
- Success: 200
  - { id, username, display_name, bio, created_at }
- Errors: 404

5. Get user posts
- Method: GET
- Path: /api/users/:username/posts
- Query params: limit (default 20), cursor (optional)
- Auth: no
- Success: 200
  - { posts: [...], nextCursor }
- Errors: 404

### Posts

6. Create post (top-level)
- Method: POST
- Path: /api/posts
- Auth: yes
- Body:
  - content (string)
- Success: 201
  - { id, author_id, content, created_at, is_reply:false }
- Errors: 400, 401

7. Create reply
- Method: POST
- Path: /api/posts/:postId/replies
- Auth: yes
- Body:
  - content
- Success: 201
  - { id, author_id, content, replied_to_id, created_at, is_reply:true }
- Errors: 400, 401, 404, 409

8. Get post detail + replies
- Method: GET
- Path: /api/posts/:postId
- Auth: no
- Success: 200
  - { post: {...}, replies: [...] }
- Errors: 404

9. Delete post (author only)
- Method: DELETE
- Path: /api/posts/:postId
- Auth: yes
- Success: 204
- Errors: 401, 403, 404

10. Feed
- Method: GET
- Path: /api/feed
- Query params: limit (default 20), cursor optional
- Auth: no
- Success: 200
  - { posts: [...], nextCursor }
- Posts are top-level only.

### Likes

11. Like post
- Method: POST
- Path: /api/posts/:postId/like
- Auth: yes
- Success: 200
  - { postId, likeCount }
- Errors: 401, 404, 403

12. Unlike post
- Method: POST
- Path: /api/posts/:postId/unlike
- Auth: yes
- Success: 200
  - { postId, likeCount }
- Errors: 401, 404

---

## 4. Prioritized development backlog

### Phase 0 - environment setup

1. Initialize repository with monorepo or separate backend/frontend folders.
2. Add ESLint + Prettier + husky pre-commit lint.
3. Setup Node project and dependencies (express, prisma/knex, jsonwebtoken, bcrypt, zod/joi for validation).

### Phase 1 - auth + users

4. Define schema and migrations.
5. Implement user model and user service.
6. Register endpoint + validation + duplicate checks.
7. Login endpoint + bcrypt + JWT issuance.
8. Middleware for JWT auth guard.
9. `/api/me` and `/api/users/:username` read endpoints.
10. tests: registration, login, auth rejection.

### Phase 2 - posts + replies

11. Post model + service (top-level + reply support, one-level constraint in app logic).
12. Create post endpoint + validation + XSS sanitize.
13. Reply endpoint + parent lookup + non-reply enforcement.
14. Post detail endpoint with replies.
15. Delete post endpoint + cascade reply delete.
16. A feed endpoint `/api/feed` returning top-level posts + pagination.
17. `/users/:username/posts` endpoint.
18. tests: post constraints, reply depth, delete cascade.

### Phase 3 - likes

19. Like table + service + unique constraint.
20. Like endpoint (idempotent) + unlike endpoint.
21. Blocks self-like in service layer.
22. tests: like/unlike sequence, idempotency, self-like fail.

### Phase 4 - polishing

23. Add structured logging (request id, user ID, route, response code, error stack) via `pino`.
24. Add API error handler, standardized format.
25. Add documentation (OpenAPI/Swagger basic) in `docs/`.
26. Add basic React UI sketch and integration.

### Phase 5 - readiness checks

27. Add integration tests for full user flow (register, login, post, reply, like, feed).
28. Fingerprint edge cases (empty input, bad token, missing post, deleted parent reply). 

---

## 5. Folder structure (backend)

```
microblog-backend/
  src/
    index.js
    app.js
    routes/
      auth.js
      users.js
      posts.js
      likes.js
    controllers/
      authController.js
      userController.js
      postController.js
      likeController.js
    services/
      userService.js
      postService.js
      likeService.js
    models/ (if not using ORM, but SQL builder)
    middleware/
      authMiddleware.js
      errorMiddleware.js
      loggingMiddleware.js
    utils/
      validation.js
      sanitizer.js
      date.js
  prisma/ (or migrations/)
    schema.prisma
    migrations/
  tests/
    auth.test.js
    post.test.js
    like.test.js
  .env
  package.json
  README.md
```

## 6. Frontend folder structure (React)

```
microblog-frontend/
  src/
    App.jsx
    index.jsx
    api/
      authApi.js
      postApi.js
      userApi.js
    components/
      LoginForm.jsx
      RegisterForm.jsx
      Feed.jsx
      PostCard.jsx
      PostDetail.jsx
      UserProfile.jsx
    routes/
  tests/
  package.json
```

---

## 7. Additional practical notes

- Keep validation in both backend and frontend.
- Password and token secrets are env vars.
- Keep backend-first API; frontend is optional next step.
- For SQLite/Postgres compatibility, avoid database-specific functions in queries. Use ORM to handle most differences.
