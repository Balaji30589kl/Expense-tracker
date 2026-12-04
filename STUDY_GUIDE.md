# Expense Tracker — Study Guide

> **What this file is.** A companion to [DOCUMENTATION.md](DOCUMENTATION.md), built for learning the project and preparing for interviews.
> - **This guide** answers: *What is each technology? Why does each folder and file exist? Which file do I open to answer a given question? What does each term mean?*
> - **DOCUMENTATION.md** answers: *How exactly does each part work, what was fixed, and why?* It goes deeper, and this guide links to its sections (written as "→ DOC §N").
>
> Suggested use: read this guide first, top to bottom, to build the mental map. Then read DOCUMENTATION.md for depth. When an interviewer asks something, use [§10 "Which file answers which question"](#10-which-file-answers-which-question) to find the code.

---

## Table of Contents

1. [The project in one minute](#1-the-project-in-one-minute)
2. [The big picture (architecture)](#2-the-big-picture-architecture)
3. [Folder by folder: why each one exists](#3-folder-by-folder-why-each-one-exists)
4. [File by file: what it does and when to open it](#4-file-by-file-what-it-does-and-when-to-open-it)
5. [Tech stack: every technology, what it is and how this project uses it](#5-tech-stack-every-technology-what-it-is-and-how-this-project-uses-it)
6. [Request journeys traced through the files](#6-request-journeys-traced-through-the-files)
7. [Data model at a glance](#7-data-model-at-a-glance)
8. [Security map: threat → defence → file](#8-security-map-threat--defence--file)
9. [Testing, CI and deployment](#9-testing-ci-and-deployment)
10. [Which file answers which question](#10-which-file-answers-which-question)
11. [Dictionary: every term defined](#11-dictionary-every-term-defined)
12. [Study plan and self-test](#12-study-plan-and-self-test)

---

## 1. The project in one minute

**What it does.** A personal finance web app.
- A user signs up, signs in, and records transactions. Each transaction is Income or Expense and has a description, amount, category and date.
- The dashboard shows all-time totals, monthly charts, and a searchable, filterable, paginated list.
- Users can edit, delete and export to CSV, switch to dark mode, and reset a forgotten password by email.

**How it's built.** It's a **MERN-style** app:

| Letter | Technology | Part of the app |
|---|---|---|
| **M** | MongoDB | Database |
| **E** | Express | Backend web framework |
| **R** | React, via Next.js | Frontend |
| **N** | Node.js | Server runtime |

The frontend and backend are **two separate apps in one repository** (a *monorepo*). They talk over HTTP using JSON.

**What makes it interview-worthy:**
- Real security: bcrypt, httpOnly cookies, refresh-token rotation with theft detection, NoSQL-injection defence, rate limiting.
- Correctness: server-side pagination, money stored in integer paise, time-zone-aware charts.
- Automatic data migrations.
- **80 automated tests**: 43 API + 37 browser.
- CI on GitHub Actions, and a live deployment on Render + MongoDB Atlas.

---

## 2. The big picture (architecture)

```
                         ┌───────────────────────────── BROWSER ─────────────────────────────┐
  User clicks/types ───► │  React components (client/src/app/components/*.jsx)               │
                         │        │ read/write state                                         │
                         │        ▼                                                          │
                         │  Contexts = global state (client/src/app/Context/*.js)            │
                         │        │ call the API                                             │
                         │        ▼                                                          │
                         │  Axios client (client/src/app/lib/api.js)  ── cookies sent ──┐    │
                         └──────────────────────────────────────────────────────────────┼────┘
                                                                     HTTPS + JSON       │
                         ┌───────────────────────────── SERVER (Express) ───────────────▼────┐
                         │  app.js: helmet → cors → json parser → cookie parser → logger     │
                         │  Routes/*.js        which URL goes to which function              │
                         │  middleware/        requireAuth (who are you?)                    │
                         │  Controllers/*.js   the logic for each endpoint                   │
                         │  utils/validators   check every input                             │
                         │  services/          session (token) management                    │
                         │  Model/*.js         Mongoose schemas = shape of the data          │
                         │  errorHandler       every error → { "error": "..." }              │
                         └──────────────────────────────┬────────────────────────────────────┘
                                                        ▼
                         ┌──────────────────────── MongoDB (Atlas) ─────────────────────────┐
                         │  etrackerauths (users) · expenses (transactions) · refreshtokens │
                         └──────────────────────────────────────────────────────────────────┘
```

**Architecture in words:**

1. **3-tier client–server.**
   - Presentation tier: Next.js in the browser.
   - Application tier: the Express API.
   - Data tier: MongoDB.

   Each tier can be deployed and scaled on its own. In production it runs as two Render services plus an Atlas cluster.
2. **Layered backend:** Routes → Middleware → Controllers → Validators/Services → Models. Each layer has *one* job, so a change touches one place. (→ DOC §5.3)
3. **REST API:** resources are nouns (`/api/transactions`) and HTTP verbs are actions (GET read, POST create, PATCH update, DELETE remove). (→ DOC §9)
4. **The server is the single source of truth.**
   - Sorting, filtering, pagination, totals and charts are computed by the database.
   - The client only displays results and asks again after every change. This is the "re-fetch" pattern.
5. **Stateless access + stateful refresh.**
   - Most requests are checked by verifying a signature, with no database lookup.
   - Sessions can still be revoked at refresh time. (→ DOC §22.1)

---

## 3. Folder by folder: why each one exists

### Repository root

| Path | Why it exists | What it serves |
|---|---|---|
| `/` (root) | Holds both apps plus shared project files | Monorepo: one place for code, docs, CI and history |
| [.github/workflows/](.github/workflows/) | GitHub runs any workflow file in this exact folder | CI: tests run automatically on every PR and on every push to `main` |
| [server/](server/) | The backend is a separate Node app with its own dependencies | The REST API and all business logic |
| [client/](client/) | The frontend is a separate Next.js app with its own dependencies | Everything the user sees |
| [e2e/](e2e/) | Browser tests need their own tool (Playwright) and test both apps together, so they belong to neither | End-to-end tests |
| [README.md](README.md) | GitHub shows it on the repo's front page | Quick overview and setup |
| [DOCUMENTATION.md](DOCUMENTATION.md) | Master technical document | Deep explanations, fix logs, Q&A |
| [STUDY_GUIDE.md](STUDY_GUIDE.md) | This file | Map, definitions and study plan |
| [.gitignore](.gitignore) | Tells Git what **never** to commit | Keeps out `node_modules`, build output, `.env` secrets and test output |

**Why separate `server/` and `client/` instead of one app?**
- Each has a different runtime role (an API server vs a website).
- Each has different dependencies, and each deploys to its own service.
- Each can be scaled or replaced independently, e.g. a mobile app could reuse the same API.

### Backend: `server/`

| Folder | Why it was created | Purpose it serves |
|---|---|---|
| [server/config/](server/config/) | Configuration was scattered in v1 | **One** place that reads environment variables, sets defaults, validates them, and connects to the database |
| [server/Routes/](server/Routes/) | Separates *"which URL"* from *"what logic"* | Maps HTTP method + path → controller function, and attaches route-level middleware (auth, rate limits) |
| [server/middleware/](server/middleware/) | Cross-cutting logic needed by many routes | `requireAuth` (identify the user) and the central `errorHandler` |
| [server/Controllers/](server/Controllers/) | The logic for each endpoint | Read the request → validate → query the DB → send the response |
| [server/Model/](server/Model/) | Mongoose needs schemas; data rules live with the data | Shapes, validation rules, indexes, and the category list |
| [server/services/](server/services/) | Session logic is too large for a controller and is reused by several handlers | Token creation, rotation, theft detection, revocation |
| [server/utils/](server/utils/) | Small reusable helpers with no Express or DB knowledge | Validation, errors, async wrapper, CSV builder, mailer |
| [server/migrations/](server/migrations/) | Existing production data had to change shape (rupees → paise, etc.) | Idempotent data upgrades that run on every startup |
| [server/scripts/](server/scripts/) | The e2e tests need a real API with fake, seeded data | Starts the API on a throwaway in-memory MongoDB |
| [server/tests/](server/tests/) | Automated proof that the API works | 43 integration tests |

**Why `app.js` and `index.js` are separate files:**
- `app.js` *builds* the Express app.
- `index.js` *runs* it: it connects to the database and listens on a port.

Tests import `app.js` directly and give it an in-memory database, so no real server or real database is needed. This is the **app factory pattern**.

### Frontend: `client/`

| Folder | Why it was created | Purpose it serves |
|---|---|---|
| [client/src/app/](client/src/app/) | Next.js **App Router** convention: folders inside `app/` become URLs | `page.js` = `/`, `reset-password/page.js` = `/reset-password` |
| [client/src/app/reset-password/](client/src/app/reset-password/) | The emailed reset link needs its own URL | Page that lets the user pick a new password |
| [client/src/app/Context/](client/src/app/Context/) | State needed by many components (who is signed in, which transactions are loaded) | Global state with React Context + `useReducer` |
| [client/src/app/components/](client/src/app/components/) | UI broken into reusable pieces | Every visible part of the app, plus its CSS |
| [client/src/app/components/Auth/](client/src/app/components/Auth/) | The sign-in / sign-up / forgot / reset screens belong together | All authentication screens and their styles |
| [client/src/app/lib/](client/src/app/lib/) | Non-UI helpers shared by many components | The configured HTTP client and the formatting helpers |

### End-to-end: `e2e/`

| Path | Purpose |
|---|---|
| [e2e/playwright.config.js](e2e/playwright.config.js) | Starts both servers (API on port 8100, built website on port 3100) and configures the browser |
| [e2e/tests/](e2e/tests/) | The test files (`*.spec.js`) and shared helpers |

---

## 4. File by file: what it does and when to open it

### Backend

| File | What it does | Open it when asked about… |
|---|---|---|
| [server/index.js](server/index.js) | Entry point: load `.env` → validate config → connect DB → run migrations → listen → graceful shutdown | Startup order, "fail fast", graceful shutdown |
| [server/app.js](server/app.js) | Builds the Express app: middleware order, routes, `/api/health`, `/api/meta` | Middleware order, CORS, security headers, body size limit |
| [server/config/config.js](server/config/config.js) | Every environment variable, with defaults and `assertValid()` | Configuration, 12-Factor, token lifetimes, cookie settings, why the Render deploy failed without `JWT_SECRET` |
| [server/config/db.js](server/config/db.js) | Connects to MongoDB; sets `sanitizeFilter` and `strictQuery` | NoSQL-injection defence (layer 2), DB connection handling |
| [server/Routes/AuthRoute.js](server/Routes/AuthRoute.js) | `/api/auth/*` routes and the two rate limiters | Rate limiting, which auth endpoints exist |
| [server/Routes/TransactionRoute.js](server/Routes/TransactionRoute.js) | `/api/transactions/*` routes, all behind `requireAuth` | REST design, why `/summary` is declared before `/:id` |
| [server/middleware/requireAuth.js](server/middleware/requireAuth.js) | Verifies the access-token cookie → sets `req.userId` | How a request is authenticated, JWT verification, algorithm pinning |
| [server/middleware/errorHandler.js](server/middleware/errorHandler.js) | Converts every error into `{ error }` with the correct status code | Error handling, status codes, never leaking stack traces |
| [server/Controllers/AuthController.js](server/Controllers/AuthController.js) | Sign up, sign in (with legacy password upgrade), refresh, me, sign out, forgot/reset password | bcrypt, timing attacks, user enumeration, password reset |
| [server/Controllers/TransactionController.js](server/Controllers/TransactionController.js) | List (filters + pagination), summary, stats, CSV export, create, update, delete | Pagination, aggregation, search, charts data, authorisation scoping |
| [server/services/sessionService.js](server/services/sessionService.js) | Issue access + refresh tokens, rotate, detect reuse, revoke | **Refresh tokens**: the deepest security topic in the project |
| [server/Model/UserModel.js](server/Model/UserModel.js) | User schema: case-insensitive unique email, hidden password, reset-token fields | Unique index with collation, `select: false` |
| [server/Model/TransactionModel.js](server/Model/TransactionModel.js) | Transaction schema: `amountPaise`, `category` validator, `occurredAt`, indexes, `toApi()` | Data modelling, indexes, paise, response shaping |
| [server/Model/RefreshTokenModel.js](server/Model/RefreshTokenModel.js) | Stored refresh tokens (hash only), family, TTL index | Token storage, TTL indexes |
| [server/Model/categories.js](server/Model/categories.js) | The one list of types and categories per type | Single source of truth |
| [server/utils/validators.js](server/utils/validators.js) | Type-checks and whitelists every input; converts rupees → paise | Input validation, mass assignment, NoSQL injection (layer 1) |
| [server/utils/HttpError.js](server/utils/HttpError.js) | An `Error` that carries an HTTP status | How controllers signal 400/401/404/409 |
| [server/utils/asyncHandler.js](server/utils/asyncHandler.js) | Forwards errors from async handlers to Express | Why Express 4 crashes or hangs on async errors without it |
| [server/utils/csv.js](server/utils/csv.js) | Builds safe CSV (quoting, formula-injection guard, BOM) | CSV injection |
| [server/utils/mailer.js](server/utils/mailer.js) | Sends email via SMTP, logs it in development, collects it in tests | Email sending, environment-specific behaviour |
| [server/migrations/index.js](server/migrations/index.js) | Upgrades old documents on startup (idempotent) | Migrations, the "26 documents updated" story from the real deploy |
| [server/scripts/e2e-server.js](server/scripts/e2e-server.js) | API + in-memory MongoDB + seeded legacy user, for e2e | How the e2e environment is built |
| [server/tests/*.test.js](server/tests/) | 43 integration tests (see §9) | "How did you test X?" |
| [server/.env.example](server/.env.example) | Template listing every variable (no real secrets) | Onboarding, which settings exist |
| [server/package.json](server/package.json) | Dependencies and scripts (`start`, `dev`, `test`); `engines` | Which libraries are used; how to run |

### Frontend

| File | What it does | Open it when asked about… |
|---|---|---|
| [client/src/app/layout.js](client/src/app/layout.js) | Root HTML layout (Server Component): font, global CSS, metadata, **pre-paint theme script** | Server Components, dark mode without a flash |
| [client/src/app/page.js](client/src/app/page.js) | The `/` page: wraps the app in the two providers and renders `<Main/>` | Provider tree, Server vs Client Components |
| [client/src/app/reset-password/page.js](client/src/app/reset-password/page.js) | The `/reset-password` page; awaits `searchParams` (a Promise in Next 15+) | App Router routing, Next 16 changes |
| [client/src/app/Context/AuthContext.js](client/src/app/Context/AuthContext.js) | Who is signed in: `loading` / `authenticated` / `unauthenticated`; sign in/up/out | Auth state, restoring the session after reload, reducers |
| [client/src/app/Context/ExpenseContext.js](client/src/app/Context/ExpenseContext.js) | Filters, page, list, totals, stats, categories; create/update/delete/export | State management, `reloadKey` re-fetch, race-condition `ignore` flag |
| [client/src/app/lib/api.js](client/src/app/lib/api.js) | Axios instance; **refresh-on-401 interceptor** (single-flight); error messages; file download | Silent token refresh, central error handling |
| [client/src/app/lib/format.js](client/src/app/lib/format.js) | ₹ formatting, dates, months, local-day helpers | Intl API, time-zone pitfalls |
| [client/src/app/components/Main.jsx](client/src/app/components/Main.jsx) | Auth gate: spinner → Sign-in screens → Dashboard | Conditional rendering by state |
| [client/src/app/components/Expense.jsx](client/src/app/components/Expense.jsx) | Dashboard container; holds "which transaction is being edited" | Lifting state up |
| [client/src/app/components/Navigation.jsx](client/src/app/components/Navigation.jsx) | Type filter buttons, username, theme toggle, sign out | Accessibility (`aria-pressed`) |
| [client/src/app/components/ExpenseForm.jsx](client/src/app/components/ExpenseForm.jsx) | Add/edit form: description, amount, type, category, date | Controlled inputs, reset with `key`, date/time-zone handling |
| [client/src/app/components/TransactionList.jsx](client/src/app/components/TransactionList.jsx) | Totals cards, charts, filters, rows, pagination, one delete modal | Composition, rendering server data |
| [client/src/app/components/TransactionItems.jsx](client/src/app/components/TransactionItems.jsx) | One row (presentational only) | Presentational vs container components |
| [client/src/app/components/FilterBar.jsx](client/src/app/components/FilterBar.jsx) | Search (debounced), category, date range, result count, Export CSV | Debouncing, file download |
| [client/src/app/components/Charts.jsx](client/src/app/components/Charts.jsx) | Hand-drawn SVG charts, tooltip, legend, table view | Data visualisation, accessibility, `ResizeObserver` |
| [client/src/app/components/Modal.jsx](client/src/app/components/Modal.jsx) | Accessible dialog rendered through a **portal** | Portals, focus, Escape key |
| [client/src/app/components/ThemeToggle.jsx](client/src/app/components/ThemeToggle.jsx) | Dark/light switch using `useSyncExternalStore` | Hydration-safe external state |
| [client/src/app/components/Auth/*.jsx](client/src/app/components/Auth/) | Sign In, Sign Up, Forgot Password, Reset Password screens | Forms, error display, the reset flow |
| [client/src/app/theme.css](client/src/app/theme.css) | Design tokens (CSS variables) + dark-mode overrides | Theming, CSS custom properties |
| `components/*.css` | Component styles (Style, Transaction, Modal, Charts, Auth) | CSS scoping fixes (→ DOC §10.6) |
| [client/eslint.config.mjs](client/eslint.config.mjs) | ESLint 9 flat config (Next.js core-web-vitals rules) | Code quality |
| [client/next.config.mjs](client/next.config.mjs) | Next.js config (empty: defaults are fine) | — |
| [client/jsconfig.json](client/jsconfig.json) | Path alias `@/*` → `src/*` for editors and Next | Import aliases |
| [client/.env.example](client/.env.example) | `NEXT_PUBLIC_API_BASE_URL` template | Why `NEXT_PUBLIC_` values are public and fixed at build time |

### Tests and CI

| File | What it does |
|---|---|
| [server/tests/helpers.js](server/tests/helpers.js) | Starts an in-memory MongoDB per test file; signed-in test agents; cookie reader |
| [server/tests/api.test.js](server/tests/api.test.js) | 19 core tests: health, errors, auth, injection, isolation, pagination, CRUD |
| [server/tests/session.test.js](server/tests/session.test.js) | 10 tests: refresh rotation, reuse detection, grace window, password reset |
| [server/tests/features.test.js](server/tests/features.test.js) | 12 tests: categories, dates, paise, search, stats, CSV, migrations, meta |
| [server/tests/rateLimit.test.js](server/tests/rateLimit.test.js) | 2 tests: login limiter, reset-email limiter |
| [e2e/tests/core.spec.js](e2e/tests/core.spec.js) | 30 serial browser steps: one user's full journey |
| [e2e/tests/features.spec.js](e2e/tests/features.spec.js) | 7 feature tests: categories, filters, CSV, charts, dark mode, password reset |
| [e2e/tests/helpers.js](e2e/tests/helpers.js) | Browser helpers: sign up, add transaction, read the dev email file |
| [.github/workflows/ci.yml](.github/workflows/ci.yml) | 3 CI jobs: server tests → client lint+build → e2e |

---

## 5. Tech stack: every technology, what it is and how this project uses it

Format: **what it is** → **how it's used here (file)** → **why this choice** → **alternative you can name**.

### 5.1 Languages and runtime

| Tech | What it is | Used here | Why / alternative |
|---|---|---|---|
| **JavaScript (ES2022+)** | The language of the web | Everything (no TypeScript) | One language end to end. *Alternative:* TypeScript adds static types; a sensible next step for larger teams. |
| **Node.js** (v20+, CI on 22) | A runtime that runs JavaScript outside the browser, event-driven and non-blocking | Runs the API, the tests and the build tools | Great for I/O-heavy APIs (waiting on the DB/network). *Alternatives:* Python/Django, Java/Spring. |
| **npm** | Node's package manager | `package.json` + `package-lock.json` in each app; `npm ci` in CI | The lockfile guarantees identical versions everywhere. |

### 5.2 Frontend

| Tech | What it is | Used here | Why / alternative |
|---|---|---|---|
| **React 19** | A library for building UIs from components that re-render when state changes | Every screen | Component model, huge ecosystem. *Alternatives:* Vue, Svelte, Angular. |
| **Next.js 16 (App Router)** | A React framework: file-based routing, server rendering, bundling, fonts | `client/src/app/` (`layout.js`, `page.js`, `reset-password/page.js`) | Zero-config build, Server Components, `next/font`. *Alternative:* Vite + React Router. |
| **Turbopack** | Next.js's bundler (default in 16) | `npm run dev` / `build` | Fast builds; replaced webpack as the default. |
| **React Hooks** | Functions that give components state and side effects | `useState`, `useReducer`, `useEffect`, `useContext`, `useCallback`, `useMemo`, `useRef`, `useSyncExternalStore` | See the dictionary (§11). |
| **Context API + `useReducer`** | Built-in global state (Context) with Redux-style pure updates (reducer) | [AuthContext.js](client/src/app/Context/AuthContext.js), [ExpenseContext.js](client/src/app/Context/ExpenseContext.js) | Two small slices didn't justify a library. *Alternatives:* Redux Toolkit, Zustand, TanStack Query. |
| **Axios** | HTTP client library | [lib/api.js](client/src/app/lib/api.js) | Instance config + **interceptors** (used for silent refresh). *Alternative:* `fetch` with a wrapper. |
| **Bootstrap 5 + Bootstrap Icons** | CSS framework + icon font | Imported in [layout.js](client/src/app/layout.js); classes like `btn`, `form-control` | Fast consistent UI; `data-bs-theme` gives dark variants. *Alternative:* Tailwind CSS. |
| **CSS custom properties** | Variables in CSS (`--surface`) | [theme.css](client/src/app/theme.css) | Switch themes by changing variables on `<html data-theme>`. |
| **SVG** | Vector graphics built into the browser | [Charts.jsx](client/src/app/components/Charts.jsx) | Charts without a chart library. *Alternatives:* Recharts, Chart.js, D3. |
| **Intl API** | The browser's built-in formatting | [lib/format.js](client/src/app/lib/format.js): `₹1,00,000.00`, dates, compact `₹1.2L` | Correct Indian grouping with no library. |
| **ESLint 9** | Static code checker | [eslint.config.mjs](client/eslint.config.mjs); runs in CI | Catches bugs and hook mistakes before running. |

### 5.3 Backend

| Tech | What it is | Used here | Why / alternative |
|---|---|---|---|
| **Express 4** | Minimal web framework for Node: routing + middleware | [app.js](server/app.js), [Routes/](server/Routes/) | Simple, standard, easy to layer. *Alternatives:* Fastify, NestJS, Koa. |
| **MongoDB** | A document (NoSQL) database storing JSON-like documents | Users, transactions, refresh tokens | Flexible schema, natural JSON fit, aggregation pipeline. *Alternative:* PostgreSQL (relational). |
| **MongoDB Atlas** | MongoDB's cloud hosting | Production database (free M0 cluster) | Managed backups, no server to run. |
| **Mongoose 8** | ODM: schemas, validation, models on top of MongoDB | [Model/](server/Model/) | Schema rules, indexes, casting, `trusted()`. *Alternative:* the native MongoDB driver, Prisma. |
| **bcryptjs** | Password hashing (slow, salted) | [AuthController.js](server/Controllers/AuthController.js) | Pure JS, so it installs anywhere. *Alternatives:* native `bcrypt`, Argon2. |
| **jsonwebtoken** | Create and verify JWTs | [sessionService.js](server/services/sessionService.js), [requireAuth.js](server/middleware/requireAuth.js) | Stateless access tokens. |
| **cookie-parser** | Reads cookies into `req.cookies` | [app.js](server/app.js) | Tokens live in httpOnly cookies. |
| **cors** | Sends CORS headers so the browser allows the frontend's origin | [app.js](server/app.js) | Frontend and API are on different origins. |
| **helmet** | Sets security-related HTTP headers | [app.js](server/app.js) | One line for a dozen protections. |
| **express-rate-limit** | Limits requests per IP | [AuthRoute.js](server/Routes/AuthRoute.js) | Brute-force and email-flood protection. *Scale-out:* Redis store. |
| **morgan** | HTTP request logger | [app.js](server/app.js) | Observability in the Render logs. |
| **dotenv** | Loads `server/.env` into `process.env` | [index.js](server/index.js) | Secrets stay out of code. |
| **nodemailer** | Sends email over SMTP | [mailer.js](server/utils/mailer.js) | Provider-agnostic (Gmail, Brevo, SES…). |
| **crypto** (built into Node) | Random bytes, SHA-256, constant-time compare | Tokens, hashes, legacy password check | No dependency needed. |

### 5.4 Testing, quality and delivery

| Tech | What it is | Used here |
|---|---|---|
| **node:test** | Node's built-in test runner | `npm test` in `server/` |
| **supertest** | Sends HTTP requests to an Express app inside tests | All `server/tests/*.test.js` |
| **mongodb-memory-server** | Starts a real MongoDB in memory for tests | [tests/helpers.js](server/tests/helpers.js), [e2e-server.js](server/scripts/e2e-server.js) |
| **Playwright** | Automates real browsers (Chromium) | [e2e/](e2e/) |
| **nodemon** | Restarts the server when files change (dev only) | `npm run dev` |
| **Git / GitHub** | Version control / hosting, pull requests | Branch → PR → CI → merge workflow |
| **GitHub Actions** | CI service that runs workflows on GitHub's machines | [ci.yml](.github/workflows/ci.yml) |
| **Render** | Cloud hosting for web services | Backend and frontend services (auto-deploy from `main`) |

---

## 6. Request journeys traced through the files

Learn these five. If you can narrate them file by file, you understand the project.

### 6.1 Sign in
```
SignIn.jsx (form submit)
 → AuthContext.signIn() → api.post("/auth/signin")                     client/src/app/lib/api.js
 → app.js middleware chain → AuthRoute.js (authLimiter)               server/Routes/AuthRoute.js
 → AuthController.signIn                                              server/Controllers/AuthController.js
     validateSignIn (types!) → User.findOne({Email}).collation(ci) → bcrypt.compare
     (legacy plaintext? compare in constant time, then re-hash and save)
 → sessionService.startSession: sign 15-min JWT + create refresh token (store SHA-256 hash)
 → Set-Cookie et_session (Path=/) + et_refresh (Path=/api/auth), both httpOnly
 → AuthContext dispatch SIGNED_IN → Main.jsx shows <Expense/>
```
→ DOC §12.1, §22.1

### 6.2 Load the dashboard
```
ExpenseContext effects fire:
  GET /api/transactions?page=1&limit=5   → TransactionController.list  (count + sort + skip + limit)
  GET /api/transactions/summary          → aggregate $group by type, $sum amountPaise
  GET /api/transactions/stats?tz=…       → aggregate $group by month (user's time zone) + by category
  GET /api/meta                          → types + categories
Each response → reducer action → components re-render
```

### 6.3 Add a transaction
```
ExpenseForm validates → createTransaction(payload)               ExpenseContext.js
 → POST /api/transactions → requireAuth (req.userId from JWT)    middleware/requireAuth.js
 → validateTransaction: whitelist + rupees→paise + category/type check   utils/validators.js
 → Transaction.create({...data, userId: req.userId})             Model/TransactionModel.js
 → 201 toApi(doc) → client dispatch RELOAD → list + totals + charts re-fetched
```

### 6.4 Access token expires (every 15 minutes)
```
any request → 401 → api.js interceptor
 → one shared POST /api/auth/refresh (single-flight)
 → sessionService.rotateRefreshToken: find hash → valid? issue new pair, mark old consumed
                                      reused?  revoke the whole family → 401
 → interceptor retries the original request → user notices nothing
 → if refresh fails → SESSION_EXPIRED → sign-in screen with a notice
```
→ DOC §22.1

### 6.5 Forgot / reset password
```
ForgotPassword.jsx → POST /forgot-password → same reply always; if the user exists:
   token = random 32 bytes; store sha256 + 30-min expiry; email link (not awaited)
Email link → /reset-password?token=… (reset-password/page.js → ResetPassword.jsx)
 → POST /reset-password → find by sha256(token) & not expired → set new bcrypt hash + clear token (one update)
 → revokeAllSessions → every device signed out
```
→ DOC §22.7

---

## 7. Data model at a glance

```
etrackerauths (User)                 expenses (Transaction)                 refreshtokens
──────────────────────               ───────────────────────                ─────────────
_id                                  _id                                    _id
Username                             userId ──► User._id (String)           userId
Email  (unique, case-insensitive)    description (≤100)                     tokenHash (unique, SHA-256)
Password (bcrypt, select:false)      amountPaise (integer)                  family (one per sign-in)
passwordResetHash / Expires          type: Income | Expense                 expiresAt (TTL index)
createdAt / updatedAt                category (valid for type)              revokedAt / replacedByHash
                                     occurredAt (when it happened)
                                     createdAt / updatedAt
```
- **One user → many transactions**, linked by *reference* (`userId`), not embedded. The list is unbounded, paginated and edited one row at a time. (→ DOC §8.5)
- **Indexes** match the queries: `{userId, occurredAt, _id}`, `{userId, type, occurredAt}` and `{userId, category, occurredAt}`. (→ DOC §8.4)
- **The API speaks rupees; the DB stores paise.** `toApi()` converts on the way out, and the validators convert on the way in.

---

## 8. Security map: threat → defence → file

| Threat (definition) | Defence | File |
|---|---|---|
| **Password leak**: a stolen DB reveals passwords | bcrypt hashing (12 rounds), `select:false` | AuthController.js, UserModel.js |
| **IDOR**: accessing another user's data by changing an id | Identity only from the verified token; every query includes `userId: req.userId`; others' ids → 404 | requireAuth.js, TransactionController.js |
| **NoSQL injection**: sending `{ "$ne": null }` instead of a string | Type validation (layer 1) + `sanitizeFilter` (layer 2) + the password is never queried | validators.js, db.js |
| **Mass assignment**: sending extra fields like `userId` | Whitelist of allowed fields | validators.js |
| **XSS token theft**: injected script reads the token | Tokens only in **httpOnly** cookies; nothing in localStorage | sessionService.js |
| **CSRF**: another site triggers requests with your cookies | `SameSite` cookies, CORS allow-list, JSON bodies (force a preflight) | sessionService.js, app.js |
| **Stolen refresh token** | Rotation + family revocation on reuse; hashed storage; path-scoped cookie | sessionService.js |
| **Brute-force login** | 20 failed attempts per 15 min per IP | AuthRoute.js |
| **Email flooding** via forgot-password | 5 requests per hour per IP | AuthRoute.js |
| **User enumeration**: discovering which emails exist | Same message and similar timing (dummy bcrypt) for unknown email vs wrong password; same reset response | AuthController.js |
| **Algorithm confusion** (JWT) | `algorithms: ["HS256"]` pinned | requireAuth.js |
| **Huge payloads** | `express.json({ limit: "10kb" })` | app.js |
| **ReDoS / regex injection** in search | User text is regex-escaped | TransactionController.js |
| **CSV formula injection** | Cells starting with `= + - @` are prefixed with `'` | csv.js |
| **Missing security headers** | helmet | app.js |
| **Weak or missing secrets** | `assertValid()` refuses to start | config.js |

---

## 9. Testing, CI and deployment

### Test pyramid in this project
```
            ┌──────────────┐   37 E2E (Playwright): real browser + real API + built website
            │     E2E      │   slow, closest to the real user
         ┌──┴──────────────┴──┐
         │  Integration (API) │   43 tests: real Express app + real (in-memory) MongoDB
         └────────────────────┘   fast, cover every rule and security fix
```
There are no isolated unit tests with mocks. Integration tests against a real database engine give more confidence for an API like this one.

### CI ([ci.yml](.github/workflows/ci.yml))
On every PR and every push to `main`, GitHub starts a fresh Ubuntu machine and runs:
1. **Server tests**: `npm ci` → `npm test` → `npm audit`.
2. **Client lint & build**: ESLint → production build → `npm audit`.
3. **E2E**: Playwright, only if 1 and 2 pass.

Green = safe to merge. (→ DOC §22.11)

### Deployment (live)

| Piece | Where | Key settings |
|---|---|---|
| Database | MongoDB Atlas (free M0) | Network access `0.0.0.0/0`; user + password in `MONGO_URL` |
| Backend | Render web service, root `server/` | `MONGO_URL`, `JWT_SECRET`, `NODE_ENV=production`, `FRONTEND_URL`, `APP_URL`, `COOKIE_SAMESITE=none`, `TRUST_PROXY=true` |
| Frontend | Render web service, root `client/` | `NEXT_PUBLIC_API_BASE_URL` = backend URL (baked in at build time) |

**Real deployment story** (a good interview answer):
- **First failure:** after merging, the Render deploy failed because the new code refused to start without `JWT_SECRET`. That's *fail-fast* config doing its job.
- **Second failure:** the old database address no longer existed (DNS `ENOTFOUND`). The old code had silently ignored DB errors; the new code exits instead.
- **After fixing both:** the startup migrations upgraded **26 existing transactions** to paise, dates and categories automatically.

**Why `COOKIE_SAMESITE=none` in production:** `onrender.com` is a *public suffix*, so `frontend.onrender.com` and `backend.onrender.com` count as **different sites**. Cross-site cookies need `SameSite=None; Secure`.

---

## 10. Which file answers which question

| If they ask… | Open | Key idea |
|---|---|---|
| "Walk me through the architecture" | §2 here, [app.js](server/app.js), [page.js](client/src/app/page.js) | 3 tiers, layered backend, server as source of truth |
| "How does login work?" | [AuthController.js](server/Controllers/AuthController.js), [sessionService.js](server/services/sessionService.js) | bcrypt + JWT + refresh token in httpOnly cookies |
| "How do you know who is making a request?" | [requireAuth.js](server/middleware/requireAuth.js) | Verify the cookie JWT → `req.userId` |
| "How do you stop users seeing others' data?" | [TransactionController.js](server/Controllers/TransactionController.js) | Every query filtered by `userId` from the token |
| "What happens when the token expires?" | [lib/api.js](client/src/app/lib/api.js), [sessionService.js](server/services/sessionService.js) | Interceptor → single refresh → retry |
| "What if a refresh token is stolen?" | [sessionService.js](server/services/sessionService.js) `rotateRefreshToken` | Reuse detection revokes the family |
| "How do you validate input?" | [validators.js](server/utils/validators.js) | Type checks + whitelist |
| "How are errors handled?" | [errorHandler.js](server/middleware/errorHandler.js), [asyncHandler.js](server/utils/asyncHandler.js), [HttpError.js](server/utils/HttpError.js) | One central handler, uniform `{ error }` |
| "How does pagination work?" | `list` in [TransactionController.js](server/Controllers/TransactionController.js) | count → sort → skip → limit, page clamping |
| "How are totals/charts computed?" | `summary`, `stats` in [TransactionController.js](server/Controllers/TransactionController.js) | MongoDB aggregation `$group` |
| "Why store paise?" | [TransactionModel.js](server/Model/TransactionModel.js), [validators.js](server/utils/validators.js) | Integers are exact; floats drift |
| "How did you change existing data safely?" | [migrations/index.js](server/migrations/index.js) | Idempotent pipeline updates on startup |
| "How is global state managed?" | [ExpenseContext.js](client/src/app/Context/ExpenseContext.js) | Context + reducer + `reloadKey` re-fetch |
| "How do you avoid race conditions in fetching?" | [ExpenseContext.js](client/src/app/Context/ExpenseContext.js) effects | `ignore` flag in effect cleanup |
| "Server vs Client Components?" | [layout.js](client/src/app/layout.js), [page.js](client/src/app/page.js), any `"use client"` file | Server for static shell, Client for interactivity |
| "How does dark mode avoid flashing?" | [layout.js](client/src/app/layout.js), [ThemeToggle.jsx](client/src/app/components/ThemeToggle.jsx) | Inline script before paint + `useSyncExternalStore` |
| "How does search work safely?" | `buildFilter` in [TransactionController.js](server/Controllers/TransactionController.js), [FilterBar.jsx](client/src/app/components/FilterBar.jsx) | Escaped regex; debounced input |
| "How does the reset password flow work?" | [AuthController.js](server/Controllers/AuthController.js), [ResetPassword.jsx](client/src/app/components/Auth/ResetPassword.jsx) | Hashed single-use token, same response, revoke sessions |
| "How did you test it?" | [server/tests/](server/tests/), [e2e/tests/](e2e/tests/) | 43 API + 37 browser tests |
| "What is your CI?" | [ci.yml](.github/workflows/ci.yml) | 3 jobs on every PR |
| "How is it configured/deployed?" | [config.js](server/config/config.js), [.env.example](server/.env.example), §9 here | Env vars, fail fast, Render + Atlas |
| "What would you improve?" | DOC §15 | Budgets, active sessions, CSRF tokens, Redis rate limit |

---

## 11. Dictionary: every term defined

Each entry gives the definition, then **"Here:"** where it appears in this project.

**Aggregation pipeline**: a MongoDB query made of stages (`$match` → `$group` → `$sort`) that transforms documents inside the database. *Here:* totals and charts in `TransactionController.js`.

**API (Application Programming Interface)**: a defined way for programs to talk to each other. *Here:* the backend's HTTP endpoints under `/api`.

**App factory**: a function that builds and returns an app without starting it. *Here:* `createApp()` in `app.js`, so tests can use it.

**App Router**: Next.js routing where folders in `app/` become URLs and `page.js` is the page. *Here:* `/` and `/reset-password`.

**Authentication vs Authorisation**: authentication = *who are you?* (login, `requireAuth`). Authorisation = *what may you access?* (`userId` scoping).

**bcrypt**: a deliberately slow, salted password-hashing algorithm; the "cost" (12) doubles the work per +1. *Here:* passwords.

**BOM (Byte Order Mark)**: an invisible character at the start of a file marking it as UTF-8. *Here:* CSV export, so Excel shows `₹` correctly.

**CI / CD**: Continuous Integration = automatically test every change. Continuous Deployment = automatically release after tests pass. *Here:* CI on GitHub Actions; Render auto-deploys `main` (basic CD).

**Collation**: rules for comparing strings, e.g. case-insensitive. *Here:* the unique email index (`strength: 2`).

**Component**: a reusable piece of UI (a function returning JSX). *Here:* everything in `components/`.

**Container vs presentational component**: containers hold logic and state (`Expense.jsx`); presentational components only display props (`TransactionItems.jsx`).

**Context (React)**: a way to share values with many components without passing props down every level. *Here:* `AuthContext`, `ExpenseContext`.

**Controlled input**: a form field whose value comes from React state. *Here:* all forms.

**Cookie (httpOnly, Secure, SameSite, Path)**: a small value the browser stores and sends automatically.
- **httpOnly**: JavaScript can't read it.
- **Secure**: sent only over HTTPS.
- **SameSite**: whether it's sent on cross-site requests.
- **Path**: which URLs receive it.

*Here:* `et_session`, `et_refresh`.

**CORS (Cross-Origin Resource Sharing)**: browser rules deciding whether a page from one origin may call another origin; the server opts in with headers. *Here:* `cors()` in `app.js` allows only `FRONTEND_URL`.

**CRUD**: Create, Read, Update, Delete. *Here:* transactions.

**CSRF (Cross-Site Request Forgery)**: an attacker's site makes your browser send a request using your cookies. *Here:* mitigated by SameSite cookies, CORS and JSON bodies.

**CSV / CSV injection**: comma-separated values. Injection = cells starting with `=` run as spreadsheet formulas. *Here:* `csv.js`.

**Debounce**: wait until the user stops typing for N ms before acting. *Here:* search box, 300 ms.

**Defence in depth**: several independent protections, so one failing isn't fatal. *Here:* validation + `sanitizeFilter`; client + server checks.

**Dependency / devDependency**: packages needed to run vs only to develop or test. *Here:* `nodemon`, test tools are dev dependencies.

**Environment variable**: a setting provided by the environment, not the code. *Here:* `config.js`, `.env`, Render settings.

**Fail fast**: crash immediately at startup on bad config rather than misbehave later. *Here:* `assertValid()`, DB connect before listen.

**Graceful shutdown**: stop accepting requests, finish current ones, close the DB, then exit. *Here:* `index.js`.

**Hash (SHA-256)**: a one-way fingerprint of data. *Here:* refresh and reset tokens are stored as hashes.

**Hydration**: React attaching to server-rendered HTML in the browser. The first render must match the HTML. *Here:* the reason auth starts as `"loading"` and dark mode uses `suppressHydrationWarning`.

**Idempotent**: running it twice has the same effect as once. *Here:* migrations.

**IDOR (Insecure Direct Object Reference)**: accessing someone else's record by changing its id. *Here:* prevented by `userId` scoping.

**Index (database)**: a sorted lookup structure that makes queries fast. *Compound* = several fields; *unique* = no duplicates; *TTL* = auto-delete after a date. *Here:* all three.

**Interceptor (Axios)**: a function that runs on every request or response. *Here:* refresh-on-401.

**JWT (JSON Web Token)**: a signed token `header.payload.signature`. The server verifies the signature instead of looking anything up. *Here:* the 15-minute access token, `sub` = user id, HS256.

**Lean query**: Mongoose `.lean()` returns plain objects instead of full documents; it's faster for read-only use. *Here:* list and export.

**Mass assignment**: copying a whole request body into a database record, letting clients set fields they shouldn't. *Here:* prevented by the whitelist.

**Middleware**: a function that runs between receiving a request and sending a response, in order; it can pass control on with `next()`. *Here:* helmet, cors, requireAuth, errorHandler.

**Migration**: a script that changes existing data or schema to a new shape. *Here:* `migrations/index.js`.

**Monorepo**: several apps in one repository. *Here:* `server/`, `client/`, `e2e/`.

**MVC / layered architecture**: separating data (Model), logic (Controller) and presentation (View). *Here:* Models + Controllers on the server; the React client is the View.

**NoSQL injection**: smuggling query operators (`$ne`, `$gt`) through user input. *Here:* blocked in two layers.

**ODM (Object Document Mapper)**: maps database documents to code objects with schemas. *Here:* Mongoose.

**Optimistic vs pessimistic update**: optimistic = update the UI first, then roll back on error; pessimistic = wait for the server. *Here:* pessimistic + re-fetch.

**Pagination (offset vs cursor)**: offset = `skip`/`limit` (supports numbered pages); cursor = "items after X" (better for infinite scroll). *Here:* offset, with page clamping.

**Paise**: 1/100 of a rupee. *Here:* stored as integers so sums are exact.

**Portal (React)**: rendering a component into a different DOM node, e.g. `<body>`. *Here:* the modal.

**Public suffix**: a domain under which unrelated parties register sites (`.com`, `onrender.com`). *Here:* why the two Render apps are cross-site.

**Race condition**: the result depends on which async operation finishes first. *Here:* the `ignore` flag in effects; the atomic token "consume".

**Rate limiting**: capping requests per client per time window. *Here:* auth routes.

**Reducer**: a pure function `(state, action) → newState`. *Here:* both contexts.

**Refresh token / rotation / family / reuse detection**:
- **Refresh token**: a long-lived token used only to get new access tokens.
- **Rotation**: each use returns a new refresh token.
- **Family**: all tokens descended from one sign-in.
- **Reuse detection**: a consumed token presented again means theft, so the family is revoked.

*Here:* `sessionService.js`.

**REST**: an API style using resource URLs and HTTP verbs, stateless requests and standard status codes. *Here:* `/api/transactions`.

**Salt**: random data mixed into each password before hashing, so equal passwords get different hashes. *Here:* built into bcrypt.

**Server Component vs Client Component**: Server Components render on the server and ship no JS. Client Components (`"use client"`) run in the browser and can use hooks. *Here:* `layout.js` and `page.js` are server; the rest are client.

**Single source of truth**: each piece of data has exactly one owner. *Here:* the server owns data; `categories.js` owns categories.

**Single-flight**: concurrent callers share one in-progress operation. *Here:* the refresh call.

**SMTP**: the protocol for sending email. *Here:* nodemailer, configured via `SMTP_*` variables.

**Status codes**: 200 OK, 201 Created, 204 No Content, 400 Bad Request, 401 Unauthorised, 404 Not Found, 409 Conflict, 413 Too Large, 429 Too Many Requests, 500 Server Error. *Here:* all of these are used.

**Timing attack**: learning secrets from how long responses take. *Here:* dummy bcrypt for unknown emails; `timingSafeEqual`.

**TTL index**: a MongoDB index that deletes documents after a date. *Here:* expired refresh tokens.

**User enumeration**: discovering which accounts exist from different responses. *Here:* identical messages.

**Validation (client vs server)**: client-side checks are for user experience; server-side checks are for security, because clients can be bypassed. *Here:* both.

**XSS (Cross-Site Scripting)**: an attacker's script running in your page. *Here:* React escapes output, and tokens are in httpOnly cookies so a script can't steal them.

**12-Factor app**: guidelines for cloud apps, e.g. config in the environment, stateless processes, logs to stdout. *Here:* `config.js`, `.env.example`, morgan.

---

## 12. Study plan and self-test

### Plan (about 4 focused sessions)

| Session | Read | Do |
|---|---|---|
| 1. Map | This guide §1–§5 | Open every file in §4 and read its top comment |
| 2. Flows | This guide §6 + DOC §12 | Run the app locally; perform each journey while reading the matching files |
| 3. Depth | DOC §7–§9, §11, §22 | Explain refresh tokens, paise and migrations out loud without notes |
| 4. Interview | DOC §14, §16, §22.14, §17 + this §8, §10 | Answer the self-test below; ask Claude for a mock interview |

**Hands-on proofs** (seeing it work makes it easy to explain):
- In DevTools → Application → Cookies, check that `et_session` and `et_refresh` are httpOnly, and that `document.cookie` in the console shows neither.
- Delete `et_session`, click a filter, and watch the Network tab: `POST /refresh` (200), then the retried request.
- Click "Forgot password" and read the email in the server terminal.
- Run `cd server && npm test` and watch 43 tests pass.

### Self-test: you're ready when you can answer all of these without looking

1. Draw the architecture and name the folder for each layer.
2. Why are `app.js` and `index.js` separate?
3. What happens, file by file, when a user signs in?
4. Why httpOnly cookies instead of localStorage?
5. What's the difference between the access and refresh tokens? Why both?
6. How does the server detect a stolen refresh token? Why is there a 30-second grace window?
7. Give three layers of NoSQL-injection defence.
8. Why does another user's transaction id return 404, not 403?
9. Why does every list request run `countDocuments` before `find`?
10. Why sort before skip/limit? What bug did that fix?
11. Why integer paise? What does `toFixed(4)` fix?
12. What makes a migration idempotent? What happened on the real deploy?
13. Why group monthly stats by the user's time zone?
14. What is `reloadKey`? Why re-fetch instead of updating local state?
15. What does the `ignore` flag in an effect prevent?
16. Server vs Client Components: which files are which, and why?
17. How does dark mode avoid a white flash?
18. What is CSV injection and how is it blocked?
19. What do the 3 CI jobs do? What's the difference between integration and E2E tests?
20. Why did the Render deploy need `COOKIE_SAMESITE=none`?
21. Name three things you'd improve next, and how.

Answers: questions 1–2 → §2–3 here; 3 → §6.1; 4–6 → DOC §22.1 and §16 E; 7–8 → §8 here and DOC §14.2; 9–10 → DOC §7.8 and §14.3; 11–12 → DOC §22.2 and §9 here; 13 → DOC §22.6; 14–15 → DOC §11.3; 16–17 → DOC §10.1 and §22.9; 18 → DOC §22.8; 19 → §9 here; 20 → §9 here; 21 → DOC §15.
