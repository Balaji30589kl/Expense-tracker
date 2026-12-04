# Expense Tracker

[![CI](https://github.com/Balaji30589kl/Expense-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/Balaji30589kl/Expense-tracker/actions/workflows/ci.yml)

A full-stack personal finance app: record income and expenses, search and filter your history, see monthly charts, and always know your balance.

**Stack:** Next.js 16 (React 19) · Express 4 · MongoDB (Mongoose 8) · JWT access + rotating refresh tokens in httpOnly cookies · bcrypt · Playwright · GitHub Actions

## Features
- Sign up / sign in with hashed passwords; sessions renew silently (15-min access token + rotating refresh token with theft detection)
- Forgot / reset password by email (single-use 30-minute link, signs out every device)
- Add, edit and delete transactions with a **category** and the **date** they happened
- Totals across all transactions; money stored as integer paise, so totals are exact
- Search, filter by type / category / date range, server-side pagination
- Charts: income vs expenses per month and expenses by category, with a table view
- CSV export of the filtered transactions (safe against spreadsheet formula injection)
- Dark mode (remembers your choice, follows the OS by default, no flash on load)
- Per-user data isolation, input validation, rate limiting, security headers

## Quick start
```bash
# 1. API
cd server
cp .env.example .env        # then set MONGO_URL and JWT_SECRET
npm install
npm run dev                 # http://localhost:8000  (reset emails are printed here without SMTP)

# 2. Client (new terminal)
cd client
npm install
npm run dev                 # http://localhost:3000
```
Requires Node.js 20.9+.

## Tests
```bash
cd server && npm test                       # 43 API tests against an in-memory MongoDB
cd client && npm run lint && npm run build  # ESLint + production build
cd e2e && npm install && npx playwright install chromium && npx playwright test   # 37 browser tests
```
CI runs all of these on every push and pull request ([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Documentation
- **[STUDY_GUIDE.md](STUDY_GUIDE.md)**: start here. Every folder and file explained, the tech stack with definitions, which file answers which interview question, and a study plan.
- **[DOCUMENTATION.md](DOCUMENTATION.md)**: the deep dive.

Everything else is in **[DOCUMENTATION.md](DOCUMENTATION.md)**: architecture, API reference, data model, state management, workflows, the fix logs, how every v3 feature works (§22), a deployment guide (§22.12), known limitations, troubleshooting and interview preparation.
