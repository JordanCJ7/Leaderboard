# SLIIT SESC GitHub Organization Monitor & Leaderboard

A transparent contribution monitoring platform and engineering leaderboard for the **Software Engineering Student Community of SLIIT** (`github.com/sliitsesc`).

## Key Capabilities

- **Transparent Deterministic Scoring (Layer 1)**: Evaluates merged PRs, code reviews, default-branch commits, and issue management using objective engineering heuristics (`Event Score = Base × Quality Multiplier × Repo Tier Weight × Anti-Gaming Factor`).
- **Auditable Score Receipts**: Every contributor profile displays an itemized ledger showing exact base points, quality rules applied (CI checks, tests, linked issues, inline review comments, conventional commits), and multipliers.
- **Public + Private Repo Support**: Tracks both public and private `sliitsesc` repositories. Private repo points count toward member scores and org totals, while private repo names, titles, and links remain masked unless signed in as an `sliitsesc` GitHub member.
- **Organization Pulse & Per-Repo Monitoring**: Tracks org-wide velocity, tech stack distribution, repository health (`Active`, `Needs Review`, `Stale`, `Archived`), and **Bus Factor** continuity risk.
- **Owner Governance (`/admin`)**: Org Owners can adjust repo tiers (`Production 1.5x`, `Community 1.0x`, `Academic 0.5x`, `Excluded 0x`), edit scoring weights, recalculate historical scores, trigger manual syncs, and export CSV reports.

---

## 1. Database Setup (Neon or Supabase PostgreSQL)

1. Create a free PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com).
2. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
3. Set `DATABASE_URL` (pooled connection string) and `DIRECT_URL` (direct non-pooled connection string).
4. Push the Prisma schema and optionally seed sample data:
   ```bash
   npx prisma db push
   npm run db:seed
   ```

---

## 2. GitHub App & OAuth Setup (`sliitsesc`)

### A. GitHub App (for Public + Private Repo Ingestion & Webhooks)
1. In `sliitsesc` Organization Settings → **Developer settings → GitHub Apps → New GitHub App**:
   - **Webhook URL**: `https://<your-vercel-domain>/api/webhooks/github`
   - **Webhook secret**: Generate a random secret and save as `GITHUB_WEBHOOK_SECRET`
   - **Repository Permissions**:
     - Checks: **Read-only**
     - Contents: **Read-only**
     - Issues: **Read-only**
     - Metadata: **Read-only**
     - Pull requests: **Read-only**
   - **Organization Permissions**:
     - Members: **Read-only**
   - **Subscribe to events**: `Pull request`, `Pull request review`, `Issues`, `Push`
2. Generate a Private Key (`.pem`), convert newlines to `\n` for `GITHUB_APP_PRIVATE_KEY`, and install the App on **All repositories** in `sliitsesc`.
3. Note the **App ID** (`GITHUB_APP_ID`) and **Installation ID** from the installation URL (`GITHUB_APP_INSTALLATION_ID`).
   *(For quick local testing, you can alternatively set `GITHUB_TOKEN` with `repo` and `read:org` scopes.)*

### B. GitHub OAuth App (Member Sign-In & Owner Admin Panel)
1. Create an OAuth App in `sliitsesc` Organization Settings → **OAuth Apps**:
   - **Authorization callback URL**: `https://<your-vercel-domain>/api/auth/callback` (or `http://localhost:3000/api/auth/callback` locally)
2. Set `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, `SESSION_SECRET`, and `NEXT_PUBLIC_APP_URL`.

---

## 3. Running Locally & Deploying on Vercel

```bash
npm install
npm run dev
```

Run tests and typechecking:
```bash
npm test
npx tsc --noEmit
npm run build
```

On **Vercel**, add all `.env` variables in Project Settings → Environment Variables. `vercel.json` automatically schedules a nightly sync at `02:00 UTC` via `/api/cron/sync` (protected by `CRON_SECRET`).
