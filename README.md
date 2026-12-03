# LendLoop

**Borrow what you need. Lend what you don't.**

A neighborhood tool-lending marketplace. **Milestone 2** ships the complete core lending
experience: accounts synced from Clerk, tool listings with photo uploads, the full borrow
request → approval → loan → return lifecycle, and an admin area for moderation.
**Milestone 3** adds self-hosted [n8n](https://n8n.io) automation: HMAC-authenticated borrow
request notifications and a daily overdue-reminder job. n8n is run locally through npm;
Convex Cloud communicates with local n8n through a Cloudflare Quick Tunnel during
development. Docker Compose is included as an optional alternative, but was not used for
our tested development setup.

## Stack

- [Next.js](https://nextjs.org) **App Router** (16.x), TypeScript **strict**
- [Tailwind CSS](https://tailwindcss.com) v4
- [shadcn/ui](https://ui.shadcn.com) (Radix, `components.json`, CSS variables)
- [Clerk](https://clerk.com) authentication (`@clerk/nextjs`, Clerk Core 3)
- [Convex](https://convex.dev) database + backend, Clerk-authenticated (`convex`, `convex/react-clerk`)
- [n8n](https://n8n.io) self-hosted automation engine (npm, Milestone 3)
- npm

## Requirements

- **Node.js** 20+ (developed on Node 26), **npm** 10+
- A **Clerk** account/application for real authentication
- A **Convex** account/deployment for real database connectivity
- **Docker** (Desktop on Windows/macOS, Engine on Linux) for the optional local n8n engine (Docker Compose is an optional alternative; n8n was run via npm in our tested setup)
- **cloudflared** only while developing against Convex Cloud (see
  [Cloudflare Quick Tunnel](#cloudflare-quick-tunnel-development-only))

The app builds and renders without credentials; authenticated and database-backed views show
**understandable setup instructions** instead of fake data or confusing runtime errors. No
credentials are hardcoded; nothing is silently unprotected.

## Quick start

```bash
npm install
cp .env.example .env.local     # then fill in real values (never commit .env.local)
npm run dev                    # http://localhost:3000
```

### Scripts

| Command            | What it does                                      |
| ------------------ | ------------------------------------------------- |
| `npm run dev`      | Start the dev server                              |
| `npm run build`    | Production build                                  |
| `npm run start`    | Serve the production build                        |
| `npm run lint`     | ESLint                                            |
| `npm run typecheck`| TypeScript check (`tsc --noEmit`)                 |
| `npm test`         | Run the Convex backend test suite (Vitest)        |

## Clerk setup

Follow the official guide: <https://clerk.com/docs/nextjs/getting-started/quickstart>
(Clerk Core 3, `@clerk/nextjs`).

1. Create a Clerk application at <https://dashboard.clerk.com>.
2. In **API keys**, copy your **Publishable key** (`pk_test_…` / `pk_live_…`) and
   **Secret key** (`sk_test_…` / `sk_live_…`) into `.env.local`:
   ```bash
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_…
   CLERK_SECRET_KEY=sk_test_…
   ```
3. Keep `CLERK_SECRET_KEY` server-only. Never expose it to the client or commit it.
4. The app uses Clerk's current Next.js proxy convention: `clerkMiddleware()` in
   **`proxy.ts`** at the project root (Next.js 16 renamed `middleware.ts` → `proxy.ts`).
   `/dashboard` is protected with `auth.protect()` **and** re-checked server-side with
   `auth()`. No fake authentication.
5. Redirect env (already in `.env.example`, matching `app/sign-in` / `app/sign-up`):
   ```bash
   NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
   NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
   NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/dashboard
   NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/dashboard
   ```
6. `<ClerkProvider>` wraps the app inside `<body>`; `<Show when="signed-in">` /
   `<Show when="signed-out">` (Clerk Core 3) drive sign-in/sign-out controls.

> Clerk's own docs recommend `npx -y clerk@latest init`, which can scaffold provider +
> proxy and provision *temporary development keys*. This project scaffolds the documented
> integration manually and **does not create or commit any credentials**. You can run
> `npx -y clerk@latest init` yourself if you prefer; it writes keys to a git-ignored
> `.env.local`.

## Convex setup

Follow the official guides: <https://docs.convex.dev/quickstart/nextjs> and
<https://docs.convex.dev/auth/clerk>.

1. Create a Convex deployment. Then, in a separate terminal:
   ```bash
   npx convex dev          # creates/selects a deployment, writes NEXT_PUBLIC_CONVEX_URL,
                           # syncs `convex/`, and keeps generated types fresh
   ```
   `NEXT_PUBLIC_CONVEX_URL` is written to `.env.local`. Set it manually if you prefer.
2. **Clerk + Convex auth** (official current integration):
   - In Clerk, activate the **Convex integration**:
     <https://dashboard.clerk.com/apps/setup/convex> (application ID `convex`). Copy your
     Clerk **Frontend API URL** (e.g. `https://verb-noun-00.clerk.accounts.dev`).
   - On the Convex deployment set the issuer domain:
     ```bash
     npx convex env set CLERK_JWT_ISSUER_DOMAIN https://verb-noun-00.clerk.accounts.dev
     ```
   - `convex/auth.config.ts` registers Clerk as the `convex` audience provider; run
     `npx convex dev` (or `npx convex deploy`) to sync. `CLERK_JWT_ISSUER_DOMAIN` is
     declared in `convex/convex.config.ts`.
3. The client uses `ConvexProviderWithClerk` + `useAuth` from `@clerk/nextjs`
   (`components/convex-client-provider.tsx`), inside `<ClerkProvider>`. `<ClerkProvider>`
   wraps Convex, not the reverse.
4. Regenerate types without a running backend when needed: `npx convex codegen`
   (generated code in `convex/_generated/` **is committed**).

## Data model

Defined in `convex/schema.ts`:

| Table            | Purpose                                                                 |
| ---------------- | ----------------------------------------------------------------------- |
| `users`          | One row per Clerk user: `clerkSubject`, name, role, trusted-lender flag |
| `tools`          | Listings owned by a Clerk subject; public/private, photos, daily rate   |
| `borrowRequests` | A borrower's intent for a tool and date range (`pending` → outcome)     |
| `loans`          | Created transactionally when a request is approved; `active` → returned |
| `automationEvents` | Outbound borrow-request events + delivery state/idempotency keys     |
| `reminderLogs`   | One overdue-reminder record per loan per UTC day (inbound idempotency)   |

Identity always comes from the verified Clerk JWT (`identity.subject`). Money is stored as
integer cents; dates as `YYYY-MM-DD`. Only coarse location labels are accepted.

## Borrowing lifecycle

1. A signed-in neighbor requests a public, available tool for a date range.
2. The owner approves or declines the request (only the owner can do either).
3. Approval creates an **active loan** in the same transaction and marks the tool unavailable.
4. The lender marks the loan returned, which makes the tool available again.
5. The borrower may cancel a pending request; the lender may cancel a loan that has not started.

Requests, loans, and admin actions are all enforced server-side — hiding UI is never the
authorization boundary.

### Availability behavior (current design)

- When a tool has an active loan, it becomes **unavailable to all borrowers**, regardless of
  the dates they select. It becomes available again when the lender marks the loan as
  returned, or when an eligible pre-start loan is cancelled.
- Pending requests are checked for overlapping date ranges. Different borrowers cannot submit
  overlapping pending requests for the same tool.
- Date-specific availability (allowing a tool to be booked for non-overlapping future dates
  while a loan is active) and a booking calendar are **not implemented**.

## Automation (Milestone 3)

LendLoop uses a **self-hosted n8n** instance for notifications and scheduled reminders. n8n is
never required for the lending app to work: if automation is not configured, borrow requests
still succeed, events are recorded as `skipped`, and the automation HTTP routes fail closed.

```
Next.js + Clerk ──► Convex Cloud ──HMAC POST──► Cloudflare Quick Tunnel ──► local n8n
                       ▲                                                     │
                       └────────────── HMAC GET/POST (overdue loans, ────────┘
                                       reminder write-back)
```

### Workflow A — borrow request notifications

`n8n/workflows/borrow-request-notifications.json`

1. Convex records an `automationEvents` row **inside the same transaction** as the borrow
   request change (`created`, `approved`, `declined`, `cancelled`). A failed mutation therefore
   never produces an event.
2. After commit, the `automation.deliverBorrowEvent` action signs the stored payload and POSTs
   it to `N8N_BORROW_WEBHOOK_URL`.
3. n8n verifies the HMAC signature, rejects stale timestamps, ignores duplicate idempotency
   keys, routes by event type, and writes a structured **mock notification** to the n8n log.
4. Delivery is retried up to 3 times with backoff; terminal failures are stored in
   `automationEvents.status = "failed"` for inspection. Successful deliveries are
   `delivered`; missing configuration is `skipped`.

The mock destination is intentionally development-friendly and free. To add email, Slack,
Discord, or another provider later, add/replace the destination node after **Compose Mock
Notification** (Workflow A) or **Prepare Mock Reminders** (Workflow B). The Convex integration
does not change.

### Workflow B — daily overdue reminders

`n8n/workflows/daily-overdue-reminders.json`

1. A Schedule Trigger runs daily at **08:00 UTC**.
2. n8n signs a `GET /automation/overdue-loans?limit=100` request and calls Convex.
3. Convex returns only active loans whose `dueDate` is before today and that have not already
   been reminded today: `loanId`, `toolName`, `borrowerName`, `dueDate`, `daysOverdue`.
4. n8n logs a mock reminder per loan, then signs and POSTs the results to
   `POST /automation/overdue-reminders`.
5. Convex writes one `reminderLogs` row per loan per UTC day. A retry or duplicate POST is
   counted as a duplicate and does **not** send/write again. Ineligible loans are returned in
   `rejected` without failing the batch.
6. The next GET automatically excludes loans already reminded today.

Reminder status and timestamps live in `reminderLogs` (`status`, `channel`, `messageId`,
`remindedOn`, `createdAt`). The existing loan model is used as-is; no parallel loan system.

### HMAC signing and replay protection

Both directions use **HMAC-SHA256** with separate secrets. Signatures are lowercase hex,
prefixed with `sha256=`. Receivers use constant-time comparison and reject timestamps more than
**300 seconds** from their own clock.

**Convex → n8n** (outbound)

| Item            | Value                                                                 |
| --------------- | --------------------------------------------------------------------- |
| Signed string   | `<unix-seconds>.<idempotency-key>.<raw-json-body>`                    |
| Signature       | `sha256=hex(HMAC_SHA256(N8N_WEBHOOK_SECRET, signed string))`          |
| Headers         | `x-lendloop-event`, `x-lendloop-timestamp`, `x-lendloop-idempotency-key`, `x-lendloop-signature` |
| Body            | The exact `automationEvents.payload` JSON string stored by Convex     |
| Replay window   | 300 seconds                                                           |
| Idempotency key | `automationEvents.eventId` (`evt_<uuid>`)                             |

The n8n Webhook node uses **Raw Body**; the Code node hashes the raw bytes. The event id is
stored in n8n workflow static data after a successful notification, so retries are ignored.
Convex also refuses to re-deliver an event already marked `delivered`/`skipped`.

**n8n → Convex** (inbound)

| Item            | Value                                                                 |
| --------------- | --------------------------------------------------------------------- |
| Signed string   | `<unix-seconds>.<METHOD>.<pathname>.<sha256(raw-body)>`               |
| Signature       | `sha256=hex(HMAC_SHA256(N8N_SHARED_SECRET, signed string))`           |
| Headers         | `x-lendloop-timestamp`, `x-lendloop-signature`, optional `x-lendloop-idempotency-key` |
| Body            | Raw request body exactly as sent (`""` for GET)                       |
| Replay window   | 300 seconds                                                           |
| Authorization   | Verified in Convex `convex/http.ts`; roles/ownership are not involved |

The path is signed, so a signature for `/automation/overdue-loans` cannot be replayed against
`/automation/overdue-reminders`. Missing configuration returns **503** (fail closed); bad,
missing, or stale signatures return a generic **401**. The browser cannot call these internal
functions; there are no public Convex queries that expose automation records.

### Local n8n setup (npm — used in tested development)

This is the setup used for our tested development workflow.

#### 1. Install n8n locally

```bash
npm install -g n8n
```

#### 2. Configure automation environment

```bash
cp .env.example .env.n8n
```

Fill in the **n8n automation** section of `.env.n8n`:

```bash
N8N_ENCRYPTION_KEY=<long random string>
N8N_BASIC_AUTH_ACTIVE=true
N8N_BASIC_AUTH_USER=admin
N8N_BASIC_AUTH_PASSWORD=<strong password>
WEBHOOK_URL=http://localhost:5678
N8N_EDITOR_BASE_URL=http://localhost:5678
LENDLOOP_CONVEX_SITE_URL=https://your-deployment.convex.site
LENDLOOP_WEBHOOK_SECRET=<random secret A>
LENDLOOP_N8N_SHARED_SECRET=<random secret B>
```

Generate values with `openssl rand -hex 32` or
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
`.env.n8n` is git-ignored. Do not reuse the same secret for both directions.

#### 3. Start n8n

```bash
n8n start
```

Open <http://localhost:5678>. Create the n8n owner account when prompted (this is the primary
editor authentication). Data persists in the local `.n8n` directory.

#### 4. Import the workflows

In the n8n editor: **Workflows → ⋯ → Import from File**, then select:

- `n8n/workflows/borrow-request-notifications.json`
- `n8n/workflows/daily-overdue-reminders.json`

Open each workflow and **activate** it. Imported workflows start inactive. Workflow A's
production webhook is:

```
https://<public-base-url>/webhook/lendloop-borrow-events
```

`<public-base-url>` is `http://localhost:5678` locally, or the Quick Tunnel URL below.

#### 5. Cloudflare Quick Tunnel (development only)

Convex Cloud cannot reach `localhost`, so expose only the local n8n port through a temporary
HTTPS tunnel:

```bash
# Install once:
#   Windows: winget install --id Cloudflare.cloudflared
#   macOS:   brew install cloudflared
#   Linux:   https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
cloudflared tunnel --url http://localhost:5678
```

### Local n8n setup (Docker Compose — optional alternative)

If you prefer Docker over the npm installation above, Docker Compose is also available.

#### 1. Install Docker

- **Windows / macOS:** install [Docker Desktop](https://docs.docker.com/get-docker/) and start it.
- **Linux:** install [Docker Engine + Compose plugin](https://docs.docker.com/engine/install/).
- Verify: `docker --version` and `docker compose version`.

Docker is **not** installed automatically by this project.

#### 2. Configure automation environment

```bash
cp .env.example .env.n8n
```

Fill in the **n8n automation** section of `.env.n8n`:

```bash
N8N_ENCRYPTION_KEY=<long random string>
N8N_BASIC_AUTH_ACTIVE=true
N8N_BASIC_AUTH_USER=admin
N8N_BASIC_AUTH_PASSWORD=<strong password>
WEBHOOK_URL=http://localhost:5678
N8N_EDITOR_BASE_URL=http://localhost:5678
LENDLOOP_CONVEX_SITE_URL=https://your-deployment.convex.site
LENDLOOP_WEBHOOK_SECRET=<random secret A>
LENDLOOP_N8N_SHARED_SECRET=<random secret B>
```

Generate values with `openssl rand -hex 32` or
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
`.env.n8n` is git-ignored. Do not reuse the same secret for both directions.

#### 3. Start n8n

```bash
docker compose up -d
docker compose logs -f n8n      # watch startup; Ctrl+C stops following
```

Open <http://localhost:5678>. Create the n8n owner account when prompted (this is the primary
editor authentication). Data persists in the named volume `lendloop-n8n-data`; it survives
`docker compose down` and container recreation. `docker compose down -v` deletes it.

The Compose file also enables `NODE_FUNCTION_ALLOW_BUILTIN=crypto` (needed for HMAC in Code
nodes), `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` (needed for `$env`), and 7-day execution-data
pruning.

#### 4. Import the workflows

In the n8n editor: **Workflows → ⋯ → Import from File**, then select:

- `n8n/workflows/borrow-request-notifications.json`
- `n8n/workflows/daily-overdue-reminders.json`

Open each workflow and **activate** it. Imported workflows start inactive. Workflow A's
production webhook is:

```
https://<public-base-url>/webhook/lendloop-borrow-events
```

`<public-base-url>` is `http://localhost:5678` locally, or the Quick Tunnel URL below.

#### 5. Cloudflare Quick Tunnel (development only)

Convex Cloud cannot reach `localhost`, so expose only the local n8n port through a temporary
HTTPS tunnel:

```bash
# Install once:
#   Windows: winget install --id Cloudflare.cloudflared
#   macOS:   brew install cloudflared
#   Linux:   https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
cloudflared tunnel --url http://localhost:5678
```

Cloudflare prints a URL such as `https://random-words.trycloudflare.com`.

1. Put that URL in `.env.n8n` as both `WEBHOOK_URL` and `N8N_EDITOR_BASE_URL`.
2. Restart n8n so it rebuilds production webhook URLs:
   ```bash
   docker compose up -d --force-recreate n8n
   ```
3. Open the tunneled editor URL, sign in, and confirm Workflow A is active.
4. Configure Convex (from a trusted machine):
   ```bash
   npx convex env set N8N_BORROW_WEBHOOK_URL https://random-words.trycloudflare.com/webhook/lendloop-borrow-events
   npx convex env set N8N_WEBHOOK_SECRET <same as LENDLOOP_WEBHOOK_SECRET>
   npx convex env set N8N_SHARED_SECRET <same as LENDLOOP_N8N_SHARED_SECRET>
   ```

> **Quick Tunnel URLs change every time the tunnel restarts.** They are temporary development
> endpoints with no SLA, no stable hostname, and no Cloudflare Access policy. Never treat one
> as a production URL. For production, use a named Cloudflare Tunnel or another TLS reverse
> proxy with authentication, a stable hostname, and monitoring.

#### 6. Test both workflows

- **Workflow A:** create a borrow request in the app, then approve/decline/cancel it. Check
  **Executions** in n8n and `docker compose logs -f n8n`; each run logs
  `notification_sent`. Check `automationEvents` in the Convex dashboard: events move from
  `pending` to `delivered` (or `skipped` when unconfigured/failed after retries).
- **Workflow B:** create or approve a loan, then in the **Convex dashboard → Data → loans** set
  its `dueDate` to a past date (development data only). In n8n, open the workflow and click
  **Execute Workflow**. Confirm `reminderLogs` gained one row and that a second execution
  reports `duplicates` instead of writing again.
- **Endpoint smoke test:** after setting `.env.n8n`, run
  `node --env-file=.env.n8n scripts/automation-smoke.mjs overdue-loans` to sign a GET request
  without exposing the secret. It prints the Convex response.

The automated test suite does **not** require Docker or n8n; it verifies the Convex side with
`convex-test` (see [Testing](#testing)).

#### 7. Stop, restart, and reset

```bash
docker compose stop          # stop, keep data
docker compose start         # start again
docker compose restart n8n   # after changing .env.n8n
docker compose down          # remove container, keep the named volume
docker compose down -v       # remove container AND all n8n data (destructive)
```

### Troubleshooting

| Symptom | Likely cause / fix |
| ------- | ------------------ |
| n8n webhook returns 404 | Workflow A is inactive, wrong path, or n8n was restarted before activation. Activate it and use `/webhook/lendloop-borrow-events`. |
| Convex action sees `HTTP 401` | `N8N_WEBHOOK_SECRET` ≠ `LENDLOOP_WEBHOOK_SECRET`, clock skew > 5 minutes, or a proxy rewrote the body. |
| Convex HTTP route returns 503 | `N8N_SHARED_SECRET` is not set on the Convex deployment. |
| HTTP route returns 401 | Secret mismatch, stale timestamp, wrong method/path signed, or body changed after signing. |
| `$env` values are empty in n8n | `.env.n8n` not loaded, `N8N_BLOCK_ENV_ACCESS_IN_NODE` not `false`, or container not recreated after editing the file. |
| `Cannot find module 'crypto'` | `NODE_FUNCTION_ALLOW_BUILTIN=crypto` missing; recreate the container. |
| Quick Tunnel URL stopped working | Quick Tunnels get a new hostname on restart. Update `.env.n8n`, recreate n8n, and update `N8N_BORROW_WEBHOOK_URL` on Convex. |
| `automationEvents` stay `skipped` | Convex `N8N_BORROW_WEBHOOK_URL`/`N8N_WEBHOOK_SECRET` were unset when the event was created. New events work after configuration; old events are not retried. |
| Overdue workflow returns nothing | No active loans with `dueDate < today`, or all were already reminded today. Check `reminderLogs`. |
| Editor login loops | Use the tunneled HTTPS URL, or set `N8N_SECURE_COOKIE=false` for local HTTP (already in Compose). |

### Production considerations

- Replace the Quick Tunnel with a **named Cloudflare Tunnel** or authenticated reverse proxy,
  a stable hostname, TLS, and monitoring. Do not expose n8n's editor directly to the internet.
- Pin the n8n image tag (Compose uses `latest` for local development) and upgrade deliberately.
- Use n8n's Postgres backend and backups instead of the single SQLite volume for anything
  beyond a single developer instance.
- Store secrets in your platform's secret manager, rotate them periodically, and keep the two
  HMAC secrets distinct. Rotate both sides together to avoid a delivery gap.
- Replace the mock notification nodes with a real provider; keep the HMAC boundary and the
  Convex endpoints unchanged.
- Monitor `automationEvents` for `failed` rows and n8n execution failures. Convex retries only
  3 times; n8n HTTP nodes retry 3 times as well.
- n8n static-data idempotency is best-effort. The authoritative duplicate guard for reminders
  is Convex's per-loan/per-day `reminderLogs` row. For strict exactly-once outbound delivery
  with multiple n8n replicas, add a shared dedupe store.

### Data minimisation and privacy

- Outbound payloads contain display names, tool name, request/loan ids, and dates. They never
  contain email addresses, Clerk subjects, roles, free-text messages, or precise addresses.
- The overdue endpoint returns only `loanId`, `toolName`, `borrowerName`, `dueDate`, and
  `daysOverdue`. No contact details or unrelated records.
- Logs intentionally omit secrets and email addresses. n8n execution data is pruned after 7
  days by default in Docker Compose (adjust `EXECUTIONS_DATA_MAX_AGE` to your policy); when
  running n8n via npm, data persists in the local `.n8n` directory.
- Convex automation tables and functions are internal-only; the HTTP routes are HMAC-gated and
  fail closed when unconfigured.

## Admin

The first admin is bootstrapped with an internal mutation (not callable from the browser):

```bash
npx convex run users:bootstrapAdmin \
  --identity '{"subject":"user_…","email":"you@example.com"}'
```

After that, admins can promote users, mark trusted lenders, browse all listings/loans, and
remove listings from the in-app admin panel. Listings with loan history cannot be hard-deleted
(mark them unavailable instead) so historical loans keep a valid reference.

## Testing

Backend functions are tested in-memory with [`convex-test`](https://docs.convex.dev/testing/convex-test)
and Vitest (`environment: "edge-runtime"`). Tests live next to the functions they cover:

```bash
npm test
```

Coverage includes authentication requirements, ownership/admin authorization, input and date
validation, duplicate/overlap handling, the request → loan → return lifecycle, photo
ownership, HMAC signing/verification, replay rejection, duplicate events, overdue filtering,
reminder idempotency, per-loan failures, and unauthorized automation endpoint access.

Milestone 3 adds `convex/automation.test.ts` (17 tests) alongside the existing three suites.
Docker/n8n themselves are not part of `npm test`; the exported workflow JSON is validated
structurally (JSON parse, node types, connections) and must be exercised manually as described
above.

## Environment variables

See `.env.example`. Nothing here is a real secret; supply your own values in `.env.local`
(app) and on the Convex deployment (`npx convex env set …`). Never commit real values.

### App (`.env.local`)

| Variable                                          | Required | Notes                                   |
| ------------------------------------------------- | -------- | --------------------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`               | Yes      | `pk_test_…` / `pk_live_…`. Browser-safe.|
| `CLERK_SECRET_KEY`                                | Yes      | `sk_test_…` / `sk_live_…`. Server-only. |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`                   | No       | Default `/sign-in`.                     |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL`                   | No       | Default `/sign-up`.                     |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | No       | Default `/dashboard`.                   |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | No       | Default `/dashboard`.                   |
| `NEXT_PUBLIC_CONVEX_URL`                          | Yes      | Convex deployment URL.                  |
| `CONVEX_DEPLOYMENT`                               | CLI only | Written by `npx convex dev`.            |

### Convex deployment (`npx convex env set …`)

| Variable                  | Required | Notes                                                          |
| ------------------------- | -------- | -------------------------------------------------------------- |
| `CLERK_JWT_ISSUER_DOMAIN` | Yes      | Clerk Frontend API URL; `applicationID: "convex"`.             |

## Project structure

```
app/                     Next.js App Router
  layout.tsx             Root layout: ClerkProvider + Convex + header/footer
  page.tsx               Public landing page
  sign-in/[[...sign-in]] Clerk SignIn
  sign-up/[[...sign-up]] Clerk SignUp
  dashboard/             Protected dashboard: tools, listings, requests, loans, admin
proxy.ts                 Clerk proxy (Next.js 16 `proxy`, ex-`middleware`)
components/              Reusable UI, dashboard sections, admin views
  ui/                    shadcn/ui primitives
lib/                     env checks, tool types, Convex file URLs, utils
convex/                  Convex backend
  schema.ts              users, tools, borrowRequests, loans (+ indexes)
  users.ts               user sync, profile, admin role / trusted-lender mutations
  tools.ts               listing CRUD, public listing, photos, admin moderation
  requests.ts            borrow requests, approvals, loans, returns
  lib/access.ts          shared auth, validation, and error helpers
  *.test.ts              Vitest + convex-test suites
  auth.config.ts         Clerk JWT provider
  convex.config.ts       Convex app config + typed env
  _generated/            generated bindings (committed)
```

### Backend function separation

- **Queries** — read-only, transactional (`tools.listPublic`, `requests.listMine`, …).
- **Mutations** — read+write, transactional (`tools.create`, `requests.approveRequest`, …);
  every handler re-checks `ctx.auth.getUserIdentity()`.
- **Actions** (`convex/actions.ts`) — non-transactional side effects.

### Real data

The dashboard renders live Convex data: public listings, the signed-in user's listings,
outgoing and incoming requests, loans, and admin moderation views. The landing-page cards use
`lib/sample-tools.ts` and are clearly labeled **Sample**.

## Security

- No real credentials in source. `.env*` are git-ignored except `.env.example`.
- `CLERK_SECRET_KEY` is server-only; Convex backend env is set on the deployment.
- `/dashboard` is protected at proxy **and** server layers; missing Clerk config renders
  setup instructions, never protected content.
- Every Convex function derives the caller from `ctx.auth.getUserIdentity()`; client-supplied
  user ids are never trusted.
- Roles and trusted-lender status can only be changed by an admin mutation. The first admin is
  created by an internal mutation (CLI only), not from the browser.
- Ownership is enforced on listing edits/deletes, request decisions, and loan actions. Returns
  and loan cancellation are lender-only; request cancellation is borrower-only.
- Inputs are trimmed and length-limited; dates must be real calendar days and ranges are capped
  at 30 days; money must be a non-negative integer number of cents.
- Photo deletion requires listing ownership and that the storage id belongs to that listing.
- Listings with loan history cannot be hard-deleted, preserving the audit trail.

## Milestone scope

Milestone 2: complete core application (data model, accounts, listings, borrowing lifecycle,
admin moderation, security hardening, and backend tests). Later milestones add notifications,
messaging, reviews, and scheduling polish.
