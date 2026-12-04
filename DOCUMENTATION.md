# Expense Tracker — Master Project Documentation

> **Who this is for**
> 1. **A developer joining the project** who needs to understand how everything fits together, where the code lives, and how to run, test and change it.
> 2. **A candidate preparing for an interview about this project** who must explain every design decision, defend the trade-offs, describe the bugs that were found and how they were fixed, and discuss what could still be improved.
>
> Every statement in this document comes from reading the source code. File links point to the exact code.
>
> **Companion:** [STUDY_GUIDE.md](STUDY_GUIDE.md) is the map: why each folder and file exists, the full tech stack with definitions, a dictionary of terms, and "which file answers which question". Read it first, then come here for depth.

> **Version note.** This document describes **v3** of the project. **v2** was a full hardening and refactoring pass; **v3** added refresh-token sessions, transaction dates, categories with charts, exact money (integer paise), search and date filters, CSV export, password reset by email, dark mode, a Next.js 16 / React 19 upgrade, a committed Playwright end-to-end suite and GitHub Actions CI. Everything v3 added is explained in [§22](#22-v3-new-features-and-how-each-one-works), including a deployment guide.
>
> The original version (**v1**) had serious security holes and functional bugs. Every one of them is listed in [§14 Fix Log](#14-fix-log-what-was-fixed-in-v2-and-why-it-matters), with what was wrong, what changed, and why it matters. That section doubles as interview material: *"I found these problems in my own project and fixed them like this"* is one of the strongest stories you can tell.

---

## Table of Contents

1. [Project Summary (the 60-second pitch)](#1-project-summary-the-60-second-pitch)
2. [Feature List](#2-feature-list)
3. [Technology Stack and Why Each Piece Was Chosen](#3-technology-stack-and-why-each-piece-was-chosen)
4. [Repository Structure (file by file)](#4-repository-structure-file-by-file)
5. [High-Level Architecture](#5-high-level-architecture)
6. [Running and Testing the Project](#6-running-and-testing-the-project)
7. [Backend Deep Dive](#7-backend-deep-dive)
8. [Database Design](#8-database-design)
9. [REST API Reference](#9-rest-api-reference)
10. [Frontend Deep Dive](#10-frontend-deep-dive)
11. [State Management Design](#11-state-management-design)
12. [End-to-End Workflows](#12-end-to-end-workflows)
13. [Design Principles and Patterns Used](#13-design-principles-and-patterns-used)
14. [Fix Log: What Was Fixed in v2 and Why It Matters](#14-fix-log-what-was-fixed-in-v2-and-why-it-matters)
15. [Known Limitations and Future Roadmap](#15-known-limitations-and-future-roadmap)
16. [Interview Preparation: Questions and Model Answers](#16-interview-preparation-questions-and-model-answers)
17. [Quick-Reference Cheat Sheet](#17-quick-reference-cheat-sheet)
18. [Verification and Audit Report](#18-verification-and-audit-report)
19. [Troubleshooting](#19-troubleshooting)
20. [Glossary](#20-glossary)
21. [How to Add a Feature (worked example)](#21-how-to-add-a-feature-worked-example-transaction-categories)
22. [v3: New Features and How Each One Works](#22-v3-new-features-and-how-each-one-works)

---

## 1. Project Summary (the 60-second pitch)

**Expense Tracker** is a full-stack personal finance web app built on the **MERN-style stack** (MongoDB, Express, React through Next.js, Node.js).

A user creates an account, signs in, and records **transactions**. Each transaction is either **Income** or **Expense** and has a description, an amount, a **category** and the **date it happened**. The dashboard shows:

- **Total Income**, **Total Expenses** and **Total Balance**, always across *all* of the user's transactions
- A **server-paginated list** (5 per page), sorted newest first
- **Filters** for all transactions, income only, or expenses only (applied in the database)
- **Update** and **Delete** on each transaction, with an accessible confirmation dialog
- **Search, category and date-range filters**, and **CSV export** of whatever is filtered
- **Charts**: income vs expenses per month and expenses by category (with a table view)
- **Dark mode**, **password reset by email**, and sessions that renew silently (refresh tokens)

**How it's built:**
- **Frontend:** a **Next.js 16 (App Router) + React 19** app. Global state lives in two **React Contexts** (`AuthContext`, `ExpenseContext`), each driven by a pure `useReducer`. They call the API through a single configured **Axios** instance.
- **Backend:** an **Express REST API** layered as **Routes → Middleware → Controllers → Models**, persisting to **MongoDB** through **Mongoose**.
- **Authentication:** passwords are hashed with **bcrypt**. Sessions are a **15-minute JWT access token plus a rotating refresh token, both in httpOnly cookies**. Every transaction query is **scoped to the signed-in user**.
- **Testing:** **43 API tests** run against an in-memory MongoDB, and a committed **Playwright suite (37 browser tests)** drives the real app in Chromium. **GitHub Actions** runs both, plus lint and build, on every push and pull request (see [§18](#18-verification-and-audit-report) and [§22](#22-v3-new-features-and-how-each-one-works)).

**Pitch you can say out loud:**
> "I built a full-stack expense tracker: Next.js on the front end, Express and MongoDB on the back end. The client uses the Context API with useReducer as a lightweight store and talks to a RESTful API. Users can sign up, sign in, add, edit, delete and filter transactions, page through their history, and see live totals.
>
> What I'm proudest of is the second pass. I audited my first version and found real problems: plaintext passwords, an API that trusted any user id the browser sent, a NoSQL injection that let you log in without a password, and several UI bugs. I rebuilt authentication with bcrypt and JWTs in httpOnly cookies, scoped every query to the signed-in user, added validation, central error handling, rate limiting and security headers, moved pagination and totals to the server, and wrote integration tests that prove each fix."

---

## 2. Feature List

| # | Feature | Where it lives |
|---|---------|----------------|
| 1 | Sign Up (username, email, password ≥ 6 chars) | [SignUp.jsx](client/src/app/components/Auth/SignUp.jsx) → [AuthController.signUp](server/Controllers/AuthController.js#L58) |
| 2 | Case-insensitive unique email (database-enforced) | [UserModel.js#L22](server/Model/UserModel.js#L22) |
| 3 | Sign In, with a bcrypt password check | [SignIn.jsx](client/src/app/components/Auth/SignIn.jsx) → [AuthController.signIn](server/Controllers/AuthController.js#L76) |
| 4 | Session survives a reload (httpOnly cookie + `GET /api/auth/me`) | [AuthContext.js](client/src/app/Context/AuthContext.js) → [AuthController.me](server/Controllers/AuthController.js#L94) |
| 5 | Automatic sign-out when the session expires | [api.js](client/src/app/lib/api.js) interceptor + `SESSION_EXPIRED` action |
| 6 | Sign Out (the server clears the cookie) | [Navigation.jsx](client/src/app/components/Navigation.jsx) → [AuthController.signOut](server/Controllers/AuthController.js#L104) |
| 7 | Add a transaction | [ExpenseForm.jsx](client/src/app/components/ExpenseForm.jsx) → [TransactionController.create](server/Controllers/TransactionController.js#L49) |
| 8 | Edit a transaction (same form, update mode, with Cancel) | [ExpenseForm.jsx](client/src/app/components/ExpenseForm.jsx) → [TransactionController.update](server/Controllers/TransactionController.js#L56) |
| 9 | Delete with an accessible confirmation modal | [TransactionList.jsx](client/src/app/components/TransactionList.jsx), [Modal.jsx](client/src/app/components/Modal.jsx) → [TransactionController.remove](server/Controllers/TransactionController.js#L70) |
| 10 | Filter All / Income / Expense (in the database) | [Navigation.jsx](client/src/app/components/Navigation.jsx) → [TransactionController.list](server/Controllers/TransactionController.js#L13) |
| 11 | Server-side pagination (5 per page) with page clamping | [TransactionController.list](server/Controllers/TransactionController.js#L13) |
| 12 | Totals over all transactions (MongoDB aggregation) | [TransactionController.summary](server/Controllers/TransactionController.js#L35) |
| 13 | Indian Rupee formatting (`₹1,00,000.00`) and localised dates | [format.js](client/src/app/lib/format.js) |
| 14 | Loading states, inline error messages, disabled buttons while saving | All forms, [Expense.jsx](client/src/app/components/Expense.jsx) |
| 15 | Health check `GET /api/health` (reports the database connection) | [app.js](server/app.js) |
| 16 | *(v3)* Silent session renewal: 15-min access token + rotating 7-day refresh token with theft detection | [sessionService.js](server/services/sessionService.js), [api.js](client/src/app/lib/api.js) |
| 17 | *(v3)* Transaction date (`occurredAt`) with a date picker; list sorted by it | [ExpenseForm.jsx](client/src/app/components/ExpenseForm.jsx), [TransactionModel.js](server/Model/TransactionModel.js) |
| 18 | *(v3)* Categories per type (Food, Rent, Salary, …), validated against the type | [categories.js](server/Model/categories.js) |
| 19 | *(v3)* Search descriptions, filter by category and date range | [FilterBar.jsx](client/src/app/components/FilterBar.jsx) → `TransactionController.list` |
| 20 | *(v3)* Charts: monthly income vs expense, expenses by category, table view | [Charts.jsx](client/src/app/components/Charts.jsx) → `GET /api/transactions/stats` |
| 21 | *(v3)* CSV export of the filtered transactions (safe against formula injection) | [csv.js](server/utils/csv.js) → `GET /api/transactions/export` |
| 22 | *(v3)* Forgot / reset password by email (single-use, 30-min link, signs out everywhere) | [ForgotPassword.jsx](client/src/app/components/Auth/ForgotPassword.jsx), [reset-password/page.js](client/src/app/reset-password/page.js) |
| 23 | *(v3)* Dark mode (remembered, follows the OS by default, no flash on load) | [ThemeToggle.jsx](client/src/app/components/ThemeToggle.jsx), [theme.css](client/src/app/theme.css) |
| 24 | *(v3)* Money stored as integer paise, so totals are exact | [TransactionModel.js](server/Model/TransactionModel.js), [migrations/index.js](server/migrations/index.js) |

---

## 3. Technology Stack and Why Each Piece Was Chosen

### Frontend (`client/`)

| Technology | Version | Purpose | Why |
|---|---|---|---|
| **Next.js** (App Router, Turbopack) | 16.5 | React framework: routing, bundling, dev server, fonts | Zero-config tooling, Server/Client Component split, `next/font`. v3 upgraded 14 → 16, which cleared every remaining `npm audit` advisory. |
| **React** | 19 | UI library | Hooks: `useState`, `useReducer`, `useContext`, `useEffect`, `useCallback`, `useMemo`, `useRef`; portals. |
| **Axios** | ^1.x (1.22) | HTTP client | Instance-level config (`baseURL`, `withCredentials`, `timeout`), interceptors (used for global 401 handling), automatic JSON parsing, and promise rejection on non-2xx responses. |
| **Bootstrap 5** + **Bootstrap Icons** | ^5.3 / ^1.11 | Utility classes, form controls, alerts, spinner, icons | Fast, consistent UI without a design system. |
| **Intl API** (built into browsers) | — | Currency and date formatting | Correct rupee grouping (`1,00,000`), decimals and locale dates, with no extra library. |

*Added in v2:* ESLint (`eslint-config-next`) as a dev dependency; in v3 it moved to ESLint 9 "flat config" ([eslint.config.mjs](client/eslint.config.mjs)). *Removed in v2:* Font Awesome (installed but never used), and the TypeScript/`@types` packages plus `tsconfig.json` (the project is plain JavaScript).

### Backend (`server/`)

| Technology | Purpose | Why |
|---|---|---|
| **Node.js + Express 4** | HTTP server, routing, middleware pipeline | Minimal, ubiquitous, easy to layer. |
| **Mongoose 8** | MongoDB ODM | Schemas, validation (`enum`, `min`, `maxlength`), casting, timestamps, indexes, aggregation. |
| **bcryptjs** | Password hashing | Deliberately slow, salted hashing. The pure-JS build was chosen over native `bcrypt` so installs never need a C++ toolchain (node-gyp), which matters on Windows and in CI. The trade-off is somewhat slower hashing. |
| **jsonwebtoken** | Signed session tokens (JWT, HS256) | Stateless authentication: the server can verify a session without a session store. |
| **cookie-parser** | Reads the session cookie into `req.cookies` | The JWT travels in an httpOnly cookie, not in JavaScript-readable storage. |
| **helmet** | Security headers | Sets `X-Content-Type-Options`, `Strict-Transport-Security`, a Content-Security-Policy and more, and removes `X-Powered-By`. |
| **express-rate-limit** | Throttles `/api/auth/signup` and `/signin` | Slows down brute-force password guessing. |
| **cors** | Cross-origin access for the frontend (with credentials) | The client (`:3000`) and API (`:8000`) are different origins. |
| **morgan** | HTTP request logging (`dev` locally, `combined` in production) | Observability. In v1 it was installed but never used. |
| **dotenv** | Loads `server/.env` | Keeps secrets out of code (12-Factor). |
| **nodemailer** *(v3)* | Sends password-reset emails over SMTP | Standard, provider-agnostic. Without SMTP settings the email is printed to the console in development. |
| **Dev:** nodemon, **node:test**, supertest, mongodb-memory-server | Auto-reload; built-in test runner; HTTP assertions; a throwaway in-memory MongoDB | Real integration tests without a database server or a heavy test framework. |

*Removed in v2:* `body-parser` (Express has had `express.json()` built in since 4.16). `nodemon` moved to `devDependencies`. `npm audit fix` brought the server to **0 known vulnerabilities**.

---

## 4. Repository Structure (file by file)

```
Expense-tracker/
├── .gitignore                         # node_modules, .next, .env* (but keeps .env.example), logs, *.mp4
├── DOCUMENTATION.md                   # ← this file
│
├── server/                            # ───────── BACKEND (Express REST API) ─────────
│   ├── package.json                   # scripts: start / dev / test
│   ├── .env.example                   # template for every environment variable
│   ├── index.js                       # ENTRY: validate config → connect DB → listen → graceful shutdown
│   ├── app.js                         # createApp(): middleware pipeline + routers (no DB, no listen → testable)
│   ├── config/
│   │   ├── config.js                  # ALL env vars in one place, with defaults and fail-fast validation
│   │   └── db.js                      # connectDB/disconnectDB + global Mongoose safety settings
│   ├── middleware/
│   │   ├── requireAuth.js             # verifies the JWT cookie → req.userId
│   │   └── errorHandler.js            # notFound + central error → { error } JSON with the right status
│   ├── services/
│   │   └── sessionService.js          # (v3) access/refresh tokens: issue, rotate, detect reuse, revoke
│   ├── migrations/
│   │   └── index.js                   # (v3) idempotent startup data upgrades (rupees → paise, dates, categories)
│   ├── scripts/
│   │   └── e2e-server.js              # (v3) API + in-memory MongoDB + seeded legacy data, for the e2e suite
│   ├── utils/
│   │   ├── csv.js                     # (v3) RFC 4180 CSV builder with formula-injection protection
│   │   ├── mailer.js                  # (v3) SMTP / dev-console / test-outbox email sender
│   │   ├── HttpError.js               # Error subclass carrying an HTTP status
│   │   ├── asyncHandler.js            # forwards async errors to next() (Express 4)
│   │   └── validators.js              # type-checked input validation and whitelisting
│   ├── Routes/
│   │   ├── AuthRoute.js               # /api/auth/*  (rate limited)
│   │   └── TransactionRoute.js        # /api/transactions/*  (all behind requireAuth)
│   ├── Controllers/
│   │   ├── AuthController.js          # signUp, signIn (with legacy password migration), me, signOut
│   │   └── TransactionController.js   # list, summary, create, update, remove (all user-scoped)
│   ├── Model/
│   │   ├── UserModel.js               # users → collection "etrackerauths" (+ reset-token hash/expiry)
│   │   ├── TransactionModel.js        # transactions → "expenses" (amountPaise, category, occurredAt) + toApi()
│   │   ├── RefreshTokenModel.js       # (v3) hashed refresh tokens → "refreshtokens" (TTL index)
│   │   └── categories.js              # (v3) the one list of types and categories
│   └── tests/
│       ├── helpers.js                 # shared in-memory DB setup, signed-in agents, cookie reader
│       ├── api.test.js                # 19 core integration tests
│       ├── session.test.js            # (v3) 10 tests: refresh rotation, reuse detection, password reset
│       ├── features.test.js           # (v3) 12 tests: categories, dates, paise, search, stats, CSV, migrations
│       └── rateLimit.test.js          # 2 tests: failed-login limiter, reset-email limiter
│
├── e2e/                               # ───────── (v3) END-TO-END TESTS (Playwright) ─────────
│   ├── playwright.config.js           # starts the API (8100) + a production client build (3100)
│   └── tests/ core.spec.js, features.spec.js, helpers.js
├── .github/workflows/ci.yml           # (v3) CI: server tests · client lint+build · e2e
│
└── client/                            # ───────── FRONTEND (Next.js 16 App Router) ─────────
    ├── package.json                   # scripts: dev / build / start / lint
    ├── .env.example                   # NEXT_PUBLIC_API_BASE_URL
    ├── eslint.config.mjs              # ESLint 9 flat config: next/core-web-vitals (incl. React hooks rules)
    ├── next.config.mjs, jsconfig.json
    └── src/app/
        ├── layout.js                  # Root layout (Server Component): <html>, font, CSS, metadata, pre-paint theme script
        ├── page.js                    # "/" (Server Component) → providers → <Main/>
        ├── reset-password/page.js     # (v3) "/reset-password?token=…" (Server Component) → <ResetPassword/>
        ├── theme.css                  # (v3) design tokens + dark-mode overrides
        ├── lib/
        │   ├── api.js                 # Axios instance, refresh-on-401 interceptor, getErrorMessage(), downloadFile()
        │   └── format.js              # currency, dates, months, local-day helpers
        ├── Context/
        │   ├── AuthContext.js         # session status/user; signUp, signIn, signOut; useAuth()
        │   └── ExpenseContext.js      # filters/page/data/summary/stats/meta; CRUD; export; useTransactions()
        └── components/
            ├── Main.jsx               # auth gate: spinner | <Auth/> | <Expense/>
            ├── Expense.jsx            # dashboard container: edit state + error banner
            ├── Navigation.jsx         # filter buttons, user name, Sign Out
            ├── ExpenseForm.jsx        # add/update form with validation and Cancel
            ├── TransactionList.jsx    # summary cards, list, pagination, one delete modal
            ├── TransactionItems.jsx   # one presentational row
            ├── Modal.jsx              # accessible portal-based dialog
            ├── FilterBar.jsx          # (v3) search, category, from/to, result count, Export CSV
            ├── Charts.jsx, Charts.css # (v3) SVG monthly bars + category bars + table view
            ├── ThemeToggle.jsx        # (v3) light/dark switch
            ├── Style.css, Transaction.css, Modal.css
            └── Auth/
                ├── Auth.jsx           # switches Sign In ⇄ Sign Up, carries the success message
                ├── SignIn.jsx, SignUp.jsx
                ├── ForgotPassword.jsx # (v3) request a reset link
                ├── ResetPassword.jsx  # (v3) choose a new password from the emailed link
                └── Auth.css           # selectors scoped under .formcomponent
```

**Deleted in v2:**
- Dead code: `server/Controllers/ExpnseController.js`, `server/Model/ExpanseModel.js`, `client/.../Auth/singin.jsx`
- Unused boilerplate: `globals.css`, `page.module.css`, `tsconfig.json`, `next-env.d.ts`

**Renamed for consistent naming** (with git history kept):
- `AuthModel.js` → `UserModel.js`
- `ExpenseModel.js` → `TransactionModel.js`
- `ExpenseController.js` → `TransactionController.js`
- `auth.js` → `AuthRoute.js`
- `ExpenseRoute.js` → `TransactionRoute.js`

---

## 5. High-Level Architecture

### 5.1 System diagram

```
┌──────────────────────────────── Browser (http://localhost:3000) ────────────────────────────────┐
│ layout.js (Server Component)                                                                     │
│  └─ page.js (Server Component)                                                                   │
│      └─ <AuthContextProvider>    state: { status: loading|authenticated|unauthenticated, user }  │
│          └─ <TransactionProvider> state: { filter, page, items, total, pages, summary, ... }     │
│              └─ <Main/>  ── spinner | <Auth/> (SignIn/SignUp) | <Expense/>                        │
│                                         ├─ <Navigation/>      filter · user · sign out           │
│                                         ├─ <ExpenseForm/>     add / update                       │
│                                         └─ <TransactionList/> totals · rows · pages · <Modal/>   │
│                                                                                                  │
│  lib/api.js: axios { baseURL: API/api, withCredentials: true }  ── cookie "et_session" (httpOnly)│
└──────────────────────────────────────────────┬───────────────────────────────────────────────────┘
                                               │ JSON over HTTP · CORS (allowed origin + credentials)
                                               ▼
┌──────────────────────────────── Express API (http://localhost:8000) ────────────────────────────┐
│ app.js:  helmet → cors → express.json(10kb) → cookieParser → morgan                              │
│   /api/auth          → [rateLimit] → AuthController         (signup · signin · signout · me)     │
│   /api/transactions  → requireAuth → TransactionController  (list · summary · create · update · remove)
│   notFound → errorHandler  (every error → { "error": "..." } + correct status code)              │
│                                                                                                  │
│ Controllers → validators (type checks, whitelist) → Mongoose models (schema validation, indexes) │
└──────────────────────────────────────────────┬───────────────────────────────────────────────────┘
                                               ▼
                        MongoDB:  etrackerauths (users, unique Email)   expenses (transactions)
```

### 5.2 Lifecycle of one authenticated request (e.g. `PATCH /api/transactions/:id`)

```
Browser ── PATCH + Cookie: et_session=<JWT> ──► helmet (security headers)
  → cors (origin allowed? attach Access-Control-Allow-* headers)
  → express.json (parse body, ≤10 kb; bad JSON → 400)
  → cookieParser (req.cookies.et_session)
  → requireAuth (jwt.verify → req.userId, or 401)
  → asyncHandler(update)
       → assertObjectId(id)                 (invalid → 400)
       → validateTransaction(body, partial) (types, ranges, whitelist → 400)
       → findOne({ _id: id, userId: req.userId })   (null → HttpError 404)
       → doc.set(changes); doc.save()        (schema validators see the merged document, e.g. category vs type)
       → 200 toApi(doc)                      (rupees out; userId/__v never exposed)
  → any thrown error → errorHandler → { error } with the matching status code
```

### 5.3 Architectural decisions

| Aspect | Decision | Reasoning |
|---|---|---|
| **Overall** | 3-tier client–server (Next.js → Express → MongoDB) | Separation of concerns. Each tier can be deployed and scaled on its own. |
| **API style** | **RESTful resources**: `/api/transactions` with GET/POST/PATCH/DELETE | Standard semantics, so GET is safe and cacheable. Uniform error shape and meaningful status codes. |
| **Backend layering** | Routes → Middleware → Controllers → Validators → Models | Each layer has one job. Cross-cutting concerns (authentication, errors, validation) live in exactly one place. |
| **Authentication** | **JWT in an httpOnly, SameSite cookie**, verified by middleware | JavaScript cannot read the token, so XSS cannot steal it. SameSite blocks cross-site use (CSRF). Verification is stateless. |
| **Authorisation** | Every query is filtered by `userId: req.userId` from the token | A user can only reach their own data. Other users' ids return 404. |
| **Rendering** | Server Components for layout/page; Client Components for interactive parts; initial auth state `"loading"` | The server HTML (a spinner) matches the first client render, so v1's `ssr:false` workaround is gone. |
| **Data ownership** | The server owns sorting, filtering, pagination and totals | Correct by construction, and it scales because only one page of data crosses the network. |
| **Update strategy** | Pessimistic: call the API, then re-fetch the current view | The UI never shows state the server rejected, and the list, pages and totals can never drift out of sync. |
| **Testability** | `createApp()` is separate from `index.js` (which connects and listens) | Tests import the app and run it against an in-memory database. |

---

## 6. Running and Testing the Project

### 6.1 Prerequisites
- Node.js 20.9+ (Next.js 16 requires it; CI uses Node 22; developed on Node 24)
- MongoDB (local or Atlas) for running the app. **Not** needed for the tests, which start their own in-memory MongoDB.

### 6.2 Environment variables

Copy [server/.env.example](server/.env.example) to `server/.env`, and [client/.env.example](client/.env.example) to `client/.env.local`.

| Variable | Where | Required | Default | Purpose |
|---|---|---|---|---|
| `MONGO_URL` | server | **Yes** | — | MongoDB connection string |
| `JWT_SECRET` | server | **Yes** | — | Signs session tokens. Must be ≥ 32 chars in production. |
| `PORT` | server | No | `8000` | API port |
| `FRONTEND_URL` | server | No | `http://localhost:3000` | Allowed CORS origin(s), comma-separated |
| `NODE_ENV` | server | No | — | `production` turns on secure cookies and the strict secret check |
| `COOKIE_SAMESITE` | server | No | `lax` | Use `none` (with HTTPS) when the client and API are on different sites |
| `COOKIE_SECURE` | server | No | `true` in production | Cookie sent over HTTPS only |
| `TRUST_PROXY` | server | No | `false` | Set behind a load balancer so rate limiting sees real client IPs |
| `BCRYPT_ROUNDS` | server | No | `12` | Hashing cost (each +1 doubles the time) |
| `AUTH_RATE_LIMIT` | server | No | `20` | Failed sign-in/sign-up attempts per IP per 15 minutes |
| `RESET_RATE_LIMIT` | server | No | `5` | Password-reset emails per IP per hour |
| `ACCESS_TOKEN_TTL_MS` | server | No | `900000` (15 min) | Access-token lifetime |
| `REFRESH_TOKEN_TTL_MS` | server | No | `604800000` (7 days) | Refresh-token lifetime |
| `REFRESH_REUSE_GRACE_MS` | server | No | `30000` | A second refresh with the same token within this window (another tab) is tolerated |
| `APP_URL` | server | No | first `FRONTEND_URL` | Base URL put in reset-password links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | server | No (yes in production) | — | Email delivery. Without them, emails are printed to the server console. |
| `MAIL_FROM` | server | No | `Expense Tracker <no-reply@…>` | Sender address |
| `DEV_MAIL_FILE` | server | No | — | Development only: also write the latest email to this JSON file (the e2e suite reads it) |
| `NEXT_PUBLIC_API_BASE_URL` | client | No | `http://localhost:8000` | API base URL (the `NEXT_PUBLIC_` prefix exposes it to browser code; never put secrets in it) |

Generate a strong secret with:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

The server **refuses to start** if a required variable is missing:
```
Failed to start server: Missing required environment variable(s): MONGO_URL, JWT_SECRET
```

### 6.3 Run

```bash
# Terminal 1 — API
cd server && npm install && npm run dev     # → "MongoDB connected successfully!"  "Server started on port 8000"

# Terminal 2 — Client
cd client && npm install && npm run dev     # → http://localhost:3000
```

### 6.4 Test

```bash
cd server && npm test                 # 43 API tests (in-memory MongoDB)
cd e2e && npm install && npx playwright install chromium && npx playwright test   # 37 browser tests
```
**End-to-end suite (v3).** [e2e/playwright.config.js](e2e/playwright.config.js) starts two servers itself: the API through [server/scripts/e2e-server.js](server/scripts/e2e-server.js) on port **8100** (in-memory MongoDB, seeded with a v1 account and a v1-shaped transaction), and a **production build** of the client on port **3100**. The dedicated ports mean a local `npm run dev` on 8000/3000 is never disturbed. Password-reset emails are read from the file named by `DEV_MAIL_FILE`.

**v2 description of the API tests** (v3 added `session.test.js`, `features.test.js` and a second rate-limit test, for 43 in total). This used to run **20 tests in 2 files**: [tests/api.test.js](server/tests/api.test.js) (19 integration tests in 3 suites) and [tests/rateLimit.test.js](server/tests/rateLimit.test.js) (1 test). Node runs each file in its own process, so the rate-limit test can use a limit of 3 without affecting the others. They start a real Express app against `mongodb-memory-server`. The first run downloads a MongoDB binary, which is cached afterwards. The tests cover health and error handling, every authentication path (including the NoSQL injection attempt and legacy password migration), validation, pagination order across pages, filter versus summary, partial updates keeping `createdAt`, and **cross-user isolation**.

Verified results for v3:
- `npm test`: **43/43 pass**.
- `npx playwright test` (e2e): **37/37 pass**.

Verified results for v2:
- `npm test`: 20/20 pass.
- `npm run lint` (client, ESLint `next/core-web-vitals`): no warnings or errors.
- Real-browser end-to-end audit (Playwright + Chromium): **28/28 workflows pass**, with no console errors and no HTTP 500s. See [§18](#18-verification-and-audit-report).
- `next build`: compiles successfully.
- Live smoke test (real server + `next start`): CORS preflight allows only the frontend origin with credentials, the cookie is `HttpOnly; SameSite=Lax`, and the server-rendered HTML is the loading spinner.

### 6.5 Scripts

| Location | Script | Purpose |
|---|---|---|
| server | `npm start` | Production start (`node index.js`) |
| server | `npm run dev` | Development with auto-reload (nodemon) |
| server | `npm test` | API integration tests |
| e2e | `npm test` (`playwright test`) | Browser tests against the real API and a production client build |
| client | `npm run dev` / `build` / `start` | Next.js dev server / production build / serve the build |
| client | `npm run lint` | ESLint 9 (`eslint .`, `next/core-web-vitals`) |

---

## 7. Backend Deep Dive

### 7.1 Startup — [server/index.js](server/index.js)

```js
require("dotenv").config();        // 1. load .env
config.assertValid();              // 2. fail fast on missing/weak config
await connectDB(config.mongoUrl);  // 3. connect BEFORE accepting traffic (throws on failure)
createApp().listen(config.port);   // 4. start HTTP
process.on("SIGINT"/"SIGTERM", …)  // 5. graceful shutdown: stop accepting → finish requests → close DB
start().catch(() => process.exit(1)); // 6. any startup failure → exit, so the orchestrator restarts us
```
**Why:**
- A server that is "up" but cannot reach its database is worse than one that is down. Load balancers keep routing traffic to it, and every request fails slowly.
- Exiting lets Docker, Kubernetes or PM2 restart the process and surfaces the problem immediately.

### 7.2 The app factory — [server/app.js](server/app.js)

The middleware order is deliberate:

| # | Middleware | Why it sits here |
|---|---|---|
| 1 | `helmet()` | Security headers must be on every response, including errors |
| 2 | `cors({ origin, credentials: true, methods: [GET, POST, PATCH, DELETE] })` | Must answer preflight `OPTIONS` before any route logic runs. `credentials: true` lets the browser send the cookie. |
| 3 | `express.json({ limit: "10kb" })` | Parses bodies before the routes. The size cap blocks oversized payloads (413). |
| 4 | `cookieParser()` | Fills `req.cookies` before `requireAuth` needs it |
| 5 | `morgan` | Request logging (turned off in tests) |
| 6 | Routers | `/api/auth`, `/api/transactions` |
| 7 | `notFound`, `errorHandler` | Must be **last**: Express sends errors to the first middleware that takes 4 arguments, registered after the routes |

### 7.3 Configuration — [server/config/config.js](server/config/config.js)
Every environment variable is read in **one** file, with defaults and validation. In v3, `accessTokenTtlMs` drives both the access JWT's expiry and its cookie's `maxAge`, and `refreshTokenTtlMs` does the same for the refresh token, so a token and its cookie can never disagree. (v2 used a single 24 h `SESSION_MAX_AGE_MS`.)

### 7.4 Database setup — [server/config/db.js](server/config/db.js)
- `mongoose.set("sanitizeFilter", true)`: if a filter value is an object containing `$` operators (for example `{ "$ne": null }`), Mongoose wraps it in `$eq`, so it is treated as a literal value. This is the **second** layer of NoSQL-injection defence. The first is type validation.
- `mongoose.set("strictQuery", true)`: filter keys that are not in the schema are dropped.
- `connectDB` **throws** on failure and has a 10 s server-selection timeout. The v1 options `useNewUrlParser`/`useUnifiedTopology` were removed because they have done nothing since Mongoose 6.

### 7.5 Middleware

**[requireAuth.js](server/middleware/requireAuth.js)**
```js
const token = req.cookies?.[config.accessCookieName];   // "et_session" — the 15-minute access token
if (!token) return next(new HttpError(401, "Please sign in to continue"));
const payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] }); // signature + expiry
req.userId = payload.sub;
```
- **Pinning `algorithms`** prevents algorithm-confusion attacks, where an attacker swaps the signing algorithm in the token header.
- Downstream code trusts **only** `req.userId`.

**[errorHandler.js](server/middleware/errorHandler.js)** is the single place where errors become responses:

| Error | Status | Example |
|---|---|---|
| `HttpError` (thrown by our code) | its own status | 400 / 401 / 404 / 409 |
| Malformed JSON (`entity.parse.failed`) | 400 | `{"email": ` |
| Body too large | 413 | > 10 kb |
| Mongoose `ValidationError` | 400 | schema rule violated |
| Mongoose `CastError` | 400 | wrong type for a field |
| Anything else | 500 `"Internal server error"` | logged on the server; details are **never** sent to the client |

### 7.6 Utilities
- **[HttpError](server/utils/HttpError.js)**: `throw new HttpError(404, "Transaction not found")` lets controllers express failures declaratively.
- **[asyncHandler](server/utils/asyncHandler.js)**: `Promise.resolve(fn(req,res,next)).catch(next)`. Express 4 ignores rejected promises. Without this wrapper, a thrown error is an unhandled rejection, which **crashes Node ≥ 15**, and the request hangs. (Express 5 does this natively.)
- **[validators.js](server/utils/validators.js)** checks the **type** of every input, then its content:
  - Strings are trimmed and length-checked.
  - Emails are lowercased and checked against a pattern.
  - Passwords must be 6–72 characters and at most 72 bytes, because bcrypt ignores everything after 72 bytes.
  - `amount` must be a finite number in (0, 1e9]. It is converted to **integer paise** (`Math.round(Number((amount*100).toFixed(4)))`, so `1.005` → 101).
  - `type` must be `"Income"` or `"Expense"`.
  - Pagination parameters must be integers, with `limit` ≤ 50.
  - `category` must be one of the known categories, and (on create) belong to the `type`. `occurredAt` must be a valid date, not more than a day in the future.
  - `validateTransaction` returns **only** `description`, `amountPaise`, `type`, `category` and `occurredAt`. That whitelist is what prevents mass assignment.
  - List/export filters (`type`, `category`, `q` ≤ 100 chars, `from`/`to` dates with from ≤ to) and stats parameters (`months` 1–24, `tz` a real IANA time zone) are validated the same way.

### 7.7 Auth controller — [AuthController.js](server/Controllers/AuthController.js)

| Handler | Flow |
|---|---|
| `signUp` | validate → find by email (case-insensitive collation) → **409** if taken → `bcrypt.hash(password, 12)` → create. A duplicate-key error `11000` (two sign-ups racing) is also mapped to **409**. Responds **201**. |
| `signIn` | validate → find user with `.select("+Password")` → `verifyPassword` → on failure **401 "Invalid email or password"**, the same message whether the email or the password was wrong → on success start a session (access + refresh cookies), return `{ user }` |
| `me` | (behind `requireAuth`) load the user → `{ user }`; if the user was deleted, clear the cookies and return 401 |
| `refresh` *(v3)* | rotate the refresh token (see [§22.1](#221-refresh-token-sessions)) → new cookie pair → `{ user }`, or 401 |
| `signOut` | revoke the refresh token in the database, clear both cookies → **204** |
| `forgotPassword` / `resetPassword` *(v3)* | see [§22.7](#227-password-reset-by-email) |

**Two subtle security details worth explaining in an interview:**
1. **Timing equalisation.** When the email doesn't exist, the controller still runs `bcrypt.compare` against a dummy hash. Without this, "unknown email" would answer in about 1 ms and "wrong password" in about 100 ms, which would let an attacker find out which emails are registered.
2. **Transparent legacy migration.** v1 stored plaintext passwords. `verifyPassword` checks whether the stored value looks like a bcrypt hash (`$2a$`, `$2b$` or `$2y$` prefix). If it doesn't, the controller compares the passwords with `crypto.timingSafeEqual` and, on a match, **re-hashes and saves** the password immediately. Existing users keep working and are upgraded on their next login, with no forced password reset.

### 7.8 Transaction controller — [TransactionController.js](server/Controllers/TransactionController.js)

| Handler | Query | Notes |
|---|---|---|
| `list` | `countDocuments(filter)` then `find(filter).sort({occurredAt:-1,_id:-1}).skip().limit().lean()` | `filter = { userId, [type], [category], [description regex], [occurredAt range] }` (v3). Results go through `toApi()`. The type filter runs in MongoDB. A page past the end is **clamped** to the last page. `.lean()` returns plain objects (faster, no Mongoose document overhead). `_id` breaks ties deterministically. |
| `summary` | `aggregate([{ $match: {userId} }, { $group: { _id: "$type", totalPaise: {$sum:"$amountPaise"}, count: {$sum:1} } }])` | Exact integer sums, converted to rupees at the edge; independent of filter and page |
| `stats` *(v3)* | two aggregations: `$group` by `$dateToString(%Y-%m, timezone)` + type, and expenses `$group` by category | Missing months are zero-filled; months are computed in the **user's** time zone |
| `exportCsv` *(v3)* | same filter as `list`, no paging (cap 50 000) → `toCsv()` | `Content-Disposition: attachment` |
| `create` | `Transaction.create({ ...whitelisted, userId: req.userId })` | **201** |
| `update` | v3: `findOne({ _id, userId })` → `doc.set(changes)` → `doc.save()` | Partial update (PATCH). Load-then-save makes the schema validators see the **merged** document, so changing `type` while keeping an incompatible `category` is rejected. `createdAt` is never touched. 404 if missing or someone else's. |
| `remove` | `findOneAndDelete({ _id, userId })` | **204**, or 404 |

---

## 8. Database Design

### 8.1 Collections

| Model name | Collection | File |
|---|---|---|
| `ETrackerAuth` | `etrackerauths` | [UserModel.js](server/Model/UserModel.js) |
| `Expenses` | `expenses` | [TransactionModel.js](server/Model/TransactionModel.js) |

The model **names** were kept from v1 so that existing data stays connected to the code.

### 8.2 User (`etrackerauths`)

| Field | Type | Rules | Notes |
|---|---|---|---|
| `Username` | String | required, trim, max 50 | |
| `Email` | String | required, trim, lowercase, max 254, **unique (case-insensitive collation)** | Uniqueness is enforced by the database, so the race condition is gone |
| `Password` | String | required, `select: false` | A **bcrypt hash**. It is never returned by queries unless explicitly requested. |
| `createdAt`/`updatedAt` | Date | auto | |

The fields stay PascalCase because existing documents use those names. The API exposes **camelCase** (`username`, `email`), so storage naming never leaks into the public contract.

### 8.3 Transaction (`expenses`)

| Field | Type | Rules |
|---|---|---|
| `userId` | String | required. A reference to the user's `_id`. Kept as a String so v1 documents match without a migration. |
| `description` | String | required, trim, max 100 |
| `amountPaise` *(v3)* | Number (integer) | required, min 1, max 1e11, integer validator. The API still sends and receives **rupees** (`amount`); conversion happens only at the edges. |
| `category` *(v3)* | String | default `"Other"`; must be valid for the `type` ([categories.js](server/Model/categories.js)) |
| `occurredAt` *(v3)* | Date | default now. **When it happened** — chosen by the user, used for sorting, filters and charts. |
| `type` | String | required, **enum `["Income","Expense"]`** |
| `createdAt`/`updatedAt` | Date | auto. Audit timestamps (when the record was entered); never overwritten. In v2 `createdAt` doubled as the transaction date. |

The v1 fields `date` ("D-M-YYYY") and `Time` ("H-M") were client-generated strings and were removed from the schema. Old documents may still contain them; the code ignores them harmlessly.

### 8.4 Indexes

| Index | Serves |
|---|---|
| `etrackerauths: { Email: 1 }` unique, collation strength 2 | Sign-in lookup and duplicate prevention |
| `expenses: { userId: 1, occurredAt: -1, _id: -1 }` | "My transactions, newest first", date-range filters, the count, summary and stats `$match` |
| `expenses: { userId: 1, type: 1, occurredAt: -1 }` | The same, filtered by type |
| `expenses: { userId: 1, category: 1, occurredAt: -1 }` *(v3)* | Category filter |
| `refreshtokens: { tokenHash: 1 }` unique, `{ family: 1 }`, `{ userId: 1 }`, `{ expiresAt: 1 }` **TTL** *(v3)* | Token lookup, family revocation, "sign out everywhere", and automatic deletion of expired tokens |

Without these, every list request scans the whole collection. With them, a request becomes an index range scan that returns rows already in sorted order.

### 8.5 Relationship and modelling choice
One user → many transactions, linked by **reference** (`userId`), not embedded. The reasons:
- The number of transactions per user is unbounded, and MongoDB documents are capped at 16 MB.
- Transactions are paginated and updated individually.
- Embedding would rewrite the whole user document on every change.

---

## 9. REST API Reference

**Base URL:** `http://localhost:8000/api`.

**Conventions:**
- All bodies are JSON.
- Every error has the shape `{ "error": "message" }`.
- Authenticated routes need the `et_session` cookie (access token), which the browser sends automatically when the request uses `withCredentials`. The `et_refresh` cookie is scoped to `Path=/api/auth`, so it is only ever sent to the auth routes.

### 9.1 Auth (`/api/auth`; signup/signin limited to 20 *failed* attempts per 15 min per IP)

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| POST | `/signup` | `{ username, email, password }` | **201** `{ message }` | 400 validation · 409 email taken · 429 rate limited |
| POST | `/signin` | `{ email, password }` | **200** `{ user: { id, username, email } }` + `Set-Cookie: et_session=…; Max-Age=900; Path=/; HttpOnly; SameSite=Lax` and `et_refresh=…; Max-Age=604800; Path=/api/auth; HttpOnly; SameSite=Lax` | 400 · 401 invalid credentials · 429 |
| POST | `/refresh` *(v3)* | — (refresh cookie) | **200** `{ user }` + a new cookie pair | 401 missing / expired / revoked / reused |
| GET | `/me` | — | **200** `{ user }` | 401 not signed in / expired |
| POST | `/signout` | — | **204** (refresh token revoked, both cookies cleared) | — |
| POST | `/forgot-password` *(v3)* | `{ email }` | **200** `{ message }` — identical whether or not the account exists | 400 · 429 (5/hour/IP) |
| POST | `/reset-password` *(v3)* | `{ token, password }` | **200** `{ message }`; all sessions revoked | 400 invalid/expired/used link or weak password |

### 9.2 Transactions (`/api/transactions`, all require authentication)

| Method | Path | Body / Query | Success | Errors |
|---|---|---|---|---|
| GET | `/` | `?type=All\|Income\|Expense&category=Food&q=coffee&from=ISO&to=ISO&page=1&limit=5` (limit ≤ 50) | **200** `{ items, total, page, pages, limit }` | 400 bad query · 401 |
| GET | `/stats` *(v3)* | `?months=6&tz=Asia/Kolkata` | **200** `{ months, timeZone, monthly:[{month:"2026-12",income,expense}], expenseByCategory:[{category,total}] }` | 400 · 401 |
| GET | `/export` *(v3)* | same filters as `/` | **200** `text/csv` attachment | 400 · 401 |
| GET | `/summary` | — | **200** `{ income, expense, balance, count }` | 401 |
| POST | `/` | `{ description, amount, type, category?, occurredAt? }` | **201** created transaction | 400 · 401 |
| PATCH | `/:id` | any of `{ description, amount, type, category, occurredAt }` | **200** updated transaction | 400 (bad id / body) · 401 · 404 |
| DELETE | `/:id` | — | **204** | 400 · 401 · 404 |

Other routes:
- `GET /api/health` → `{ status: "ok", db: "connected" | "disconnected" }`
- `GET /api/meta` *(v3, public)* → `{ types, categories: { Income: [...], Expense: [...] } }` — the client builds its pickers from this, so the lists live in one place
- `GET /` → `{ msg: "SERVER IS READY TO USE" }`
- Any unknown route → 404 `{ error }`

**Transaction object:**
v3 shapes every response with `toApi()`: `userId`, `__v` and the internal `amountPaise` are never exposed.
```json
{ "_id": "6b11…", "description": "Rent", "amount": 12000.5, "type": "Expense", "category": "Rent",
  "occurredAt": "2026-12-01T06:30:00.000Z", "createdAt": "2026-12-03T07:45:35.976Z", "updatedAt": "…" }
```

**Try it with curl** (a cookie jar keeps the session):
```bash
curl -X POST localhost:8000/api/auth/signup -H "Content-Type: application/json" \
     -d '{"username":"demo","email":"demo@x.com","password":"secret123"}'
curl -c jar.txt -X POST localhost:8000/api/auth/signin -H "Content-Type: application/json" \
     -d '{"email":"demo@x.com","password":"secret123"}'
curl -b jar.txt -X POST localhost:8000/api/transactions -H "Content-Type: application/json" \
     -d '{"description":"Salary","amount":50000,"type":"Income"}'
curl -b jar.txt "localhost:8000/api/transactions?type=Income&page=1"
curl -b jar.txt localhost:8000/api/transactions/summary
```

### 9.3 v1 → v2 endpoint mapping

| v1 | v2 |
|---|---|
| `POST /auth/SignUp` | `POST /api/auth/signup` |
| `POST /auth/SignIn` | `POST /api/auth/signin` (+ `/me`, `/signout`) |
| `POST /expense/getExpense` `{userId}` | `GET /api/transactions` (user from the cookie) |
| `POST /expense/getOnlyIncome` / `getOnlyExepense` | `GET /api/transactions?type=Income` / `Expense` |
| *(totals computed in the browser)* | `GET /api/transactions/summary` |
| `POST /expense/addExpense` | `POST /api/transactions` → 201 |
| `PUT /expense/updateExpense/:id` | `PATCH /api/transactions/:id` |
| `DELETE /expense/deleteExpense/:id` | `DELETE /api/transactions/:id` → 204 |

---

## 10. Frontend Deep Dive

### 10.1 Server vs Client Components
- [layout.js](client/src/app/layout.js) and [page.js](client/src/app/page.js) are **Server Components**. The layout exports `metadata` and imports the global Bootstrap CSS once.
- The providers (`AuthContext.js`, `ExpenseContext.js`) and every component under `Main` declare `"use client"`, because they use hooks and browser APIs.
- **Why the v1 `dynamic(() => import(...), { ssr: false })` is gone:**
  - v1 read `localStorage` while the module loaded, so the server rendered "signed out" while the browser rendered "signed in". That is a hydration mismatch, and `ssr:false` was the workaround.
  - v2 never reads `localStorage`. Auth starts as `"loading"` on **both** the server and the client. Both render the same spinner, and the real state arrives from `GET /api/auth/me` after mount.

### 10.2 [lib/api.js](client/src/app/lib/api.js): one configured HTTP client
```js
export const api = axios.create({ baseURL: `${API_BASE}/api`, withCredentials: true, timeout: 15000 });
// v3: on 401, refresh once (single-flight) and retry; only if that fails is the session over
api.interceptors.response.use(r => r, async err => { /* see §22.1 */ });
export function getErrorMessage(error, fallback) { /* server { error } → timeout → network → fallback */ }
```
- `withCredentials: true` is required for the browser to send and accept the cross-origin cookie.
- The **interceptor** gives one central place to react to an expired access token: it calls `POST /auth/refresh` once, retries the request, and only reports "session expired" if the refresh fails. Components never handle 401 themselves.
- `downloadFile()` *(v3)* fetches the CSV as a Blob through the same instance (so refresh-on-401 applies) and saves it with the server's filename.
- `getErrorMessage` turns any failure into a sentence a user can understand.

### 10.3 [lib/format.js](client/src/app/lib/format.js)
`Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" })` renders `₹1,00,000.00` with Indian digit grouping and correct decimals. Dates are parsed from the server's ISO strings, which every browser parses reliably. v3 adds `toDateInputValue()` (a **local** `YYYY-MM-DD` for `<input type="date">`; `toISOString()` would give yesterday's date late at night in India), `localNoon()`/`startOfLocalDay()`/`endOfLocalDay()`, `formatMonth()` and a compact `₹1.2L` formatter for chart axes.

### 10.4 Component tree

```
page.js (server)
└── AuthContextProvider
    └── TransactionProvider
        └── Main ─ status: loading → spinner │ unauthenticated → Auth │ authenticated → Expense
            ├── Auth            state: mode, successMessage
            │   ├── SignIn      controlled form; shows success/notice/error; disables while submitting
            │   └── SignUp      controlled form; client check password ≥ 6; reset via state
            │   └── ForgotPassword   (v3) email → reset link
            └── Expense         state: editingTransaction; shows the context error banner
                ├── Navigation       type filter buttons (aria-pressed), username, ThemeToggle, Sign Out
                ├── ExpenseForm key={editing?._id ?? "new"}   description, amount, type, category, date
                └── TransactionList  summary cards → <Charts/> → <FilterBar/> → rows → pages → ONE Modal
                    └── TransactionItems × ≤5   pure presentational row (amount, type, category, date)
app/reset-password/page.js (server) → ResetPassword (client)   (v3)
```

### 10.5 Component reference

**[Main.jsx](client/src/app/components/Main.jsx)**
The auth gate. It renders a spinner while the session is being checked, then `<Auth/>` or `<Expense/>`. When `SIGNED_IN` or `SIGNED_OUT` is dispatched, the screen switches automatically, with no routing involved.

**[Auth.jsx](client/src/app/components/Auth/Auth.jsx), [SignIn.jsx](client/src/app/components/Auth/SignIn.jsx), [SignUp.jsx](client/src/app/components/Auth/SignUp.jsx)**
- **Controlled** inputs: the `value` comes from state, so a reset is just `setForm(EMPTY_FORM)`. v1 cleared fields with `ref.current.value = ""`.
- Errors from the context actions are caught and shown inline (`alert alert-danger`) instead of `window.alert`.
- Submit buttons are disabled while a request is in flight, which prevents double submits.
- After sign-up, `Auth` switches to Sign In and shows "Account created. Please sign in."
- When the session expires, `SignIn` shows the context's `notice`.
- Proper `autoComplete` values (`email`, `current-password`, `new-password`) let password managers work.

**[Expense.jsx](client/src/app/components/Expense.jsx)**
Holds the only shared UI state left outside the contexts: `editingTransaction`, the whole object or `null`. It renders the dismissible error banner from `ExpenseContext`. `handleDeleted(id)` leaves edit mode if the transaction being edited is deleted.

**[ExpenseForm.jsx](client/src/app/components/ExpenseForm.jsx)**
- **Resetting state with `key`.** The parent renders `<ExpenseForm key={editing?._id ?? "new"} …/>`. When the user picks another transaction, or finishes or cancels editing, the key changes and React **remounts** the form with fresh initial state from props. This is the idiomatic React way to reset a component, and it avoids a "sync props into state" `useEffect`.
- It validates on the client (non-empty description, amount > 0) **and** the server validates again. The client check is for UX; the server check is for security.
- It sends **only** `{ description, amount, type, category, occurredAt? }`. The server supplies `userId`, so an update can never change who owns the transaction. *(v3)* The date is sent only when it differs from the original (or isn't today on a new entry); a past day is sent as **local noon**, so the calendar day can't shift across time zones. The category list follows the type, and switching type keeps the category only if it is still valid.
- Edit mode has an explicit **Cancel** button, and the submit button reads **Save Changes**. This replaced v1's `confirm()` dialog, which left the form in a confusing state when cancelled.
- While a save is in flight, the inputs and buttons are **disabled**. Otherwise anything typed during the save would be wiped when the form resets. The browser audit caught this (B20).

**[Navigation.jsx](client/src/app/components/Navigation.jsx)**
Real `<button>`s with `aria-pressed` and an active style, replacing v1's clickable `<h5>`s, which weren't keyboard accessible. It also shows the username and the Sign Out button. v1's no-op "Go To Home" link was removed.

**[TransactionList.jsx](client/src/app/components/TransactionList.jsx)**
- Renders exactly what the server returns. It does no sorting or slicing.
- The summary cards use `summary` from `/summary`.
- Page buttons appear when `pages > 1`, with `aria-current="page"`.
- While loading, the list dims (`aria-busy`).
- There is **one** delete modal for the whole list (`pendingDelete` state). v1 mounted one hidden modal per row. Delete errors are shown inside the modal.

**[TransactionItems.jsx](client/src/app/components/TransactionItems.jsx)**
A purely presentational row. It formats the currency and date and reports intent upwards through `onEdit(item)` and `onRequestDelete(item)`.

**[Modal.jsx](client/src/app/components/Modal.jsx)**
- Rendered **only while open**.
- **Portalled to `<body>`** with `createPortal`. This matters because `.transaction:hover` applies a CSS `transform`, and a transformed ancestor becomes the containing block for `position: fixed` descendants. The v1 modal, rendered inside the row, could be positioned and clipped relative to that row.
- Has `role="dialog"`, `aria-modal` and `aria-label`, and takes focus when opened.
- **Escape** or a **backdrop click** closes it.

### 10.6 Styling
- Bootstrap is loaded globally from `layout.js`, and component CSS is imported as side effects (`import "./Style.css"`).
- **CSS scoping fixes:**
  - `Auth.css` used bare `h2`, `form`, `label`, `input` and `button` selectors, which restyled **every** button and input in the app, including the dashboard. They are now scoped under `.formcomponent`.
  - Classes that collided with Bootstrap were renamed: `.modal` → `.app-modal`, `.container` → `.transaction-panel`, and the global `.btn-warning` override is now scoped to `.transaction-buttons`.
  - Typos were fixed (`.contianer-fluid` → `.pagination-bar`).
  - Row actions also appear on `:focus-within`, for keyboard users.

---

## 11. State Management Design

### 11.1 Why Context + `useReducer`
- There are two global slices with simple transitions.
- A reducer gives Redux-style **pure functions** and **named actions** without adding a dependency.
- Async work lives in the providers, much like thunks.

v2 adds the performance and correctness pieces v1 lacked:
- Action functions are wrapped in `useCallback` so their identities are stable.
- The context value is wrapped in `useMemo`, so consumers only re-render when state actually changes.
- Custom hooks (`useAuth()`, `useTransactions()`) throw a clear error when used outside their provider.

### 11.2 `AuthContext` — [AuthContext.js](client/src/app/Context/AuthContext.js)

```
State:   { status: "loading" | "authenticated" | "unauthenticated", user: {id, username, email} | null, notice }
Actions: SESSION_RESTORED · SIGNED_IN   → authenticated
         SIGNED_OUT                     → unauthenticated (optional notice)
         SESSION_EXPIRED                → unauthenticated + "Your session has expired" (only if we were authenticated)
Effects: on mount GET /auth/me (with a cancellation flag); register the 401 interceptor handler
Exposes: status, user, notice, signUp(), signIn(), signOut()     (actions throw on failure)
```
- The reducer is **pure**: it has no `localStorage` writes, unlike v1.
- Persistence is the server's httpOnly cookie, so there is nothing to keep in browser storage.

### 11.3 `ExpenseContext` — [ExpenseContext.js](client/src/app/Context/ExpenseContext.js)

```
State:  filters {type, category, q, from, to}, page, reloadKey, items, total, pages, summary, stats, meta, loading, error
Actions: SET_FILTERS (merge; → page 1; changing type clears category) · SET_PAGE · RELOAD (reloadKey+1, optional page) · LIST_START · LIST_SUCCESS (server may clamp page)
         SUMMARY_SUCCESS · STATS_SUCCESS · META_SUCCESS · REQUEST_FAILED · CLEAR_ERROR · RESET (on sign-out)
Effects: [filters, page, reloadKey] → GET /transactions      (with an `ignore` flag against stale responses)
         [reloadKey]                → GET /transactions/summary + GET /transactions/stats (browser time zone)
         [signed in]                → GET /meta
Exposes: state + setFilter (type), setFilters, resetFilters, setPage, clearError, createTransaction, updateTransaction, deleteTransaction, exportCsv
```

**The key design idea: declarative re-fetching with `reloadKey`.**
- Mutations don't patch the local array. They call the API, then dispatch `RELOAD`, which increments `reloadKey`.
- The effects depend on `reloadKey`, so the current page **and** the totals are re-fetched exactly once.
- Because the server owns sorting, filtering, pagination and totals, the UI is **correct by construction**.
- v1's local patching caused several bugs:
  - A new Income item appeared in the "Expense only" list.
  - The totals followed the filter.
  - Items landed on the wrong page.
- After `create`, `RELOAD` jumps to page 1, because the newest item appears first.

**Race condition handling.** Suppose the user clicks "Income" and then quickly "Expense". Two requests are in flight and could return in either order. Each effect run has its own `ignore` variable, which its cleanup sets to `true`. A response from a superseded request is dropped, so it can never overwrite newer data.

### 11.4 Where each piece of state lives

| State | Location | Why |
|---|---|---|
| Session status and user | `AuthContext` (+ the server's cookie) | Needed app-wide; the source of truth is the server |
| Filter, page, list data, summary, loading, error | `ExpenseContext` | Shared by Navigation, the list and the form actions; the fetch logic needs them together |
| Transaction being edited | `Expense.jsx` | Shared only by two siblings, so it is lifted to their nearest parent |
| Form fields, submitting, form error | Each form | Local UI state |
| Pending delete / modal | `TransactionList` | Local UI state |
| Formatted values | Derived at render time | Never duplicated into state |

---

## 12. End-to-End Workflows

### 12.1 Sign In and session restore
```mermaid
sequenceDiagram
  actor U as User
  participant SI as SignIn.jsx
  participant AC as AuthContext
  participant API as Express
  participant DB as MongoDB
  Note over AC: page load: status = "loading" (spinner)
  AC->>API: GET /api/auth/me (cookie, if any)
  alt valid cookie
    API-->>AC: 200 { user } → SESSION_RESTORED → dashboard
  else no/expired cookie
    API-->>AC: 401 → SIGNED_OUT → SignIn screen
  end
  U->>SI: email + password
  SI->>AC: signIn(form)
  AC->>API: POST /api/auth/signin
  API->>API: validate types (objects such as {$ne:null} → 400)
  API->>DB: findOne({Email}) collation ci, +Password
  API->>API: bcrypt.compare (or legacy plaintext → rehash)
  alt valid
    API-->>AC: 200 {user} + Set-Cookie et_session (15 min) + et_refresh (7 days, Path=/api/auth), both HttpOnly, SameSite
    AC->>AC: SIGNED_IN → Main renders Expense
  else invalid
    API-->>SI: 401 "Invalid email or password" → inline error
  end
```

### 12.2 Loading the dashboard
1. `status` becomes `"authenticated"`, and both `ExpenseContext` effects fire.
2. `GET /api/transactions?page=1&limit=5` returns the first page, newest first.
3. `GET /api/transactions/summary` returns the totals over everything.
4. `GET /api/transactions/stats?months=6&tz=<browser zone>` returns the chart data, and `GET /api/meta` the category lists.
5. Clicking "Show Only Expenses" dispatches `SET_FILTERS({ type: "Expense" })`, which also sets `page = 1` and clears the category filter. Typing in search (debounced 300 ms), picking a category or a date range works the same way. The list effect re-runs with the new query; the summary and charts do **not** change.

### 12.3 Add, edit and delete
```
ADD     ExpenseForm validates → createTransaction({description, amount, type, category, occurredAt?})
        → POST /api/transactions → 201 → RELOAD(page 1) → list + summary re-fetched → form reset
EDIT    Row "Update" → setEditingTransaction(item) → ExpenseForm remounts (key) pre-filled
        → PATCH /api/transactions/:id {changed fields} → 200 → RELOAD → onFinishEditing() → form back to "add"
        (Cancel → onFinishEditing() → form remounts empty)
DELETE  Row "Delete" → pendingDelete=item → Modal → Confirm → DELETE /api/transactions/:id → 204
        → RELOAD (the server clamps the page if it is now empty) → onDeleted(id) (leave edit mode if needed)
ERRORS  any failure → message shown inline (form / modal) or in the dashboard banner
```

### 12.4 Session expiry and sign out
- **Access-token expiry (v3):** every 15 minutes the next API call returns 401; the interceptor calls `/auth/refresh`, gets a new pair of cookies and retries. The user notices nothing.
- **Real expiry:** if the refresh token is also gone (7 days idle, signed out elsewhere, password reset, or reuse detected), the refresh returns 401, the interceptor dispatches `SESSION_EXPIRED`, and the Sign In screen appears with "Your session has expired. Please sign in again."
- **Sign out:** `POST /api/auth/signout` revokes the refresh token in the database and clears both cookies, then `SIGNED_OUT`, then `ExpenseContext` resets, so the next user never sees stale data.

---

## 13. Design Principles and Patterns Used

| Principle / Pattern | Where | Explanation |
|---|---|---|
| **Separation of concerns / layering** | Routes → middleware → controllers → validators → models | Each layer has one reason to change |
| **Single source of truth** | Server owns data, sorting and totals; controlled inputs own form values | No duplicated state that can drift out of sync |
| **Defence in depth** | Type validation **and** `sanitizeFilter`; client **and** server validation; schema rules **and** validator rules | One layer failing doesn't create a hole |
| **Least privilege / deny by default** | Every transaction route behind `requireAuth`; every query scoped by `userId`; whitelisted fields | Access must be granted explicitly |
| **Fail fast** | `config.assertValid()`, exit if the DB connection fails | Problems surface at startup, not under load |
| **Centralised cross-cutting concerns** | One error handler, one auth middleware, one Axios instance, one config file | Change something once, it applies everywhere |
| **Consistent contracts** | Every error is `{ error }` with a correct status code; RESTful URLs | Clients branch on status codes, not magic strings |
| **Provider + custom hooks** | `useAuth()`, `useTransactions()` | Dependency injection for React, with a clear error when misused |
| **Flux / pure reducers** | Both contexts | Predictable, testable state transitions |
| **Declarative data fetching** | `reloadKey` + effect dependencies | "What should be on screen" is described by state; effects keep it in sync |
| **Reset with `key`** | `ExpenseForm` | Idiomatic component reset without sync effects |
| **Composition** | `Modal` with `children`; one form for create and update | Reuse without inheritance |
| **Presentational vs container** | `TransactionItems` is pure; `Expense`/`TransactionList` coordinate | Simple, reusable leaves |
| **Accessibility** | Buttons not clickable headings, `aria-*`, focus handling, keyboard paths | Usable by everyone |
| **Testability** | `createApp()` factory, in-memory DB | Fast, isolated, real integration tests |
| **12-Factor configuration** | Environment variables + `.env.example` | The same build runs in every environment |

---

## 14. Fix Log: What Was Fixed in v2 and Why It Matters

> **How to use this section in an interview.** Every row is a self-contained story: **the problem → why it was dangerous → what I changed → how I verified it**. Interviewers love *"tell me about a bug you found"* and *"how did you secure your app?"*, and this table answers both. The IDs (S1, B1, …) match the issue list in v1 of this document.

### 14.1 Scoreboard

| Category | Issues fixed | Highlights |
|---|---|---|
| Security | **9 original + 7 found during the fix and audit** | bcrypt, JWT httpOnly cookie, ownership checks, NoSQL injection, rate limiting, helmet |
| Functional bugs | **14 original + 8 found during the fix and audit** | Correct sort across pages, totals independent of filter, update keeps the date, race conditions, mobile layout |
| Architecture and code quality | **15+** | REST API, central error handling, fail-fast startup, pure reducers, memoised context, tests |
| Dependencies | — | Server: **0 known vulnerabilities**. Next.js 14.2.3 → 14.2.35. Unused packages removed. |
| Tests | 0 → **20 automated API tests** + a 28-workflow browser audit | Every security fix has a test that proves it |

### 14.2 Security fixes

| ID | v1 problem | Risk | v2 fix | Proof (test) |
|---|---|---|---|---|
| **S1** | Passwords stored in **plaintext** | A database leak exposes every password, and people reuse passwords | `bcrypt.hash(pw, 12)` on sign-up and `bcrypt.compare` on sign-in. **Legacy plaintext passwords are migrated transparently** on the next successful login. `Password` has `select: false`. | "sign-up stores a bcrypt hash"; "legacy plaintext passwords still work and are upgraded" |
| **S2** | No authentication: the server trusted `userId` sent in the request body (**IDOR**) | Anyone could read any user's data by sending their id | JWT signed with `HS256` and stored in an **httpOnly cookie**. The `requireAuth` middleware verifies it and sets `req.userId`. The client never sends a user id. | "all transaction routes require authentication"; "tampered cookie rejected" |
| **S3** | Update/delete by `_id` with no ownership check | Any transaction could be changed or deleted by anyone | Queries use `{ _id, userId: req.userId }`; someone else's id gets **404**, which doesn't reveal that it exists | "users cannot read, update or delete each other's transactions" |
| **S4** | **NoSQL injection**: `{"Email":{"$ne":null},"Password":{"$ne":null}}` logged in as the first user | Full account takeover without credentials | ① type validation (an object is not a string → 400); ② `mongoose.set("sanitizeFilter", true)`; ③ the password is never part of a query (fetch by email, then compare the hash) | "NoSQL injection payload cannot bypass login" (400, no cookie) |
| **S5** | **Mass assignment**: `new Model(req.body)` and `findByIdAndUpdate(id, req.body)` | A client could set `userId` and move data between accounts | `validateTransaction` whitelists `description`, `amount` and `type`; `userId` always comes from the token | "create … ignores a client-supplied userId" |
| **S6** | No validation, no enum, update skipped validators | Negative amounts, `type: "Banana"`, empty strings | Type-checked validators + schema `enum`/`min`/`max`/`maxlength` + `runValidators: true` | "create validates input"; "update is … validated" |
| **S7** | Email uniqueness checked only in code; case-sensitive | Duplicate accounts through a race or different casing | **Unique index with case-insensitive collation**; duplicate-key error `11000` → 409; emails lowercased | "duplicate emails are rejected case-insensitively with 409" |
| **S8** | No rate limiting, no security headers | Brute-force logins; missing browser hardening | `express-rate-limit` on sign-up/sign-in: 20 **failed** attempts per 15 min per IP (successful logins are not counted, so real users are never locked out); `helmet()` | "security headers are set by helmet" |
| **S9** | Identity kept in `localStorage` | XSS can read it, and a user could edit it in DevTools | Nothing auth-related in `localStorage`; the session is an **httpOnly** cookie that JavaScript cannot read | Live check: `Set-Cookie: …; HttpOnly; SameSite=Lax` |
| S10 *(new)* | Different responses for "no such email" and "wrong password" | **User enumeration** | The same 401 message, plus a dummy bcrypt compare to equalise timing | "wrong password and unknown email both return the same 401" |
| S11 *(new)* | Unlimited request body size | Memory exhaustion through huge payloads | `express.json({ limit: "10kb" })` → 413 | — |
| S12 *(new)* | (would apply to any JWT) algorithm not pinned | Algorithm-confusion attacks | `jwt.verify(..., { algorithms: ["HS256"] })` | — |
| S13 *(new)* | Passwords longer than 72 bytes silently truncated by bcrypt | Two different long passwords could match | Validator rejects passwords over 72 bytes | — |
| S14 *(new)* | No secret strength check | A weak or missing JWT secret in production | `assertValid()`: a secret is required, and must be ≥ 32 chars in production | Startup refuses without config |
| S15 *(new)* | Vulnerable dependency versions (mongoose, express internals, axios, next) | Known CVEs | `npm audit fix`; Next.js → 14.2.35; the server now reports **0 vulnerabilities** | `npm audit` |
| S16 *(audit)* | The rate limiter counted **successful** logins too | A real user signing in often (or a shared office IP) could be locked out | `skipSuccessfulRequests: true`: only failed attempts count, which is what a brute-force defence should measure | `rateLimit.test.js`: 5 successes pass, then the 4th failure gets 429 |

#### Deep dive: the NoSQL injection (S4)
```js
// v1 — attacker sends {"Email":{"$ne":null},"Password":{"$ne":null}}
UserAuthModel.findOne({ $and: [{ Email: Email }, { Password: Password }] });
// becomes: "email is not null AND password is not null" → matches the FIRST user → logged in.

// v2 — three independent layers
const { email, password } = validateSignIn(req.body);   // ① typeof email !== "string" → 400
mongoose.set("sanitizeFilter", true);                    // ② operators in filters become literals
const user = await User.findOne({ Email: email })...;    // ③ password never in the query
const ok = await bcrypt.compare(password, user.Password);
```

#### Deep dive: from "trust the client" to real authorisation (S2 + S3)
```js
// v1 — the browser says who it is, and the server believes it
exports.getExpense = async (req, res) => {
  const { userId } = req.body;                  // attacker-controlled
  res.send(await TransactionModel.find({ userId }));
};
exports.deleteExpense = (req, res) => TransactionModel.findByIdAndDelete(req.params.id); // anyone's

// v2 — identity comes from a signed token; every query is scoped to it
transactionRouter.use(requireAuth);             // verifies the JWT cookie → req.userId
Transaction.find({ userId: req.userId, ...});
Transaction.findOneAndDelete({ _id: req.params.id, userId: req.userId }); // other users' ids → 404
```

### 14.3 Functional bug fixes

| ID | v1 bug | User impact | Root cause | v2 fix |
|---|---|---|---|---|
| **B1** | "Newest first" only within a page; page 1 showed the **oldest** five | A confusing, wrong history order | The client sliced the array *before* sorting it | The server sorts by `createdAt` desc, **then** paginates (`sort → skip → limit`) |
| **B2** | Same-day transactions in arbitrary order | Wrong order within a day | Only the `D-M-YYYY` string was compared | Sort on the full `createdAt` timestamp, with `_id` as a tiebreaker |
| **B3** | Editing a transaction **reset its date to now** | Lost historical dates | The update payload re-sent `date`/`Time` | PATCH sends only `description`/`amount`/`type`; `createdAt` is immutable (test: "keeps the original createdAt") |
| **B4** | Totals followed the filter ("Income only" showed ₹0 expenses) | Misleading balance | Totals were computed from the filtered list | Separate `/summary` endpoint using a `$group` aggregation over all transactions |
| **B5** | Adding while filtered appended to the wrong list | An Income item showed under "Expense only" | The reducer appended without checking the filter | After any mutation, re-fetch the current view (`RELOAD`) |
| **B6** | The page didn't reset on filter change or after deleting the last item on a page | "No transactions" while data existed | `currentPageNumber` was never reset or clamped | `SET_FILTER` sets page 1; the server **clamps** `page` to the last existing page |
| **B7** | `₹ 12.5.00` for decimal amounts | Broken currency display | `{amount}.00` string concatenation | `Intl.NumberFormat("en-IN", { currency: "INR" })`; the server rounds to 2 dp |
| **B8** | Date parsing differed between browsers | `Invalid Date` in some browsers | `new Date("2026-12-3")` is a non-ISO string | The server stores real Dates; the client parses ISO `createdAt` |
| **B9** | A DB error during sign-in/sign-up **crashed the server** | Total outage | No `try/catch` in async Express 4 handlers → unhandled rejection | `asyncHandler` + central `errorHandler` |
| **B10** | Cancelling the update `confirm()` left stale values in "Add" mode | Accidental duplicate entries | Edit state and fields were reset inconsistently | An explicit Cancel button; the form resets via the `key` remount |
| **B11** | Corrupt `localStorage` JSON crashed the app on load | White screen | `JSON.parse` at module load | `localStorage` is no longer used |
| **B12** | Sign-out ran `localStorage.clear()` and reloaded the page | Wiped unrelated data; heavy-handed | No sign-out action | `POST /signout` clears the cookie; `SIGNED_OUT` + `RESET` actions, no reload |
| **B13** | Errors only went to `console.log`; no loading states | Silent failures; double submits | Context functions swallowed errors | Actions throw; inline messages, a dashboard banner, spinners, disabled buttons, friendly network/timeout messages |
| **B14** | `item.type.toLowerCase()` crashed on a missing type | Crash on bad data | No schema enum, unsafe access | Schema enum + validator; the class name is derived safely |
| B15 *(new)* | **Global CSS leak**: `Auth.css` styled every `button`/`input`/`h2` in the app | The dashboard looked different depending on whether Auth.css had loaded | Unscoped element selectors | All selectors scoped under `.formcomponent` |
| B16 *(new)* | Class collisions with Bootstrap (`.modal`, `.container`, `.btn-warning`) | Fragile styling that depended on CSS load order | Reused framework class names | Renamed to `.app-modal`, `.transaction-panel`, and scoped overrides |
| B17 *(new)* | The modal could be mispositioned or clipped | The dialog appeared inside a scrolled or hovered row | `position: fixed` inside an ancestor with `transform` (`.transaction:hover`) | Modal **portalled** to `<body>`; only one modal for the list |
| B18 *(new)* | **Race condition** when switching filters quickly | An older response could overwrite a newer one | No cancellation of stale requests | A per-effect `ignore` flag drops superseded responses |
| B19 *(new)* | Server ran "up" without a database | Every request hung for about 10 s, then failed | `connectDB` errors were only logged | Await the connection; exit on failure; `/api/health` reports the DB state |
| B20 *(audit)* | Typing the next transaction while the previous one was still saving got **wiped** | Lost input for fast users | The form reset its fields when the save finished, overwriting anything typed meanwhile | Inputs are `disabled` while submitting (found by the browser audit, not the API tests) |
| B21 *(audit)* | Mobile layout: summary cards at half width; row buttons overflowing the card | Broken look on phones | A 2-column grid with a single child; desktop `margin-left` kept alongside `width: 100%` | Full-width grid with 2 × 2 cards; margin removed on mobile. The edit button label became "Save Changes" so it no longer wraps |
| B22 *(audit)* | Sign Out logged an unhandled promise rejection when offline | Console error; sloppy error handling | `try/finally` without `catch` re-threw the network error | `catch` the failure; still sign out locally |

### 14.4 Architecture and code-quality improvements

| Area | v1 | v2 | Benefit |
|---|---|---|---|
| API design | Verbs in URLs, POST for reads, plain-text errors returned with 200 | RESTful resources, GET/POST/PATCH/DELETE, `{ error }` + correct status codes (201/204/400/401/404/409/413/429) | Standard, cacheable, machine-readable; clients branch on status codes |
| Error handling | Scattered `try/catch`, some missing | `HttpError` + `asyncHandler` + one `errorHandler` | No crashes, consistent responses, no leaked internals |
| Configuration | `process.env` read in several files | `config/config.js` with defaults and validation | One place to look; fail fast |
| Startup | DB connection not awaited | Validate → connect → listen → graceful shutdown | Reliable deploys and restarts |
| Testability | `index.js` connected and listened on import | `createApp()` factory | Integration tests without a real server |
| Pagination | Downloaded everything, sliced in the browser | `skip/limit` + count on the server with indexes | Scales with data size |
| Filtering and totals | JavaScript `.filter()` on the server; totals in the browser | MongoDB query filter + `$group` aggregation | Less memory and network; correct regardless of filter |
| Reducers | `localStorage` write inside a reducer (impure) | Pure reducers | Predictable; safe under StrictMode |
| Context performance | New value object every render; functions recreated | `useCallback` + `useMemo` | Fewer re-renders; stable effect dependencies (no missing-deps hack) |
| Hydration | `dynamic(..., { ssr:false })` workaround | The same `"loading"` state on server and client | Simpler; pages can be Server Components |
| Forms | Mix of uncontrolled inputs with refs and controlled inputs | All controlled; reset with `key` | One mental model |
| Accessibility | Clickable `<h5>`/`<span>`, modal without ARIA | Buttons, `aria-pressed`/`aria-current`/`aria-busy`, dialog role, focus, Escape, keyboard toggles | Usable with a keyboard and screen readers |
| Data model | Client-generated date strings, no enum, no indexes | Server timestamps, enum, min/max, compound indexes | Correct and fast |
| Naming | `ExpnseController`, `getOnlyExepense`, "founded", `Time` vs `date` | Consistent `User*`/`Transaction*` naming, camelCase API | Readable |
| Dead code and dependencies | 3 dead files, unused boilerplate, 9 unused packages, `body-parser` | Removed; `express.json()`; nodemon in devDependencies | Smaller, clearer, smaller attack surface |
| Repository hygiene | `.gitignore` with UTF-16 lines, no `.env.example` | Clean `.gitignore`, `.env.example` for both apps | Easy onboarding; secrets stay out of git |
| Tests | None | 20 API tests + a 28-workflow browser audit | Regressions get caught; every fix is proven |

### 14.5 Backward compatibility (how existing data keeps working)
Production systems can't break existing users, so the fix was designed to work with the v1 data already in the database:
- **Collection names unchanged** (`ETrackerAuth` → `etrackerauths`, `Expenses` → `expenses`).
- **User field names unchanged** (`Username`, `Email`, `Password`). The API maps them to camelCase.
- **`userId` stays a String**, so existing transactions still match their owners.
- **Plaintext passwords are upgraded on login** rather than invalidated.
- **Old `date`/`Time` fields are ignored.** Every v1 document already has `createdAt`, because v1 also used `timestamps: true`, so sorting and display work for old records.
- One manual check: if the v1 data contains two accounts whose emails differ **only by letter case**, the new unique index cannot be built. Mongoose logs an index error at startup. De-duplicate those accounts once.

### 14.6 Trade-offs made deliberately (be ready to defend them)

| Decision | Alternative | Why this choice |
|---|---|---|
| Re-fetch after each mutation | Patch local state (optimistic or manual) | One extra small request in exchange for guaranteed consistency across pagination, filters and totals. Optimistic UI is a later optimisation. |
| JWT in an httpOnly cookie | JWT in `localStorage` + `Authorization` header | Immune to token theft through XSS. CSRF is handled by `SameSite=Lax`, a CORS allow-list, and JSON-only bodies, which force a preflight. |
| Short stateless access JWT + stateful refresh token *(v3)* | Server-side sessions (Redis) for every request | Most requests verify a signature with no database lookup; revocation happens at refresh time, so a stolen access token is useful for at most 15 minutes. |
| Offset pagination (`skip/limit`) | Cursor pagination (`createdAt < last`) | The UI shows numbered pages, which need offsets. Cursor pagination is better for infinite scroll or very deep pages. |
| `bcryptjs` (pure JS) | Native `bcrypt` or Argon2 | Installs anywhere without compilers. Slightly slower, which is acceptable at 12 rounds. |
| Hand-written validators | Zod / Joi | No dependency and fully explainable. Zod would be the choice for a larger API, or to share schemas with the client. |
| Integer paise *(v3)* | `Decimal128` | Integers are exact for sums, fast, and natively supported by `$sum`; `Decimal128` complicates JSON and arithmetic in JS. A startup migration converted old data. |

---

## 15. Known Limitations and Future Roadmap

These items are honest gaps, each with the fix. Raising them yourself shows maturity. **v3 resolved L1, L3, L7, L8, L9 and most of L10** — see [§22](#22-v3-new-features-and-how-each-one-works).

| # | Limitation | Why it matters | Recommended fix |
|---|---|---|---|
| ~~L1~~ ✅ v3 | **JWTs can't be revoked early.** Signing out clears the cookie, but a copied token stays valid for up to 24 h. A deleted user's token still works on transaction routes until it expires. | Session hijack window | Short-lived access token (15 min) + rotating refresh token, or a `tokenVersion` field on the user checked by `requireAuth` |
| L2 | CSRF relies on `SameSite=Lax` + CORS + JSON bodies | With `COOKIE_SAMESITE=none` (cross-site deployments) a forged `POST /signout` would succeed. It has no body, so it skips JSON validation. | Add a CSRF token (double-submit cookie) when deploying cross-site |
| ~~L3~~ ✅ v3 | Money stored as a floating-point Number | `0.1 + 0.2 ≠ 0.3` in binary floating point | Store integer paise (or `Decimal128`) with a one-time migration |
| L4 | Offset pagination | `skip` slows down at very deep pages | Cursor pagination if the history grows large |
| L5 | `userId` stored as a String | Can't use `populate`; slightly larger indexes | Migrate to `ObjectId` with `ref: "ETrackerAuth"` |
| L6 | The rate limiter uses in-memory storage | Each server instance counts separately | `rate-limit-redis` store when scaling horizontally |
| L11 *(v3)* | No "active sessions" screen; refresh-token reuse is detected but not reported to the user | The user can't see or revoke individual devices | List the user's refresh-token families with user-agent/IP; email on reuse detection |
| L12 *(v3)* | Search uses an unanchored, case-insensitive regex | Can't use an index, so it scans that user's documents | Fine at personal scale; a MongoDB text index or Atlas Search for large histories |
| L13 *(v3)* | Password-reset email is sent fire-and-forget | If SMTP fails, the user isn't told | Queue with retries (BullMQ) and monitoring |
| ~~L7~~ ✅ v3 | **Next.js 14 still has advisories** that are only fixed in Next 15/16 | `npm audit` flags `next` and its bundled `postcss` | Plan a major upgrade (Next 15+ with React 19); the code uses no deprecated APIs that would block it |
| ~~L8~~ ✅ v3 | No committed frontend tests and no CI. ESLint is configured, and a 28-step Playwright browser audit was run, but it is not yet part of the repo. | UI regressions aren't caught automatically on every change | Commit the Playwright suite under `e2e/`, add React Testing Library tests for the reducers, and a GitHub Actions workflow running `npm test`, `next lint` and `next build` on every push/PR |
| ~~L9~~ ✅ v3 | The transaction date is always "now" | Can't record past expenses | Optional `occurredAt` Date field with a date picker; sort by it |
| ~~L10~~ ✅ v3 (except budgets) | No categories, budgets, charts, export or password reset | Feature scope | Done in v3: categories, charts, CSV export, password reset. **Still open: budgets** (per-category monthly limits + alerts) |

---

## 16. Interview Preparation: Questions and Model Answers

### A. Project overview

**Q1. Describe your project.**
> Use the [pitch in §1](#1-project-summary-the-60-second-pitch). Cover the problem, the stack, the architecture, the key features, and the v2 hardening story.

**Q2. Walk me through what happens when a user adds an expense.**
> 1. `ExpenseForm` validates the input and calls `createTransaction({description, amount, type, category, occurredAt?})` from the context. (`occurredAt` is omitted for today, so the server stamps the exact time.)
> 2. Axios sends `POST /api/transactions` with the session cookie (`withCredentials`).
> 3. On the server, the request passes through helmet, then CORS, then the JSON parser, then cookie-parser, then `requireAuth`, which verifies the JWT and sets `req.userId`.
> 4. The controller validates and whitelists the body and calls `Transaction.create({...data, userId: req.userId})`. Mongoose validates it against the schema (enum, min) and inserts it.
> 5. The server returns **201**.
> 6. The context dispatches `RELOAD` with page 1. Both effects re-fetch, so the list (newest first) and the totals update.
> 7. The form clears.
>
> Any error is shown inline with the server's message.

**Q3. What was the most challenging part?**
> The security redesign while staying compatible with existing data. I had to move from client-trusted user ids to JWT cookies without breaking existing accounts. That led to the transparent plaintext-to-bcrypt migration on login and the decision to keep the collection and field names. On the front end, the tricky part was eliminating state drift: v1's local array patching caused four separate bugs. Moving pagination, filtering and totals to the server, and re-fetching declaratively with a `reloadKey`, fixed all four at once.

### B. Frontend / React / Next.js

**Q4. Why Next.js?**
> Zero-config tooling, the Server/Client Component split, font optimisation, and a straightforward deployment path to Vercel. The layout and page are Server Components. The interactive parts are Client Components because the dashboard is private and fully interactive.

**Q5. What is hydration, and how did you avoid mismatches?**
> Hydration is React attaching to server-rendered HTML, and it expects the first client render to match that HTML. v1 read `localStorage` while loading, so the server and client rendered different screens, and it had to disable SSR for the app. In v2 the session lives in an httpOnly cookie and the client starts in a `"loading"` state on both sides. The server and client both render a spinner, then `GET /auth/me` resolves the real state after mount. That's why the `ssr:false` workaround could be removed.

**Q6. Why Context + useReducer instead of Redux?**
> Two small slices with clear transitions. `useReducer` gives Redux's pure reducers and named actions without a dependency. I memoised the context value and the action functions, so consumers don't re-render unnecessarily. For a bigger app I'd use Redux Toolkit or Zustand for client state and React Query or RTK Query for server state.

**Q7. Explain the `reloadKey` pattern.**
> Mutations don't edit the local list. They dispatch `RELOAD`, which increments `reloadKey`. The list and summary effects depend on it, so they re-fetch exactly once. The server owns sorting, filtering, pagination and totals, so whatever comes back is correct by construction. It's declarative: state describes what should be shown, and effects keep the screen in sync.

**Q8. How do you handle race conditions in data fetching?**
> Each effect run creates a local `ignore = false`, and its cleanup sets it to `true`. When the filter changes, React runs the cleanup for the previous run before starting the next one. The older request's response arrives with `ignore === true` and is discarded. An AbortController would also cancel the network request itself. React Query handles this automatically.

**Q9. Why does `ExpenseForm` receive a `key`?**
> Changing a component's `key` makes React unmount it and mount a new instance, which resets all of its internal state. I use `key={editing?._id ?? "new"}`, so selecting another transaction, finishing an edit or cancelling one gives a fresh form initialised from props. The alternative is a `useEffect` that copies props into state, which causes an extra render and is a known anti-pattern.

**Q10. Why are reducers pure, and what did v1 get wrong?**
> Reducers must be deterministic and free of side effects so that state changes are predictable and safe if React calls them twice, which StrictMode does. v1 wrote to `localStorage` inside the `SIGN_IN` case. In v2 the reducers only compute state; side effects live in effects and the action functions.

**Q11. Controlled vs uncontrolled components?**
> All forms are now controlled: `value` comes from state, and `onChange` updates it. That makes pre-filling for edits and resetting trivial. v1's SignUp used uncontrolled inputs and cleared them with refs, which left React state and the DOM out of sync.

**Q12. Why `useCallback` and `useMemo` in the providers?**
> Without them, every provider render creates a new `value` object and new function identities, so every consumer re-renders. Effects that list those functions as dependencies would also loop. Memoising keeps identities stable, which is why v2 doesn't need v1's eslint-disable-style missing dependencies.

**Q13. How does the modal work, and why a portal?**
> It renders only while open, through `createPortal` into `<body>`. Portalling matters because a CSS `transform` on an ancestor, such as our row hover effect, turns that ancestor into the containing block for `position: fixed`. A modal rendered inside the row would be positioned and clipped relative to it. It also has `role="dialog"` and `aria-modal`, takes focus, and closes on Escape or a backdrop click.

**Q14. How does the UI react when the session expires?**
> The Axios response interceptor calls a handler registered by `AuthContext` whenever any request returns 401. If the user was authenticated, the reducer moves to `unauthenticated` with a notice, so the Sign In screen shows "Your session has expired". `ExpenseContext` resets so no stale data remains.

**Q15. How are errors and loading shown?**
> Context actions throw, and the component that started the action catches the error and shows `getErrorMessage(err)`. That gives the server's `{error}` message, a timeout message, or "cannot reach server". Forms disable their buttons while submitting. The list dims with `aria-busy` while loading. Fetch errors appear in a dismissible dashboard banner.

### C. Backend / Node / Express

**Q16. Explain the backend architecture.**
> `index.js` validates the config, connects to Mongo and starts listening. `app.js` builds the middleware pipeline: helmet, CORS, JSON parser, cookie-parser, logging, then routers, then 404, then the error handler. Routers map RESTful URLs to controllers, behind `requireAuth` for transactions and a rate limiter for auth. Controllers validate input with type-checked validators, call Mongoose models, and throw `HttpError` for expected failures. One error handler turns every error into `{ error }` with the right status code.

**Q17. Why does middleware order matter?**
> Express runs middleware in registration order. helmet comes first so every response gets security headers. CORS must answer preflights before the routes. Body and cookie parsing must happen before handlers read `req.body` and `req.cookies`. The error handler must be registered last, because Express sends errors to the next 4-argument middleware.

**Q18. Why `asyncHandler`?**
> Express 4 doesn't catch rejected promises from async handlers. A thrown error becomes an unhandled rejection: the request hangs, and since Node 15 the process crashes. That was bug B9 in v1. The wrapper calls `.catch(next)`, so errors reach the central handler. Express 5 does this natively.

**Q19. Why separate `app.js` from `index.js`?**
> Testability. The tests import `createApp()` and drive it with Supertest against an in-memory MongoDB, without opening a port or touching a real database. `index.js` is just the production bootstrap.

**Q20. What status codes does your API use and why?**
> - 200 for reads and updates, 201 for create, 204 for delete and sign-out (no body).
> - 400 for validation, malformed JSON or a bad id; 401 for not signed in or bad credentials; 404 for missing or not yours.
> - 409 for an email that's taken; 413 for a body that's too large; 429 for rate limited; 500 for unexpected errors (logged, details hidden).
>
> v1 returned 200 with strings like "User not founded", which forced the client to compare magic strings.

**Q21. PUT vs PATCH: which did you choose?**
> PATCH, because updates are partial: any of description, amount, type, category or date. PUT means replacing the whole resource. Since v3 the controller loads the document, applies only the validated fields and calls `save()`, so schema validators check the merged result (for example, a category that no longer fits a changed type is rejected).

**Q22. How do you fail fast?**
> `config.assertValid()` refuses to start without `MONGO_URL`/`JWT_SECRET`, or with a short secret in production. `connectDB` throws if MongoDB is unreachable within 10 s, and the process exits with code 1 so the orchestrator restarts it. There's also `/api/health`, which reports the DB state, for readiness probes.

### D. Database

**Q23. Why MongoDB? Would SQL be better?**
> The data is document-shaped, maps directly to JS objects, and fits a fast-evolving schema. PostgreSQL would also be a strong choice for financial data: ACID transactions, `NUMERIC` money, and foreign keys. We don't need multi-document transactions here, so MongoDB with schema validation and indexes is fine.

**Q24. What indexes do you have and why?**
> - A unique, case-insensitive index on `Email` for login and duplicate prevention.
> - `{userId:1, occurredAt:-1, _id:-1}`, `{userId:1, type:1, occurredAt:-1}` and `{userId:1, category:1, occurredAt:-1}` for the list, the filters, the summary and the stats. Plus a TTL index on refresh tokens' `expiresAt`, so expired tokens delete themselves.
>
> Compound indexes with the equality fields first and the sort field last let MongoDB return rows already sorted, with no in-memory sort.

**Q25. How do you compute totals?**
> With an aggregation pipeline: `$match` on the user, then `$group` by `type` with `$sum` of `amountPaise` (integers, so the totals are exact; converted to rupees only in the response). The database does the work and returns two rows instead of every transaction. v1 computed totals in the browser from the filtered list, which is why "Income only" showed ₹0 expenses.

**Q26. How does pagination work?**
> On the server: `countDocuments(filter)`, then `find(filter).sort({occurredAt:-1,_id:-1}).skip((page-1)*limit).limit(limit)`. A page past the end is clamped to the last page. Sorting happens before paging, which fixed v1's bug where page 1 showed the oldest items. For very deep pages, cursor pagination (`occurredAt < lastSeen`) would avoid `skip`'s cost.

**Q27. How did you migrate without breaking existing data?**
> I kept the collection names, the user field names and the String `userId`. Plaintext passwords are rehashed on the next login. The old `date`/`Time` fields are simply ignored, because every document already has `createdAt`. The only manual step is de-duplicating any emails that differ only by letter case before the unique index can be built.

### E. Security (the most likely deep-dive area)

**Q28. How is authentication implemented?**
> 1. Sign-in validates the input, finds the user by email, and checks the password with `bcrypt.compare`.
> 2. On success it signs a short-lived access JWT (`sub` = user id, HS256, **15 min**) and creates a random **refresh token** (7 days, stored only as a SHA-256 hash). Both are set as **httpOnly, SameSite=Lax** cookies (Secure in production); the refresh cookie is path-scoped to `/api/auth`. See [§22.1](#221-refresh-token-sessions).
> 3. Browsers send it automatically, because Axios uses `withCredentials`.
> 4. `requireAuth` verifies the signature and expiry, with the algorithm pinned, and sets `req.userId`.
> 5. `/me` restores the session after a reload, and `/signout` clears the cookie.

**Q29. Why a cookie instead of localStorage for the token?**
> JavaScript can't read an httpOnly cookie, so an XSS bug can't steal the token. The trade-off is CSRF exposure, which is mitigated by three things:
> - `SameSite=Lax`: the cookie isn't sent on cross-site POSTs.
> - A strict CORS allow-list.
> - JSON-only bodies: a cross-site `application/json` request needs a preflight that CORS rejects.
>
> For a cross-site deployment with `SameSite=None`, I'd add a CSRF token.

**Q30. Explain the NoSQL injection you fixed.**
> v1 ran `findOne({ $and: [{ Email }, { Password }] })` with raw body values. Sending `{"Email":{"$ne":null},"Password":{"$ne":null}}` turned the query into "both not null", which matched the first user, so the attacker was logged in without credentials. v2 has three layers: a type check (objects are rejected with 400), Mongoose `sanitizeFilter`, and never putting the password in a query (fetch by email, then compare the hash). A test sends that exact payload and asserts a 400 and no cookie.

**Q31. What is IDOR, and how did you fix it?**
> Insecure Direct Object Reference: accessing an object by id without checking that you're allowed to. v1 returned any user's data for any `userId` in the body, and deleted any transaction by `_id`. v2 never takes identity from the client. `req.userId` comes from the verified token, and every query includes it, e.g. `findOneAndDelete({ _id, userId })`. Other users' records return 404, so their existence isn't even revealed. A test proves Bob can't read, edit or delete Alice's data.

**Q32. Why bcrypt, and why 12 rounds?**
> bcrypt is deliberately slow, with a tunable cost (2^rounds iterations), and salted, which defeats rainbow tables and makes identical passwords produce different hashes. 12 rounds takes roughly 100–300 ms per hash: unnoticeable for one login, prohibitive for billions of guesses. SHA-256 is designed to be fast, which is exactly wrong for passwords. Argon2id is the modern alternative.

**Q33. How did you upgrade existing plaintext passwords?**
> On login, if the stored value doesn't match the bcrypt format, I compare the passwords with `crypto.timingSafeEqual`, a constant-time comparison. If they match, I immediately hash the password and save it. Users notice nothing, and each account is secured the next time its owner logs in. Accounts that never log in again stay plaintext, so in a real system I'd also set a deadline and then force resets.

**Q34. What is user enumeration, and how do you prevent it?**
> It's discovering which emails are registered from different messages or response times. v2 returns the same "Invalid email or password" in both cases, and runs a bcrypt compare against a dummy hash when the email doesn't exist, so the timing matches. Sign-up still reveals "email exists" (409), which is an accepted UX trade-off. Rate limiting reduces the abuse.

**Q35. What other hardening did you add?**
> - helmet security headers
> - Rate limiting on auth routes
> - A 10 kb body limit
> - A pinned JWT algorithm
> - A 72-byte password cap (bcrypt's limit)
> - A secret-strength check at startup
> - Whitelisted fields (no mass assignment)
> - Schema enum/min/max with `runValidators`
> - A case-insensitive unique email index
> - `npm audit fix`, which brought the server to 0 known vulnerabilities

**Q36. What security gaps remain?**
> See [§15](#15-known-limitations-and-future-roadmap). After v3: CSRF tokens would be needed for cross-site cookies, the rate limiter needs a shared store to scale out, budgets are not built yet, and there's no active-sessions screen.

### F. Testing, scaling and process

**Q37. How did you test the fixes?**
> 20 automated API tests using Node's built-in `node:test`, Supertest and `mongodb-memory-server`. They exercise the real app and a real MongoDB engine. Each security fix has a test: bcrypt storage, the injection attempt, enumeration-safe errors, httpOnly cookie, tampered cookie, legacy migration, cross-user isolation and mass assignment. Functional fixes are tested too: order across pages, page clamping, summary independent of the filter, and `createdAt` preserved on update. I also ran ESLint, a production `next build`, and a 28-step Playwright audit in a real Chromium browser. That audit covers sign-up through sign-out, pagination, filters, edit/cancel, the delete modal, session expiry, a second user, a legacy v1 account and an offline server. It caught two real issues that the API tests could not: input typed during a save being wiped, and a broken mobile layout.

**Q38. How would you scale this?**
> - The API is stateless (JWT), so it scales horizontally behind a load balancer. Set `TRUST_PROXY` and use a Redis store for rate limiting.
> - MongoDB already has compound indexes, server-side pagination and aggregation. Next steps are Atlas replica sets, and caching the summary or maintaining running totals.
> - Static assets go through a CDN (Vercel). Add structured logging and monitoring, and use `/api/health` for probes.

**Q39. How would you deploy it?**
> - **Client on Vercel**, with `NEXT_PUBLIC_API_BASE_URL` set.
> - **API on Render or Railway**, with `MONGO_URL`, a strong `JWT_SECRET`, `FRONTEND_URL`, `NODE_ENV=production` and `TRUST_PROXY=true`.
> - **Database on Atlas**, with an IP allow-list and a least-privilege user.
> - If the client and API are on different sites, set `COOKIE_SAMESITE=none` (HTTPS is required, and the config enforces it) and add CSRF tokens. The better option is to serve the API under the same site, e.g. `api.example.com` next to `app.example.com`.

**Q40. What would you do next?**
> All of that list is now done (v3, see §22). Next: budgets with alerts, an active-sessions page, a Redis-backed rate limiter, cursor pagination for very long histories, and a text index for search.

### G. Talking about the refactor (behavioural questions)

**Q41. "Tell me about a time you found and fixed a serious bug."** (STAR)
> - **Situation:** I audited my own expense tracker before calling it finished.
> - **Task:** Find out whether it was actually safe and correct.
> - **Action:**
>   - I found that the login query took raw JSON, so `{"$ne": null}` logged you in as the first user.
>   - Worse, the API trusted whatever `userId` the browser sent.
>   - I redesigned auth around bcrypt and JWT httpOnly cookies, with middleware that derives the user from the token, and scoped every query to that user.
>   - I added type validation and Mongoose `sanitizeFilter` as two independent defences.
>   - I kept compatibility by migrating plaintext passwords on login.
> - **Result:**
>   - 20 automated tests now prove each attack fails, including a test that replays the exact injection payload.
>   - Cross-user access returns 404.
>   - The server has zero known dependency vulnerabilities.

**Q42. "How did you prioritise what to fix?"**
> By impact and likelihood. First, anything that loses or leaks data or allows takeover: plaintext passwords, IDOR, injection, mass assignment. Next, availability: the async crash and fail-fast startup. Then correctness bugs users would see: sorting, totals, the date reset, pagination. Then UX and accessibility, and finally hygiene (dead code, dependencies, naming). Tests came alongside each fix, not at the end.

**Q43. "Why rewrite the API instead of patching it?"**
> The core flaw was architectural: identity came from the request body. Patching individual endpoints would have kept that design. Moving to RESTful resources behind one `requireAuth` middleware made authorisation the default instead of something each endpoint had to remember. The API was only consumed by our own client, so I changed both sides together and documented the endpoint mapping.

**Q44. "What did you learn?"**
> Security has to be designed in, not bolted on. Never trust client input, for identity or for types. State should have one owner; most of my UI bugs came from the client duplicating what the server should own. And tests are what make a refactor this size safe to do.

### H. Rapid-fire

| Question | Answer |
|---|---|
| API / client ports | 8000 / 3000 |
| Where is the session? | httpOnly cookies: `et_session` (access JWT, HS256, 15 min) + `et_refresh` (opaque, 7 days, rotated, hashed in DB, `Path=/api/auth`) |
| What's in localStorage? | Only the theme choice (`et-theme`) — never anything auth-related |
| How does the app restore a session on reload? | `GET /api/auth/me` on mount |
| Password hashing | bcryptjs, 12 rounds |
| Records per page | 5 (server-side, `limit` ≤ 50) |
| Sort order | `occurredAt` desc, `_id` desc as tiebreaker |
| Totals | `GET /summary`, `$group` aggregation, ignores the filter |
| Collections | `etrackerauths`, `expenses` |
| Transaction types | enum `Income`, `Expense` |
| Error shape | `{ "error": "message" }` |
| Update method | PATCH (partial, `runValidators`) |
| Optimistic or pessimistic? | Pessimistic + re-fetch (`reloadKey`) |
| Rate limit | 20 failed sign-up/sign-in attempts / 15 min / IP (successes not counted) |
| Tests | 43 API tests (`cd server && npm test`) + 37 Playwright tests (`cd e2e && npx playwright test`) + CI |
| Money | integer paise in the DB, rupees in the API |
| Middleware order | helmet → cors → json → cookies → morgan → routes → 404 → errors |

---

## 17. Quick-Reference Cheat Sheet

```
CLIENT (Next.js 16, React 19)                      SERVER (Express 4, Mongoose 8)                     MONGODB
──────────────────────────────                     ──────────────────────────────                     ───────
layout.js [server] → page.js [server]              index.js: assertValid → connectDB → listen         etrackerauths
 └ AuthContextProvider  {status,user,notice}       app.js: helmet→cors→json(10kb)→cookies→morgan       {Username, Email*(unique ci),
    └ TransactionProvider {filter,page,items,       /api/auth  [rateLimit]                               Password(bcrypt, select:false)}
       total,pages,summary,loading,error}             POST signup → 201 | 400 | 409
       └ Main: spinner | Auth | Expense               POST signin → 200 + cookie | 401                  expenses
          ├ Navigation  (filter, sign out)            GET  me     → 200 | 401                           {userId, description,
          ├ ExpenseForm key=editing._id               POST signout→ 204                                  amount(0.01..1e9),
          └ TransactionList (summary, rows,         /api/transactions  [requireAuth]                     type(enum), createdAt}
              pages, one portal Modal)                GET  /         ?type&page&limit → page            idx {userId,createdAt}
lib/api.js  axios withCredentials + 401 hook          GET  /summary  → {income,expense,balance}         idx {userId,type,createdAt}
lib/format.js Intl INR + dates                        POST /         → 201
                                                      PATCH /:id     → 200 | 404 (not yours)
                                                      DELETE /:id    → 204 | 404
                                                    notFound → errorHandler → {error}
FLOW:  event → context action → axios(cookie) → middleware → requireAuth → validate → scoped query → JSON
       → RELOAD → effects re-fetch page + summary → re-render
SECURITY: bcrypt · JWT httpOnly SameSite cookie · user-scoped queries · type validation + sanitizeFilter
          · whitelist · enum/min · unique ci email · rate limit · helmet · 10kb body · fail-fast config
REMAINING: CSRF token for cross-site · shared rate-limit store · budgets · active-sessions page
```

---

## 18. Verification and Audit Report

A final audit of v2 was carried out in five layers. Each one catches a different class of problem.

| Layer | What was done | Result |
|---|---|---|
| 1. Code review | Every server and client file re-read against the design | 3 small issues found and fixed (S16, B20, B22) |
| 2. Static analysis | `next lint` with `next/core-web-vitals`, which includes React hook dependency checks | **0 warnings, 0 errors** |
| 3. Automated API tests | `npm test`: 43 tests (v3) against a real Express app and an in-memory MongoDB | **43/43 pass** |
| 4. Build | `next build` (production) | Compiles successfully |
| 5. Real-browser end-to-end | Playwright driving Chromium against the real API and `next start`, with a fresh in-memory database and a seeded legacy v1 account | v2: **28/28 workflows pass**. v3: the audit became the committed suite in `e2e/` — **37/37 pass**, including a final "no unexpected console errors" check |
| 6. Visual review | Screenshots at desktop (1366 px) and mobile (390 px) sizes | Mobile layout bug found and fixed (B21) |
| 7. Dependencies | `npm audit --omit=dev` | Server **0** and client **0** vulnerabilities (v3, after the Next.js 16 upgrade) |

### 18.1 Browser workflows verified

| # | Workflow | # | Workflow |
|---|---|---|---|
| 1 | First load → session check → Sign In | 15 | Edit saves, totals update, **createdAt unchanged** |
| 2 | Sign-up client validation (short password) | 16 | Edit validation (amount 0) shows an inline error |
| 3 | Sign up → Sign In with success message | 17 | Delete modal: portalled to body; Escape and backdrop close it |
| 4 | Duplicate email (different case) → 409 message | 18 | Delete confirm removes the item and updates totals |
| 5 | Wrong password → generic error | 19 | Emptying the last page lands on the previous page |
| 6 | Sign in → greeting, ₹0.00 totals, empty state | 20 | Deleting the item being edited exits edit mode |
| 7 | No localStorage; cookie is httpOnly + SameSite=Lax, invisible to JS | 21 | Reload keeps you signed in |
| 8 | 7 adds → correct totals, decimals, ₹1,00,000 grouping | 22 | Keyboard: filter buttons work with Enter |
| 9 | Form resets after add | 23 | No CSS leak from the auth page into the dashboard |
| 10 | Newest first across pages (t7…t3, then t2, t1) | 24 | Session expiry → Sign In with an "expired" notice |
| 11 | Row amount and date formatting | 25 | A second user sees none of the first user's data |
| 12 | Income filter: only income, page 1, **totals unchanged** | 26 | Sign out; reload stays signed out |
| 13 | Adding an Income on the Expense filter doesn't leak into the list | 27 | Legacy v1 account signs in, v1 data shows, password upgraded to bcrypt |
| 14 | Edit pre-fills; Cancel returns to Add with empty fields | 28 | API unreachable → "Cannot reach the server" message |

### 18.2 Audit verdict
- **Functionality:** every feature works as designed, end to end.
- **Security:** the basics are solid. Hashing, token authentication, authorisation, validation, injection defence, rate limiting, headers and secret handling are all in place. Remaining items are listed in [§15](#15-known-limitations-and-future-roadmap).
- **Code quality:** clear layering, central error handling, lint-clean, and every important server behaviour is tested.
- **Biggest gaps:**
  1. The browser tests and CI are not committed to the repo yet.
  2. Next.js needs a major upgrade to clear its advisories.
  3. Refresh-token rotation is missing. *(Resolved in v3.)*

> **Interview tip.** *"How do you know it works?"* Answer by layer: lint for static errors, API integration tests for server behaviour and security, a production build, browser E2E for real user flows, and visual checks for layout. Point out that the browser layer found two bugs the API tests could not: typed input being wiped during a save, and the mobile layout. That's why each layer exists.

---

## 19. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Failed to start server: Missing required environment variable(s): MONGO_URL, JWT_SECRET` | `server/.env` doesn't exist | Copy `server/.env.example` to `server/.env` and fill it in. **nodemon does not watch `.env`**, so type `rs` or restart. |
| `MongooseServerSelectionError … ECONNREFUSED 127.0.0.1:27017` | MongoDB isn't running, or the URL is wrong | Start the MongoDB service, or fix `MONGO_URL`. For Atlas, add your IP to the Network Access allow-list. |
| UI shows "Cannot reach the server" | The API isn't running, or `NEXT_PUBLIC_API_BASE_URL` is wrong | Start the API. `NEXT_PUBLIC_*` values are **inlined at build time**, so restart `next dev` or rebuild after changing them. |
| CORS error in the browser console | The page's origin isn't in `FRONTEND_URL` | `http://localhost:3000` and `http://127.0.0.1:3000` are **different origins**. Use the one listed, or add both (comma-separated). |
| Sign-in succeeds, but you're immediately signed out (production) | The cookie is blocked: the client and API are on different sites, or there's no HTTPS | Set `COOKIE_SAMESITE=none`, `COOKIE_SECURE=true` and serve over HTTPS, or better, host the API on the same site (`api.example.com`). |
| `429 Too many attempts` | 20 failed auth attempts from your IP within 15 min | Wait, or restart the server (the counter is in memory). |
| `E11000 duplicate key … Email` at startup | Existing users have emails that differ only by letter case | De-duplicate those accounts, then restart so the unique index builds. |
| `EADDRINUSE :::8000` | Another process is using the port | Stop it, or set `PORT` (and update `NEXT_PUBLIC_API_BASE_URL` to match). |
| First `npm test` is very slow | `mongodb-memory-server` downloads a MongoDB binary once | Wait for the first run; the binary is cached under `server/node_modules/.cache`. |
| Everyone was signed out after a config change | `JWT_SECRET` changed, so old tokens no longer verify | Expected behaviour; sign in again. |

---

## 20. Glossary

| Term | Meaning in this project |
|---|---|
| **JWT** | JSON Web Token: a signed `header.payload.signature` string. Ours carries `sub` (the user id) and `exp`, signed with HS256 and `JWT_SECRET`. |
| **httpOnly cookie** | A cookie that JavaScript cannot read (`document.cookie` doesn't show it), so XSS cannot steal the session. |
| **SameSite** | A cookie attribute. `Lax` means the browser doesn't send the cookie on cross-site POSTs, which is the main CSRF defence. |
| **CORS / preflight** | The browser rules that let `localhost:3000` call `localhost:8000`. A preflight is the `OPTIONS` request the browser sends before "non-simple" requests, such as JSON POSTs. |
| **XSS / CSRF** | Cross-Site Scripting (an attacker's script runs in your page) / Cross-Site Request Forgery (another site makes your browser send authenticated requests). |
| **IDOR** | Insecure Direct Object Reference: reaching someone else's record by guessing its id. Prevented by scoping queries with `userId`. |
| **NoSQL injection** | Sending query operators (`{"$ne": null}`) where a plain value is expected. |
| **Mass assignment** | Saving a whole request body to the database, letting clients set fields they shouldn't (e.g. `userId`). |
| **bcrypt / salt / cost** | Slow password hash; a random salt per password; the cost factor (12) controls slowness. |
| **Rate limiting** | Capping requests per client per time window (here: failed auth attempts per IP). |
| **helmet** | Express middleware that sets security-related HTTP headers. |
| **Hydration** | React attaching to server-rendered HTML; the first client render must match it. |
| **Server / Client Component** | Next.js App Router split: Server Components render only on the server; `"use client"` components also run in the browser and can use hooks. |
| **Reducer / action** | A pure `(state, action) => newState` function; an action is a `{ type, payload }` describing what happened. |
| **Context / Provider** | React's built-in way to share values with a subtree without passing props through every level. |
| **Memoisation** | Caching a value or function identity (`useMemo`, `useCallback`) to avoid needless re-renders. |
| **Race condition** | Two async operations finishing in an unexpected order. Handled with the `ignore` flag in effects. |
| **Pessimistic vs optimistic update** | Update the UI after the server confirms (ours) vs before, rolling back on failure. |
| **Aggregation pipeline** | MongoDB's staged data processing (`$match` → `$group`), used for the totals. |
| **Compound index** | An index on several fields (`userId`, `type`, `createdAt`) that serves filtering and sorting together. |
| **Collation (strength 2)** | Locale-aware string comparison that ignores case, used for unique emails. |
| **Offset vs cursor pagination** | `skip/limit` by page number (ours) vs "items after X" (better for very deep pages). |
| **Idempotent** | Repeating the request has the same effect (GET, PATCH with the same body, DELETE). |
| **Portal** | `createPortal` renders a component into another DOM node (`<body>`) while keeping its React context. |
| **12-Factor** | App design guidelines; here, configuration comes from environment variables. |

---

## 21. How to Add a Feature (worked example: transaction categories)

> **v3 note:** categories were then actually built by following this exact recipe. Compare each step with the real code: [categories.js](server/Model/categories.js), [TransactionModel.js](server/Model/TransactionModel.js), [validators.js](server/utils/validators.js), [features.test.js](server/tests/features.test.js), [ExpenseContext.js](client/src/app/Context/ExpenseContext.js), [ExpenseForm.jsx](client/src/app/components/ExpenseForm.jsx). The real version adds one refinement: categories depend on the type, so the list lives in one module and is served by `GET /api/meta`.

This walkthrough shows how a change flows through every layer. It is useful both for onboarding and for the interview question *"how would you extend this?"*

1. **Model.** [TransactionModel.js](server/Model/TransactionModel.js):
   ```js
   const CATEGORIES = ["Food", "Rent", "Salary", "Travel", "Other"];
   category: { type: String, enum: CATEGORIES, default: "Other" },
   transactionSchema.index({ userId: 1, category: 1, createdAt: -1 }); // if you filter by it
   ```
   Existing documents need no migration, because the default fills them in on read and save.
2. **Validation.** [validators.js](server/utils/validators.js): add `readCategory(body)` and include it in `validateTransaction`. This also extends the whitelist. If you skip it, the new field is silently ignored, which is the whitelist doing its job.
3. **Controller.** [TransactionController.js](server/Controllers/TransactionController.js): in `list`, accept `?category=` (validated in `validateListQuery`). Optionally add a `$group` by category to `summary` for charts.
4. **Tests.** [api.test.js](server/tests/api.test.js): create with a valid and an invalid category (400), filter by category, and confirm another user's data is still isolated.
5. **Client state.** [ExpenseContext.js](client/src/app/Context/ExpenseContext.js): add `category` to the state and query params if you filter by it.
6. **UI.** [ExpenseForm.jsx](client/src/app/components/ExpenseForm.jsx): add a `<select id="category">` to the controlled fields and the payload. [TransactionItems.jsx](client/src/app/components/TransactionItems.jsx): show a badge.
7. **Docs.** Update §8 (schema), §9 (API) and the feature list.

**What doesn't need to change** is the point to make in an interview:
- Authentication, ownership scoping and error handling all apply automatically.
- New routes inherit `requireAuth` from the router.
- New errors flow through the central handler.
- New queries are safe as long as they include `userId: req.userId`.

---

*v3 added the features in §22 and was verified with 43/43 API tests, 37/37 Playwright tests, a clean ESLint run, a successful Next.js 16 build and 0 `npm audit` vulnerabilities in both apps. v2 was produced by a full review and refactor of every file in the repository, building on the initial commit `37b223c`. It was verified with 20 passing API tests, a clean ESLint run, a successful `next build`, and a 28-workflow real-browser audit. Keep [§9 API Reference](#9-rest-api-reference), [§14 Fix Log](#14-fix-log-what-was-fixed-in-v2-and-why-it-matters) and [§15 Limitations](#15-known-limitations-and-future-roadmap) in sync with future changes.*

---

## 22. v3: New Features and How Each One Works

> v3 closed most of the roadmap in [§15](#15-known-limitations-and-future-roadmap). Each subsection explains **what** was built, **how** it works, **why** it was built that way, and **how it is tested**, so you can explain it in an interview.

| Feature | Server | Client | Tests |
|---|---|---|---|
| Refresh-token sessions | [sessionService.js](server/services/sessionService.js), [RefreshTokenModel.js](server/Model/RefreshTokenModel.js) | [api.js](client/src/app/lib/api.js) interceptor | [session.test.js](server/tests/session.test.js), e2e |
| Integer paise + migrations | [TransactionModel.js](server/Model/TransactionModel.js), [migrations/index.js](server/migrations/index.js) | — | [features.test.js](server/tests/features.test.js), e2e legacy account |
| Transaction dates | `occurredAt` field + validators | [ExpenseForm.jsx](client/src/app/components/ExpenseForm.jsx) | both |
| Categories | [categories.js](server/Model/categories.js), `GET /api/meta` | form + filter | both |
| Search & filters | `buildFilter()` in [TransactionController.js](server/Controllers/TransactionController.js) | [FilterBar.jsx](client/src/app/components/FilterBar.jsx) | both |
| Charts | `stats` aggregation | [Charts.jsx](client/src/app/components/Charts.jsx) | both |
| Password reset | `forgotPassword`/`resetPassword`, [mailer.js](server/utils/mailer.js) | [ForgotPassword.jsx](client/src/app/components/Auth/ForgotPassword.jsx), [ResetPassword.jsx](client/src/app/components/Auth/ResetPassword.jsx) | both |
| CSV export | `exportCsv`, [csv.js](server/utils/csv.js) | `downloadFile()` | both |
| Dark mode | — | [ThemeToggle.jsx](client/src/app/components/ThemeToggle.jsx), [theme.css](client/src/app/theme.css), [layout.js](client/src/app/layout.js) | e2e |
| Next.js 16 / React 19 | — | whole client | lint + build + e2e |
| E2E + CI | [e2e-server.js](server/scripts/e2e-server.js) | [e2e/](e2e/) | [ci.yml](.github/workflows/ci.yml) |

### 22.1 Refresh-token sessions

**Problem (v2 limitation L1).** One 24-hour JWT. Signing out only deleted the cookie; a copied token stayed valid for up to a day and could not be revoked.

**Design.**

| | Access token | Refresh token |
|---|---|---|
| Format | JWT (HS256, `sub` = user id) | 48 random bytes (base64url), **opaque** |
| Lifetime | 15 min | 7 days |
| Cookie | `et_session`, `Path=/` | `et_refresh`, **`Path=/api/auth`** (never sent to other routes) |
| Stored on server? | No (stateless, verified by signature) | Yes, as a **SHA-256 hash** in `refreshtokens` |
| Checked by | `requireAuth` on every request | `POST /api/auth/refresh` only |

**Rotation and theft detection** ([sessionService.rotateRefreshToken](server/services/sessionService.js)):
```
present token R → find by sha256(R)
  not found / expired                 → 401, cookies cleared
  already revoked:
     replaced < 30 s ago (grace)      → "superseded": OK, the browser already has the newer cookies (two tabs refreshed at once)
     otherwise                        → REUSE = theft. Revoke the whole family → thief AND victim must sign in again
  valid → create R' (same family) → atomically mark R revoked (updateOne {_id, revokedAt:null}) → set new cookies
           if the atomic update matched nothing, someone else consumed R first → delete R', treat as superseded
```
- **Why hash the refresh token?** A database leak then exposes nothing usable, just like password hashes. SHA-256 (not bcrypt) is fine because the token is 384 random bits, so there's nothing to brute-force.
- **Why rotate?** A stolen refresh token can be used at most once before the real user's next refresh exposes the reuse.
- **Why a family?** It lets the server revoke every descendant of a compromised sign-in, without signing the user out of other devices.
- **Why a grace window?** Two tabs whose access tokens expire together both call `/refresh` with the same token. Without a grace window, the second call would look like theft and log the user out.
- **TTL index** on `expiresAt`: MongoDB deletes expired tokens automatically.
- **Sign-out** revokes the presented token server-side; **password reset** revokes **all** of the user's tokens.

**Client** ([api.js](client/src/app/lib/api.js)): on any 401 (except the auth forms and `/refresh` itself), the interceptor calls `/auth/refresh` **once** — concurrent failures share one in-flight promise (*single-flight*), because five parallel refreshes would trip reuse detection — and then retries the original request (`_retry` prevents loops). Only if the refresh fails does it dispatch `SESSION_EXPIRED`.

**Tests:** expiry → refresh → access restored and token rotated; only hashes stored; unknown token 401; **reuse after the grace window kills the family**; reuse within the grace window tolerated; sign-out revokes; deleted user rejected. E2E: deleting only `et_session` in the browser leads to a silent refresh and the user stays signed in.

### 22.2 Money as integer paise, and startup migrations

**Problem (L3).** Binary floating point can't represent 0.1 exactly: `0.1 + 0.2 = 0.30000000000000004`. Summed over thousands of transactions, totals drift.

**Design.** The database stores `amountPaise` (an integer, validated with `Number.isInteger`). The API contract did **not** change: clients still send and receive rupees (`amount: 1234.5`). Conversion happens only at the edges:
- In: `Math.round(Number((amount * 100).toFixed(4)))`. The `toFixed(4)` step fixes cases like `1.005 * 100 = 100.49999…`, which a plain `Math.round` would turn into 100.
- Out: `toApi()` divides by 100. `$sum` over integers is exact.

**Migrations** ([migrations/index.js](server/migrations/index.js)) run on every start, after connecting and before listening. Each step is **idempotent**: its filter only matches documents that still need it, so the second run modifies 0 documents. They use **aggregation-pipeline updates**, so MongoDB computes the new value from the old one server-side, with no documents shipped to Node:
```js
{ filter: { amountPaise: { $exists: false }, amount: { $type: "number" } },
  update: [ { $set: { amountPaise: { $round: [{ $multiply: ["$amount", 100] }, 0] } } }, { $unset: "amount" } ] }
{ filter: { occurredAt: { $exists: false } }, update: [ { $set: { occurredAt: { $ifNull: ["$createdAt", "$$NOW"] } } } ] }
{ filter: { category: { $exists: false } },   update: [ { $set: { category: "Other" } } ] }
```
For a large production collection you would run these as a separate, batched job (or a tool like `migrate-mongo`) instead of at startup; at this scale, startup is simplest and safe. **Tests:** exact 0.1+0.2, 1.005 → 101 paise, and a migration test (legacy doc upgraded, second run is a no-op). E2E: the seeded v1 transaction (`amount: 5000`, no date/category) shows as ₹5,000.00 / 2024 / Other.

### 22.3 Transaction dates (`occurredAt`)

- `createdAt` = when the record was **entered** (audit, never changes). `occurredAt` = when the money actually moved (user-editable). Sorting, date filters and charts use `occurredAt`.
- Validation: a real date, year ≥ 1970, not more than 1 day in the future. The 1-day allowance covers clients ahead of UTC.
- **Time-zone care on the client.** `<input type="date">` gives a local `YYYY-MM-DD`.
  - New entry dated today: no `occurredAt` is sent, so the server stamps the exact time.
  - Any other day: sent as **local noon**. Noon is at least 11 hours from midnight in every real time zone, so the day can't flip when shown elsewhere.
  - When editing, the date is sent only if the user changed it, so an edit never moves a transaction.
- Filters convert `from` to the local start of day and `to` to the local end of day, so "to 3 Dec" includes the whole of 3 December.

### 22.4 Categories

- One module ([categories.js](server/Model/categories.js)) defines the types and the categories per type, e.g. Income: Salary, Freelance, …; Expense: Food, Rent, Transport, ….
- **Three layers of checking:** the validator rejects unknown categories and mismatches on create; a **schema validator** (`isValidCategory(this.type, value)`) checks the saved document. Because `update` now does *load → set → save*, the schema check sees the merged document, so `PATCH {type:"Income"}` on a "Food" expense is rejected (400). `findOneAndUpdate` would not have caught that cross-field rule.
- `GET /api/meta` serves the lists, so the client's pickers can never disagree with the server.

### 22.5 Search and filters

- `buildFilter()` composes `type`, `category`, `q` and `from`/`to` into one MongoDB filter, shared by the list and the export.
- `q` is **regex-escaped** before use in a case-insensitive `$regex`, so `a.b` matches only "a.b", `(` doesn't throw, and nobody can inject a catastrophic pattern (ReDoS).
- **A subtle bug found while building this:** the global `sanitizeFilter` (an anti-injection setting) also neutralises operators that *our own* code builds, such as `$regex`, `$gte` and `$gt`. Without care, the filters would silently match nothing. They are wrapped in `mongoose.trusted(...)`. User input still can't carry operators: validators reject non-strings (`?q[$ne]=1` → 400).
- Client: the search box is **debounced** (300 ms), so typing doesn't fire a request per keystroke. Any filter change resets to page 1. Switching type clears the category. Totals stay all-time by design.

### 22.6 Stats and charts

**Server** (`GET /stats?months=6&tz=Asia/Kolkata`): two aggregations run in parallel (`Promise.all`):
1. `$group` by `{ $dateToString: { format: "%Y-%m", date: "$occurredAt", timezone } }` and type.
2. Expenses `$group` by category, sorted by total.

The month buckets use the **user's time zone**: a transaction at 1 am on 1 December IST is 30 November in UTC, and grouping in UTC would put it in the wrong month. Months with no data are **zero-filled** so the chart has no gaps. `tz` is validated with `Intl.DateTimeFormat` (an unknown zone gives 400).

**Client** ([Charts.jsx](client/src/app/components/Charts.jsx)): hand-written SVG, no chart library (about 200 lines instead of a 100 kB dependency). Visualisation rules followed:
- **Grouped bars** for income vs expense per month: one y-axis, a "nice" scale (₹0, ₹20K, ₹40K…), recessive gridlines, bars with **rounded data-ends and a flat baseline**, and a 2px gap between the pair.
- A **legend** (two series), and a **hover/focus tooltip** with income, expense and net. The hit target is the whole month column, keyboard-focusable with an `aria-label`. The tooltip is placed *beside* the column so it never hides the bars.
- **Expenses by category** as single-hue horizontal bars with value and share labels.
- A **Table view** toggle shows the same data as accessible tables, so nothing relies on colour alone.
- Colours: income `#257de0`, expense `#f47230` in light mode, and **separately chosen** `#338ced` / `#e76624` in dark mode, validated for colour-vision deficiency and contrast against each surface. Text always uses text colours, never the series colours.
- The width comes from a `ResizeObserver`, so the SVG is drawn at real pixel size (crisp text on phones) instead of being scaled.

### 22.7 Password reset by email

```
Forgot password → POST /forgot-password {email}
   always 200 "If an account exists…"       (no account enumeration)
   if the user exists: token = 32 random bytes (hex) → store sha256(token) + expiry (30 min) on the user
                       email link  APP_URL/reset-password?token=…   (sending is NOT awaited: response time reveals nothing)
Link → /reset-password (Server Component awaits searchParams — a Promise in Next 15+) → <ResetPassword token/>
   POST /reset-password {token, password}
   find user by sha256(token) with expiry > now → else 400 "invalid or has expired"
   one updateOne sets the new bcrypt hash AND clears the token (single use, race-safe)
   revokeAllSessions(user) → every device is signed out
```
- **Rate limiting:** `forgot-password` has its own limiter (5 per hour per IP) that counts **every** request, because the endpoint always "succeeds". Otherwise it could be used to flood someone's inbox.
- **Mailer:**
  - Production: SMTP via nodemailer.
  - Development without SMTP: the email is printed to the console, and also written to `DEV_MAIL_FILE` if set.
  - Tests: emails go to an in-memory `outbox`.
  - In production, `assertValid()` warns if SMTP is missing.
- The username is stripped of `<>&"` before it goes into the HTML email (no HTML injection).

### 22.8 CSV export

`GET /export` uses the same filters as the list, so it exports what you see (all pages). [csv.js](server/utils/csv.js):
- Every cell is quoted and inner quotes are doubled (RFC 4180), so commas, quotes and newlines in descriptions can't break the columns.
- **CSV/formula injection defence:** spreadsheet apps execute cells that start with `=`, `+`, `-`, `@`, tab or CR (for example `=HYPERLINK("http://evil",…)`). Such text cells get a leading `'`. Numbers are not touched.
- A **UTF-8 BOM** makes Excel read `₹` and non-English text correctly; lines end in CRLF.

The client downloads it through Axios as a Blob (so refresh-on-401 still works), reading the filename from `Content-Disposition`. CORS `exposedHeaders` lets the browser read that header cross-origin.

### 22.9 Dark mode

- **No flash of the wrong theme.** A tiny inline script in `<head>` ([layout.js](client/src/app/layout.js)) runs **before first paint**. It picks the saved choice (`localStorage["et-theme"]`), or the OS preference (`prefers-color-scheme`), and sets `<html data-theme>` and `data-bs-theme` (so Bootstrap's own components follow). `suppressHydrationWarning` on `<html>` tells React this pre-hydration attribute change is intentional.
- **One source of truth.** [ThemeToggle](client/src/app/components/ThemeToggle.jsx) reads the attribute through `useSyncExternalStore` plus a `MutationObserver`. Every toggle stays in sync, and the server snapshot is fixed, so there's no hydration mismatch. It needs no `setState` inside `useEffect`, which React 19's lint rules flag.
- **Selected, not inverted.** [theme.css](client/src/app/theme.css) defines design tokens (`--surface`, `--text`, `--series-*`…) with separate, hand-picked dark values: a `#191919` card surface, softened status colours, and re-validated chart colours.

### 22.10 Next.js 14 → 16 and React 18 → 19 (L7)

- **Why:** the remaining `npm audit` advisories were only fixed in new majors. The client now reports **0 vulnerabilities**.
- **What changed:**
  - `next`/`react`/`react-dom`/`eslint-config-next` bumped; `engines.node >= 20.9`.
  - ESLint 8 `.eslintrc.json` replaced by an ESLint 9 **flat config** ([eslint.config.mjs](client/eslint.config.mjs)); `next lint` was removed in Next 16, so the script is `eslint .`.
  - Turbopack is now the default bundler.
  - The new dynamic route reads `searchParams` as a **Promise** (a Next 15+ change).
- **Why so little else changed:** v2 already avoided deprecated patterns. There is no `ssr:false` hack and no `localStorage` at module load, and data fetching is plain client-side effects.

### 22.11 Committed end-to-end tests and CI (L8)

- [e2e/](e2e/) is a Playwright Test project with 37 tests:
  - [core.spec.js](e2e/tests/core.spec.js): 30 serial steps of one user session. These are the v2 audit's 28 workflows plus silent refresh and a console-error check.
  - [features.spec.js](e2e/tests/features.spec.js): 7 tests, each with a fresh account, covering categories and dates, combined filters, CSV download content, charts (tooltip, legend, table), dark mode persistence and pre-paint, the full email reset (including "other device is signed out"), and an invalid reset link.
- `playwright.config.js` starts both servers itself (`webServer`).
  - The client is a **production build**, compiled with `NEXT_PUBLIC_API_BASE_URL` pointing at the e2e API. `NEXT_PUBLIC_*` values are inlined at build time, so they can't be changed at runtime.
  - Dedicated ports (8100/3100).
  - Traces and screenshots are kept on failure.
- [ci.yml](.github/workflows/ci.yml) runs on every push to `main` and every PR, on Node 22:
  1. **server**: `npm ci`, `npm test`, `npm audit --omit=dev --audit-level=high`.
  2. **client**: `npm ci`, lint, build, audit.
  3. **e2e** (after both pass): installs Chromium and runs Playwright, uploading the HTML report if it fails.

  `concurrency` cancels outdated runs on the same branch.

### 22.12 Deployment guide

The two apps deploy independently. A typical free/cheap setup:

| Piece | Option | Settings |
|---|---|---|
| Database | **MongoDB Atlas** (free M0) | Create a DB user; allow the API host's IP (or 0.0.0.0/0 with a strong password); copy the `mongodb+srv://…` URI |
| API | **Render / Railway / Fly.io** (Node web service), root `server/` | Build `npm ci`, start `npm start`. Env: `NODE_ENV=production`, `MONGO_URL`, `JWT_SECRET` (≥ 32 random chars), `FRONTEND_URL=https://your-app.vercel.app`, `APP_URL` (same), `TRUST_PROXY=true`, `SMTP_*` + `MAIL_FROM` (e.g. Resend, Brevo, SES) |
| Client | **Vercel** (or Netlify), root `client/` | Env: `NEXT_PUBLIC_API_BASE_URL=https://your-api.onrender.com` (set **before** building) |

**Cookies across domains — the important decision:**
- **Recommended: same site.** Serve both under one registrable domain, e.g. `app.example.com` and `api.example.com`. Cookies stay `SameSite=Lax`, the CSRF posture is unchanged, and nothing else is needed.
- **Different sites** (e.g. `*.vercel.app` + `*.onrender.com`): set `COOKIE_SAMESITE=none` (the server requires `Secure`, i.e. HTTPS). Note [§15 L2](#15-known-limitations-and-future-roadmap): add CSRF tokens in that setup. Some browsers also block third-party cookies entirely, which is another reason to prefer one domain.
- **Alternative:** proxy `/api` through Next.js `rewrites` so the browser only ever talks to one origin.

**Checklist:**
- `GET /api/health` returns `db: "connected"`.
- Sign up, then sign in, and check that `Set-Cookie` has `Secure`.
- Request a password reset and check that the email arrives with an `https://` link.
- Run `npm audit` and confirm CI is green before promoting.
- Run one API instance (or add a Redis store for the rate limiter, L6).
- Migrations run automatically on boot and are idempotent, so rolling restarts are safe.

### 22.13 v3 fix log (problems found while building v3)

| ID | Problem | Impact | Fix | Proof |
|---|---|---|---|---|
| V1 | `sanitizeFilter` neutralised the server's **own** `$gt`/`$gte`/`$regex` operators | Reset links, search and date filters silently matched nothing | Wrap code-built operators in `mongoose.trusted()`; user input still type-checked | session + features tests |
| V2 | `Math.round(1.005 * 100)` = 100 | ₹1.005 stored as ₹1.00 | Round the product to 4 decimals first | "1.005 rounds to 1.01" |
| V3 | Partial update with `findOneAndUpdate` can't check cross-field rules | An expense could become "Income / Food" | Load → set → `save()`, so the schema validator sees the merged doc | "category must … belong to the type" |
| V4 | Parallel 401s would each call `/refresh` | Reuse detection would log the user out | Single-flight refresh promise in the interceptor + 30 s grace on the server | grace-window test, e2e silent refresh |
| V5 | Dev mailer crashed writing into a missing folder | No reset email in development/e2e | `mkdirSync(dirname, { recursive: true })` | e2e reset flow |
| V6 | Chart tooltip covered the bars it described | Values hidden while reading them | Tooltip placed beside the hovered column | visual check (light/dark/mobile screenshots) |
| V7 | "Forgot password?" inherited the uppercase button style | Inconsistent typography | Scoped `text-transform: none` | visual check |

### 22.14 Interview questions on v3

**Q. Why not just make the JWT last 7 days?**
> A long-lived bearer token can't be revoked without a database check on every request. The split gives fast, stateless checks for 15 minutes at a time, and puts revocation at the refresh step, which already touches the database.

**Q. What happens if someone steals a refresh token?**
> Whoever uses it first gets a new token, and the old one is marked consumed. When the other party later presents the consumed token (outside a 30-second grace window), the server sees reuse, revokes the entire token family, and both must sign in again. The token is also httpOnly and path-scoped, and only its hash is stored, so a database leak doesn't expose usable tokens.

**Q. Why store paise instead of rupees?**
> Integers are exact in floating point up to 2^53, so sums never drift. The API still speaks rupees; conversion happens at the edges. Existing data was converted by an idempotent startup migration using an aggregation-pipeline update.

**Q. How do you make migrations safe to run on every start?**
> Each step's filter selects only documents that still need the change (`amountPaise: {$exists: false}`), so a second run modifies nothing. The tests assert that the second run returns zero.

**Q. Why group monthly stats by the user's time zone?**
> Month boundaries are local. A purchase at 1 am on 1 December in India is still 30 November in UTC. `$dateToString` with `timezone` buckets it correctly. The tz value is validated against `Intl`.

**Q. How does the password reset avoid leaking which emails exist?**
> The same response every time, the email is sent without awaiting it (so timing doesn't differ), and the per-IP limit counts every request.

**Q. How do you avoid the dark-mode flash with SSR?**
> The server doesn't know the user's preference, so a blocking inline script sets `data-theme` before the first paint. React is told the attribute differs on purpose (`suppressHydrationWarning`), and components read it with `useSyncExternalStore`.

**Q. What is CSV injection?**
> Cells starting with `=`, `+`, `-` or `@` are executed as formulas by Excel and Sheets, which can exfiltrate data or run commands. User text is prefixed with `'` so it displays literally.

**Q. Why write the charts by hand instead of using a library?**
> Two simple charts didn't justify a large dependency. Owning the SVG made it easy to follow specific accessibility rules: keyboard-focusable hit areas, a table view, and validated colours per theme. With many chart types, a library like Recharts or visx would be the better trade-off.

**Q. How do you test the whole system, not just units?**
> Three layers: API integration tests against a real in-memory MongoDB; Playwright tests driving a production build in Chromium against the real API, including legacy data and email flows; and CI running all of it on every PR.
