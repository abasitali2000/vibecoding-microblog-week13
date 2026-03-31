# Microblogging App Requirements (MVP)

## 1. Functional Requirements

FR-01: The system SHALL allow users to register with a unique username (case-insensitive), unique email, and password.
- Acceptance: Given valid (unique) username/email/password, user account is created and user can log in with credentials.

FR-02: The system SHALL allow users to authenticate using email + password and receive a JWT token.
- Acceptance: Given valid credentials, system returns JWT and user can use it for authenticated endpoints.

FR-03: The system SHALL reject login attempts with invalid credentials and return 401 Unauthorized.
- Acceptance: Given incorrect password or missing account, login fails with proper error.

FR-04: The system SHALL maintain user profiles with fields: username (immutable), display name, bio (optional, ≤160 chars), email.
- Acceptance: Given an authenticated user, profile data can be fetched by username and shown.

FR-05: The system SHALL allow creation of posts with text content up to 280 characters.
- Acceptance: Given valid post text, post is persisted with author ID, timestamp, and post ID.

FR-06: The system SHALL reject post creation when content is empty or only whitespace, or >280 characters.
- Acceptance: Given invalid post text, response is 400 with validation error.

FR-07: The system SHALL support a global chronological feed, newest-first.
- Acceptance: Given requests to `/feed?page=N`, response returns paginated posts sorted by publish timestamp descending.

FR-08: The system SHALL allow authenticated users to like and unlike posts (including replies) and prevent liking own posts.
- Acceptance: Given authenticated user likes a post, like count increments; second like does not create duplicate; unlike decrements.

FR-09: The system SHALL support one-level replies: a reply references a top-level post but replies cannot target replies.
- Acceptance: Given reply to top-level post, reply is stored; attempts to reply to a reply fail with 400.

FR-10: The system SHALL not show replies separately in the global feed unless they are top-level posts (they are not).
- Acceptance: Feed API returns top-level posts; thread API returns post + replies.

FR-11: The system SHALL allow users to view any user’s profile and their posts sorted newest-first.
- Acceptance: Given `/users/:username/posts`, returns posts authored by that user.

FR-12: The system SHALL allow users to delete their own posts.
- Acceptance: Given authenticated author issues delete on own post, it is removed and replies cascade deleted.

FR-13: The system SHALL preserve referential integrity: when parent post is deleted, all one-level replies are deleted.
- Acceptance: Delete parent post and verify replies are also removed.

FR-14: The system SHALL expose REST routes with consistent naming and behavior.
- Acceptance: Documented routes exist and behave per contract.

FR-15: The system SHALL sanitize all user-generated text inputs against XSS.
- Acceptance: Given content with script tags, stored/returned text is escaped or sanitized.

## 2. Non-functional Requirements

NFR-01: The system SHALL use structured JSON logging for API requests, errors, auth events, and key actions.
NFR-02: The system SHALL hash passwords with bcrypt before persistence.
NFR-03: The system SHALL respond to authenticated read API calls in under 500ms on expected MVP load.
NFR-04: The system SHALL be buildable and runnable as a monolith.
NFR-05: The system SHALL use SQL database (SQLite for development; compatible with Postgres migration).
NFR-06: The system SHALL provide test coverage for critical flows: registration, auth, posts, replies, likes, delete cascade.
NFR-07: The system SHALL include basic API error handling format (status code + JSON message + details).

## 3. Acceptance Criteria

1. Registration
   - Given new user data (unique username/email), success flows.
   - Given duplicate username/email, fail 409 conflict.

2. Authentication
   - Valid credentials => JWT 200.
   - Invalid credentials => 401.
   - Missing credentials => 400.

3. Profile view
   - GET `/users/:username`: 200 + profile.
   - Unknown username: 404.

4. Posting
   - POST `/posts` with valid body => 201 + post.
   - Invalid length or whitespace => 400.
   - Input with HTML scripts is sanitized.

5. Global feed
   - GET `/feed?after=<cursor>&limit=...`: newest-first posts, stable pagination.
   - Includes top-level only.
   - Returns `nextCursor` when more exists.

6. Reply
   - POST `/posts/:id/replies` where id is top-level => 201.
   - Reply-to-reply => 400.
   - Reply on deleted post => 404.

7. Likes
   - POST `/posts/:id/like` for another user => 200 and 1 like.
   - Double-like => idempotent.
   - POST `/posts/:id/unlike` => decrements.
   - Like own post => 403.

8. Post deletion
   - DELETE `/posts/:id` as author => 204, replies removed.
   - DELETE as non-author => 403.

9. Profile posts listing
   - GET `/users/:username/posts` sorted desc.
   - 404 if user missing.

10. Security
   - bcrypt hashed passwords in DB.
   - JWT is required for mutation endpoints.
   - Post-auth endpoints 401 for missing/malformed token.

## 4. REST API Shape (MVP)

- POST `/register`
- POST `/login`
- GET `/users/:username`
- GET `/users/:username/posts`
- GET `/feed`
- POST `/posts`
- DELETE `/posts/:id`
- POST `/posts/:id/replies`
- GET `/posts/:id` (detail + replies)
- POST `/posts/:id/like`
- POST `/posts/:id/unlike`

## 5. Assumptions

- Single-tenant app, no multi-org.
- Profile username immutability.
- Posts and replies are plain text with no markdown.
- No DMs, no followers, no retweets.
- No rate limits, no account lockouts, no password reset.
- Public read-only feed.
- Under 1k users, small scale.
- Structured logging without metric SLO enforcement for MVP.
