# Personal Hub

A personal productivity platform with a modular app architecture. React SPA frontend + Express/SQLite backend in an npm workspaces monorepo. Single-user, local-first — no authentication.

**🌐 Landing page:** [prashanth261993.github.io/Personal-Hub](https://prashanth261993.github.io/Personal-Hub/) — a marketing/overview site for the project, built with Astro and deployed to GitHub Pages (source in [`landing/`](landing/)).

## Apps

| App | Route | Description | Status |
|-----|-------|-------------|--------|
| **Net Worth** | `/networth` | Track assets and liabilities for each family member, view trends, and get insights | Active |
| **Planning / Todo** | `/todo` | Ultra-modern task management with Kanban board, calendar view, recurring tasks, subtasks, rich-text notes, and drag-and-drop | Active |
| **Stocks** | `/stocks` | Track watchlist ideas and holdings with valuation metrics, Alpha Vantage refresh, rich research notes with image support, version history, dashboard search/sort/filters, custom presets, an AI-powered research agent, and Plaid brokerage sync (holdings, lots, transactions) | Active |
| **Funds** | `/funds` | Track hedge-fund 13F filings from SEC EDGAR (free): seed famous investors, manual refresh to pull recent quarters, view latest holdings, quarter-over-quarter changes (new/add/trim/exit), auto-link positions to tracked stocks, and a cross-fund screener for most-owned names | Active |

## Architecture

```
PersonalHub/
├── config/
│   ├── networth/                # Net Worth JSON configs
│   │   ├── family-members.json
│   │   ├── categories.json
│   │   └── goals.json
│   ├── stocks/                  # Stocks dashboard presets
│   ├── funds/                   # Funds 13F seed list (famous investors)
│   └── todo/                    # (reserved for future todo configs)
├── data/                        # SQLite databases (gitignored)
├── packages/
│   ├── shared/                  # @networth/shared — TypeScript types & utilities
│   ├── server/                  # Express API server (port 3001)
│   │   └── src/
│   │       ├── apps/
│   │       │   ├── networth/    # Net Worth routes
│   │       │   ├── stocks/      # Stocks routes, Alpha Vantage, MCP agent, presets, Plaid
│   │       │   ├── funds/       # Funds routes, SEC EDGAR client, screener, seed
│   │       │   └── todo/        # Todo routes (groups, todos, stats)
│   │       ├── db/              # Drizzle ORM + SQLite
│   │       └── lib/             # Shared server helpers
│   └── client/                  # Vite + React SPA (port 5173)
│       └── src/
│           ├── apps/
│           │   ├── networth/    # Net Worth pages & API
│           │   ├── stocks/      # Stocks pages, API, editor, theme, Agent chat & Brokerage
│           │   ├── funds/       # Funds pages (Dashboard, FundDetail, Screener) & API
│           │   └── todo/        # Todo pages, API & 16 components
│           ├── components/      # Platform-level components (Layout, etc.)
│           ├── lib/             # Shared client helpers
│           └── pages/           # Platform-level pages (Home)
└── package.json                 # npm workspaces root
```

**Key decisions:**
- **App-scoped structure**: Each app has its own directory under `config/`, `server/src/apps/`, and `client/src/apps/`
- **Namespaced API routes**: Each app is mounted at `/api/<appName>/*`
- **Config vs DB split**: App configurations are JSON files in `config/<appName>/` (version-controlled). Data lives in SQLite at `data/` (gitignored). The Todo app stores everything (groups + todos) in SQLite since they are dynamic user data.
- **Monetary values**: Stored as integers in cents. Liabilities are negative. Net worth = `SUM(all values)`
- **No authentication**: Personal tool — all data accessible to anyone with UI access

---

## Prerequisites

- [Node.js](https://nodejs.org/) v18 or later
- npm (comes with Node.js)

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Start the app

If you want manual Alpha Vantage refreshes in the Stocks app, create a local `.env` from `.env.example` and set `ALPHA_VANTAGE_API_KEY` before starting the server. To survive the free tier's 25-requests/day cap, set `ALPHA_VANTAGE_API_KEYS` to a comma-separated pool of keys instead — the server rotates to the next key when one hits its daily limit and auto-resets each key at midnight ET. To enable the AI-powered Stock Research Agent, also set `GITHUB_MODELS_TOKEN` (a GitHub PAT with `models:read` permission). To enable Plaid brokerage sync, set `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV`, and `PLAID_ENCRYPTION_KEY` (a 64-character hex key used to AES-256-GCM encrypt stored access tokens).

**Alpha Vantage troubleshooting:** Lookup and refresh each use two upstream requests (`OVERVIEW` and `GLOBAL_QUOTE`). Actual rate limits return HTTP 429; other provider failures return 502 with a credential-redacted message. Only explicit daily-limit messages block a key locally until the ET date changes. Short-window or ambiguous throttles remain retryable; premium-access and invalid-key errors do not exhaust the pool. Locally blocked retries retain the original daily-limit reason. Restarting clears local state, not the provider's quota.

Server console entries prefixed `[AlphaVantage]` include a timestamp, source (`lookup`, `refresh`, or `agent`), operation, outcome, and hashed key identifier. `request` entries identify upstream attempts; `blocked` entries do not consume quota. Agent entries count MCP tool invocations, not guaranteed provider request counts. The in-app Stocks Agent uses the singular key, or the first pool key if no singular key is configured; it does not share the refresh client's rotation state. The VS Code Stock Researcher workflow uses free web sources instead. Logs are not a persistent usage ledger and cannot recover earlier usage or usage outside this app. Run the quota-free regression tests with `node --import tsx --test packages/server/tests/alphaVantage.test.ts packages/server/tests/alphaVantageMcp.test.ts`.

The Funds app needs no API key — it reads filings directly from the free SEC EDGAR endpoints. SEC requires a descriptive `User-Agent` header and asks clients to stay under 10 requests/second; the EDGAR client sets a `PersonalHub/1.0` User-Agent and serializes requests with a minimum interval to comply.

```bash
npm run dev
```

- **Server** starts on `http://localhost:3001`
- **Client** starts on `http://localhost:5173`

The client proxies all `/api` requests to the server.

### 3. Open in browser

Navigate to **http://localhost:5173** — the Home page shows all available apps.

---

## API Endpoints

### Platform

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/system/backup/status` | Backup configuration, last backup/upload, errors |
| POST | `/api/system/backup` | Run an encrypted backup now (`{ upload?: boolean }`) |

### Net Worth (`/api/networth`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/networth/members` | Get family members config |
| PUT | `/api/networth/members` | Update family members config |
| GET | `/api/networth/categories` | Get asset/liability categories |
| PUT | `/api/networth/categories` | Update categories config |
| GET | `/api/networth/goals` | Get financial goals |
| PUT | `/api/networth/goals` | Update financial goals |
| GET | `/api/networth/snapshots` | List all snapshots with summary totals |
| POST | `/api/networth/snapshots` | Create a new snapshot with entries |
| GET | `/api/networth/snapshots/:id` | Get a snapshot with all its entries |
| PUT | `/api/networth/snapshots/:id` | Update a snapshot (replace entries) |
| DELETE | `/api/networth/snapshots/:id` | Delete a snapshot and its entries |
| POST | `/api/networth/snapshots/:id/carry-forward` | Clone a snapshot's entries |
| GET | `/api/networth/insights/trends` | Time-series net worth data for charts |
| GET | `/api/networth/insights/summary` | Current totals, changes, breakdowns |

### Todo (`/api/todo`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/todo/groups` | List all groups ordered by sort_order |
| POST | `/api/todo/groups` | Create a new group |
| PUT | `/api/todo/groups/reorder` | Batch reorder groups |
| PUT | `/api/todo/groups/:id` | Update a group |
| DELETE | `/api/todo/groups/:id` | Delete a group and its todos |
| GET | `/api/todo/todos` | List todos (filterable: `?groupId=`, `?status=`, `?priority=`, `?dueBefore=`, `?dueAfter=`) |
| POST | `/api/todo/todos` | Create a new todo |
| GET | `/api/todo/todos/:id` | Get todo with subtasks |
| PUT | `/api/todo/todos/:id` | Update a todo |
| DELETE | `/api/todo/todos/:id` | Delete a todo and its subtasks |
| PUT | `/api/todo/todos/:id/move` | Move todo to a different group |
| PUT | `/api/todo/todos/:id/complete` | Mark complete (recurring: logs completion, stays open) |
| PUT | `/api/todo/todos/:id/reopen` | Reopen a completed todo |
| POST | `/api/todo/todos/:id/detach` | Detach one recurring calendar instance into a standalone todo on a new date |
| PUT | `/api/todo/todos/reorder` | Batch reorder todos |
| GET | `/api/todo/stats` | Aggregated stats (open/completed counts, streaks, daily completions) |
| GET | `/api/todo/stats/calendar?month=YYYY-MM` | Calendar data with expanded recurring instances |

### Stocks (`/api/stocks`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/stocks` | Dashboard summary plus all active tracked stocks |
| GET | `/api/stocks/summary` | Lightweight home-card summary for tracked names and upside |
| POST | `/api/stocks` | Create a stock record and initial version entry |
| GET | `/api/stocks/:id` | Get stock detail with effective metrics and version history |
| PUT | `/api/stocks/:id` | Update a stock record and append a version |
| DELETE | `/api/stocks/:id` | Delete a stock, its metrics cache, and version history |
| GET | `/api/stocks/:id/history` | List saved versions for a stock |
| GET | `/api/stocks/:id/transactions` | List imported buy/sell/dividend/transfer/fee transactions for a stock |
| GET | `/api/stocks/:id/lots` | List open tax lots with computed cost basis, gain/loss, holding days, and long-term flag |
| GET | `/api/stocks/:id/metrics-history` | Time series of metric values derived from version history (deduped per date) |
| POST | `/api/stocks/:id/refresh` | Manually refresh Alpha Vantage metrics for one stock |
| GET | `/api/stocks/presets` | List saved dashboard filter presets |
| POST | `/api/stocks/presets` | Create a filter preset |
| PUT | `/api/stocks/presets/:id` | Update a filter preset |
| DELETE | `/api/stocks/presets/:id` | Delete a filter preset |
| POST | `/api/stocks/plaid/link-token` | Create a Plaid Link token |
| POST | `/api/stocks/plaid/exchange` | Exchange a Plaid public token, persist an encrypted connection |
| POST | `/api/stocks/plaid/preview/:connectionId` | Preview Plaid holdings matched against tracked stocks (no writes) |
| POST | `/api/stocks/plaid/sync/:connectionId` | Sync selected symbols: holdings, lots (FIFO sells), and transactions |
| GET | `/api/stocks/plaid/connections` | List connected brokerage institutions |
| DELETE | `/api/stocks/plaid/connections/:id` | Delete a connection and reset linked stocks to manual sync |
| POST | `/api/stocks/agent/chat` | Chat with the AI research agent (SSE stream) |
| GET | `/api/stocks/:id/decisions` | List research verdicts (from `decision.json`), newest first |
| POST | `/api/stocks/:id/decisions` | Validate and upsert a research verdict for its `asOf` date |
| DELETE | `/api/stocks/:id/decisions/:decisionId` | Delete a research verdict |

### Funds (`/api/funds`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/funds` | Dashboard rows: each tracked fund with latest-filing quarter, total value, position count, and top holding |
| GET | `/api/funds/summary` | Home-card summary (tracked count, total positions, refreshed-today count) |
| POST | `/api/funds` | Track a new fund by CIK |
| GET | `/api/funds/screener` | Cross-fund screener: most-owned positions aggregated by CUSIP across every fund's latest filing |
| GET | `/api/funds/:id` | Fund detail with the list of imported filings |
| GET | `/api/funds/:id/holdings?filingId=` | Holdings for a filing (defaults to the latest) |
| GET | `/api/funds/:id/deltas?from=&to=` | Quarter-over-quarter position changes (new/add/trim/exit/hold); defaults to the latest two filings |
| POST | `/api/funds/:id/refresh` | Pull recent 13F-HR filings from SEC EDGAR (backfills prior quarters) and auto-link positions to tracked stocks |
| POST | `/api/funds/holdings/:holdingId/link` | Manually map a holding (by CUSIP) to a ticker / tracked stock |
| DELETE | `/api/funds/:id` | Stop tracking a fund and delete its filings and holdings |

---

## Client Pages

| Route | Page | Description |
|-------|------|-------------|
| `/` | Home | App launcher with summary cards |
| `/networth` | Dashboard | Net worth summary, trend chart, pie charts |
| `/networth/admin` | Admin | Manage family members and categories |
| `/networth/snapshots` | Snapshots | List of all snapshots |
| `/networth/snapshots/new` | New Snapshot | Create a snapshot with entries |
| `/networth/snapshots/:id` | Edit Snapshot | View and modify a snapshot |
| `/networth/insights` | Insights | Trends, projections, goal tracking |
| `/todo` | Todo Dashboard | Quick add, today's focus, overdue/upcoming, stats, and Kanban board |
| `/todo/calendar` | Todo Calendar | Monthly calendar grid with todo chips per day and drag-to-reschedule support |
| `/stocks` | Stocks Dashboard | Finance-style dashboard for tracked stocks with upside and valuation metrics |
| `/stocks/new` | New Stock | Create a stock record with thesis, notes, and manual overrides |
| `/stocks/:id` | Stock Detail | Research verdict panel (action, fair value, zone ladder, scenarios, thesis breakers, decision timeline), full-width metrics, research journal with image support, and version history |
| `/stocks/agent` | Stock Agent | AI-powered research assistant chat using Alpha Vantage via MCP |
| `/stocks/brokerage` | Brokerage | Connect Plaid accounts, preview/select holdings, and sync into tracked stocks |
| `/funds` | Funds Dashboard | Tracked funds with latest-quarter value, position count, top holding, and per-fund refresh |
| `/funds/screener` | Funds Screener | Searchable/sortable cross-fund table of most-owned positions with links to funds and tracked stocks |
| `/funds/:id` | Fund Detail | Filing selector, Holdings tab, and Changes tab (color-coded QoQ deltas) with cross-links to Stock Detail |
| `/help` | Help | In-app guide |

---

## Adding a New App

1. **Config**: Create `config/<appName>/` with JSON config files
2. **Shared types**: Add types to `packages/shared/src/index.ts`
3. **Server routes**: Create `packages/server/src/apps/<appName>/` with route files and an `index.ts` router aggregator. Mount in `packages/server/src/index.ts` at `/api/<appName>`
4. **Client pages**: Create `packages/client/src/apps/<appName>/` with `api.ts` and `pages/` directory
5. **Routing**: Add routes in `packages/client/src/App.tsx` under `/<appName>/*`
6. **Navigation**: Add a sidebar section in `packages/client/src/components/Layout.tsx`
7. **Home card**: Add a summary card in `packages/client/src/pages/Home.tsx`

---

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start both server and client in dev mode |
| `npm run build` | Build all packages for production |
| `npm run db:generate` | Generate Drizzle migration files |
| `npm run db:migrate` | Run Drizzle migrations |
| `npm run db:studio` | Open Drizzle Studio to browse the database |
| `npm run backup` | Encrypted backup of all local data (+ GitHub upload) — see [Data Backup](#data-backup) |
| `npm run restore` | Restore from a backup — see [Data Backup](#data-backup) |

---

## Configuration Files

Config files live in `config/<appName>/`. Most are version-controlled. The personal Net Worth configs (`family-members.json`, `categories.json`, `goals.json`) are **gitignored**: on a fresh checkout they are seeded from the committed `*.example.json` templates, and `npm run restore` brings back the real ones.

### .env

Server environment variables are loaded from the repo root `.env` first, then `packages/server/.env` as a fallback.

```env
PORT=3001
ALPHA_VANTAGE_API_KEY=your_alpha_vantage_api_key_here

# Stocks Agent (GitHub Models or any OpenAI-compatible endpoint)
GITHUB_MODELS_TOKEN=your_github_pat_with_models_read
AGENT_MODEL=gpt-4o-mini
AGENT_BASE_URL=https://models.github.ai/inference

# Plaid Brokerage Integration
PLAID_CLIENT_ID=your_plaid_client_id
PLAID_SECRET=your_plaid_sandbox_secret
PLAID_ENV=sandbox
PLAID_ENCRYPTION_KEY=your_64_char_hex_key_for_aes256

# Encrypted backups (see Data Backup)
BACKUP_PASSPHRASE=a_long_random_passphrase_kept_in_your_password_manager
BACKUP_GITHUB_REPO=your-user/your-private-backup-repo
BACKUP_GITHUB_USER=your-user
```

### config/networth/family-members.json

```json
{
  "members": [
    { "id": "member-1", "name": "Alice", "color": "#4F46E5" },
    { "id": "member-2", "name": "Bob", "color": "#10B981" }
  ]
}
```

### config/networth/categories.json

Contains `assetCategories` and `liabilityCategories` arrays. Each category has an `id`, `name`, and `icon` (Lucide icon name).

### config/networth/goals.json

```json
{
  "goals": [
    {
      "id": "goal-1",
      "name": "Reach $500k combined",
      "targetValue": 50000000,
      "targetDate": "2027-12-31",
      "createdAt": "2026-01-01T00:00:00.000Z"
    }
  ]
}
```

> **Note:** `targetValue` is in cents (50000000 = $500,000).

---

## Todo App

The Planning / Todo app is a feature-rich task manager built with an ultra-modern UI:

- **Dashboard** — 5 widgets: Quick Add bar, Today's Focus, Overdue & Upcoming, Completion Stats (with animated counters and streak tracking), and a full Kanban board
- **Kanban Board** — groups as columns, drag-and-drop todos between groups via @dnd-kit, inline expand to edit
- **Calendar** — custom-built month grid with date-fns, todo chips per day, month navigation with slide animation, and drag-and-drop rescheduling between days
- **Priorities** — 3 levels (High/red, Medium/amber, Low/green) with color-coded badges
- **Recurring Tasks** — daily, weekly, monthly, yearly with custom intervals and weekday selection. Recurring todos stay open; completions are tracked per-date. Dragging a recurring calendar instance to a new day detaches that occurrence into a standalone todo and records the original date as a recurrence exception
- **Subtasks** — todos with a `parentId` (same table, max 1 level deep)
- **Rich Notes** — Tiptap WYSIWYG editor with bold, italic, headings, bullet list, task checklist, code blocks, links, images (paste/drag-drop as base64), and horizontal rules
- **Groups** — dynamic groups with custom name, color, and Lucide icon (auto-suggested from name keywords)
- **Animations** — Framer Motion for layout transitions, React Spring for animated counters and micro-interactions

### Todo Tech Stack

| Package | Purpose |
|---------|--------|
| `@dnd-kit/core` + `@dnd-kit/sortable` | Drag-and-drop for Kanban board and calendar rescheduling |
| `framer-motion` | Layout animations, presence, page transitions |
| `@react-spring/web` | Spring-physics animated counters |
| `@tiptap/react` + extensions | Rich-text WYSIWYG editor with image and link support |
| `date-fns` | Date manipulation for calendar and recurrence |

---

## Stocks App

The Stocks app is a finance-oriented research workspace for both watchlist ideas and held positions:

- **Tracking Modes** — each stock can be `watchlist`, `holding`, or `both`
- **Version History** — every save appends a full stock version snapshot so thesis and override changes remain auditable
- **Manual API Refresh** — Alpha Vantage refreshes are explicit, per-stock actions instead of background polling
- **Valuation Metrics** — dashboard and detail pages surface current price, analyst target, P/E, P/B, P/S, EPS growth, and derived upside percentage
- **Dashboard Search & Filters** — text search, 18 sort options, sector filter, 9 numeric range filters, and saved custom presets (`config/stocks/presets.json`)
- **Rich Research Notes** — full-width Research Journal section with Tiptap editor supporting images (paste, drag-drop, toolbar upload as base64), links, headings, and task lists
- **AI Research Agent** — chat-based assistant at `/stocks/agent` powered by GitHub Models (or any OpenAI-compatible endpoint) with Alpha Vantage tools via MCP. Supports real-time streaming via SSE
- **Deep Research & Verdicts** — the `/research-stock` Copilot prompt (Stock Researcher agent + `stock-research` skill) writes a cited knowledge report plus a decision layer to the gitignored `research/<TICKER>/`. The decision layer covers valuation models, probability-weighted price scenarios, price levels computed from downloaded prices, sentiment/positioning, a red-team critique, and a verdict. It runs in four modes: full, refresh (adds a delta + scores past calls), earnings, and compare. The verdict (`decision.json`) is posted to the app, which shows the action, fair value and buy/accumulate/hold/trim/sell zones against the live price on Stock Detail, and adds verdict badges/filters to the dashboard
- **Plaid Brokerage Sync** — connect an investment account at `/stocks/brokerage` via Plaid Link, preview holdings matched against tracked symbols, then sync selected symbols. Sync updates shares and average cost basis, imports investment transactions (deduped by Plaid transaction ID), creates per-purchase tax lots, applies FIFO on sells, and recomputes cost basis from remaining lots. Access tokens are AES-256-GCM encrypted at rest
- **Tax Lots & Metrics History** — the detail page surfaces open lots (cost basis, gain/loss, holding days, long-term flag) and a price-target/valuation history chart derived from version snapshots
- **Dark Finance UI** — the Stocks experience has app-scoped dark/light theming without re-theming the rest of the platform
- **Toast Notifications** — global mutation feedback via `react-hot-toast` and TanStack Query `MutationCache`

### Stocks Data Model

- `stocks` stores the latest editable stock state
- `stock_metrics_cache` stores the latest Alpha Vantage-enriched metrics and refresh status
- `stock_versions` stores append-only historical snapshots for each save or API-driven metadata update
- `stock_research_decisions` stores research verdicts (one per stock per `as_of` date; the payload mirrors `decision.json`, with prices in dollars)
- `plaid_connections` stores connected institutions with AES-256-GCM-encrypted access tokens (unique by `item_id`)
- `stock_lots` stores per-purchase tax lots (remaining + original quantity, price, fees, source) decremented via FIFO on sells
- `stock_transactions` stores the imported buy/sell/dividend/transfer/fee history (deduped by `plaid_transaction_id`)

---

## Data Backup

All personal data is local-only and gitignored: `data/networth.db`, `research/`, `.env`, and the Net Worth configs (`config/networth/{family-members,categories,goals}.json`). The backup tool bundles all of it (plus the rest of `config/`) into a single **encrypted** archive.

### How it works

- **What's included:** a consistent online copy of the SQLite DB (WAL contents included, safe while the server runs), `research/`, `config/`, `.env`, and `packages/server/.env`.
- **Encryption:** tar.gz → AES-256-GCM with a key derived via scrypt from `BACKUP_PASSPHRASE`. Archives use the `.phbk` extension. **Store the passphrase in a password manager — without it a backup cannot be restored.**
- **Verification:** every backup is decrypted again after writing, and every file's SHA-256 checksum, the DB integrity check, and the per-table row counts are verified. A backup that fails verification is deleted and reported as an error.
- **Local copies:** written to `BACKUP_DIR` (default `~/PersonalHub-backups`). The newest `BACKUP_KEEP_LOCAL` (default 14) are kept.
- **Off-site copies:** if `BACKUP_GITHUB_REPO` is set, each archive is uploaded as a GitHub **Release asset** in that (private) repo through the `gh` CLI. The newest `BACKUP_KEEP_REMOTE` (default 30) releases are kept. Release assets keep git history small. `BACKUP_GITHUB_USER` picks which logged-in `gh` account is used; set `BACKUP_GITHUB_TOKEN` instead to skip the `gh` login.
- **Automatic:** while the server is running it backs up (and uploads) whenever the last backup is older than `BACKUP_INTERVAL_HOURS` (default 24). Set `BACKUP_AUTO=false` to disable.
- **UI:** the Home page shows when the last backup ran and whether the upload succeeded, and has a **Back up now** button.

### Commands

| Command | Description |
|---------|-------------|
| `npm run backup` | Create + verify + upload a backup (`-- --no-upload` for local only) |
| `npm run backup:list` | List local and remote backups |
| `npm run backup:status` | Show configuration and the last run |
| `npm run backup:verify -- <file>` | Decrypt and verify an archive without restoring |
| `npm run restore -- --remote [tag]` | Restore the latest (or a specific) GitHub backup |
| `npm run restore -- --latest-local` | Restore the newest local backup |
| `npm run restore -- <file.phbk>` | Restore a specific archive |

Restore flags: `--yes` skips the confirmation prompt, `--skip-env` keeps your current `.env` files, and `--repo owner/name` overrides `BACKUP_GITHUB_REPO`.

Before restoring, the tool:

- refuses to run while the dev server is up;
- verifies the archive completely;
- saves your **current** data to a `*-pre-restore.phbk` archive.

It then replaces `data/networth.db` and `research/`, merges `config/`, and restores the `.env` files.

### Setting up on a new machine

```bash
git clone https://github.com/Prashanth261993/Personal-Hub.git && cd Personal-Hub
npm install
gh auth login                      # as the account that owns the backup repo
npm run restore -- --remote --repo <owner>/<backup-repo>   # prompts for the passphrase
npm run dev
```
