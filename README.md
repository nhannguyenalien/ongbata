# Gia Phả — family-tree-next

Phase 1 rewrite of the gia phả (family tree) SaaS: static frontend on Cloudflare Pages, API on Cloudflare Pages Functions, data in Neon Postgres, tree UI via [family-chart](https://github.com/donatso/family-chart), chrome/forms via [Tabler](https://tabler.io).

This is a **new, separate project** — it does not touch or depend on the existing PHP/MySQL site at `htdocs/giapha.ongbata.vn`.

## Stack

- **Frontend**: Vite, multi-page vanilla JS (`index.html`, `register.html`, `trees.html`, `tree.html`, `account.html`, `tomb-map.html`, `claim.html`, `plans.html`, `admin.html`)
- **API**: Cloudflare Pages Functions (`functions/api/**`)
- **DB**: Neon Postgres via `@neondatabase/serverless` (HTTP driver)
- **Photo storage**: Cloudflare R2 (`PHOTOS` binding) — one avatar per person, served back through an access-controlled API route
- **Email**: [Resend](https://resend.com) HTTP API for invite emails (`lib/email.js`) — no-ops (logs only) if `RESEND_API_KEY` isn't set, so it never blocks local dev
- **Billing**: Stripe Checkout (subscriptions) + Billing Portal, called via raw `fetch` against Stripe's REST API (`lib/stripe.js`, no `stripe` npm package) — chosen over PayPal (what the old PHP app used) for native Workers/fetch compatibility and real subscription lifecycle support
- **Validation**: Zod, on every API request body
- **Auth**: bcrypt password hashing + signed HMAC session cookie, plus optional "Sign in with Google" (`lib/google-auth.js` verifies Google's ID token JWT via Web Crypto — no `google-auth-library`; unlike the old PHP app, which trusted whatever profile data the client-side Google JS SDK posted without re-verifying it server-side)

## One-time setup (account-level — do this yourself)

These steps need a Cloudflare/Neon account and can't be done from here:

1. **Neon**: create a project at [neon.tech](https://neon.tech), copy its connection string.
2. Run the migrations against it (put `DATABASE_URL` in `.dev.vars` first, see below):
   ```
   npm run db:migrate
   ```
   This applies every file in `db/migrations/` in order, tracked in a `schema_migrations` table — safe to re-run, only pending files get applied. Add new `NNNN_description.sql` files there for future schema changes instead of editing old ones.
3. **Cloudflare**: `npx wrangler login` (needs Node ≥22 — see below), then create a Pages project, e.g. `wrangler pages project create family-tree-next`.
4. Create the R2 bucket used for person photos: `wrangler r2 bucket create family-tree-next-photos` (name must match `wrangler.toml`'s `[[r2_buckets]]` entry). No secret needed — Pages binds it automatically from `wrangler.toml` once the bucket exists.
5. Generate a session secret: `openssl rand -base64 32`.
6. **Optional** — [Resend](https://resend.com) account + API key, for invite emails to actually send (otherwise they just log to console, harmless in dev).
7. **Optional, for billing** — [Stripe](https://stripe.com) account: create a recurring Price for the "premium" plan, note its `price_...` id; get the secret key (test mode is fine to start) and a webhook signing secret (`stripe listen` locally, or a webhook endpoint pointed at `/api/billing/webhook` in the dashboard for production).
8. **Optional, for "Sign in with Google"** — [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → create an OAuth 2.0 Client ID (type "Web application"), add your site's origin(s) (e.g. `https://family-tree-next.pages.dev`, `http://localhost:8788` for local dev) under "Authorized JavaScript origins" — no redirect URI needed, Google Identity Services uses a JS callback, not a redirect. Copy the client ID:
   - Backend: put it in `.dev.vars` as `GOOGLE_CLIENT_ID` for local dev, `npm run pages:secret -- GOOGLE_CLIENT_ID` for production.
   - Frontend: it's **not secret** (OAuth client IDs are meant to be public) — copy `.env.example` to `.env` and set `VITE_GOOGLE_CLIENT_ID` to the same value, then rebuild. The login/register pages simply don't render the Google button if this is unset.
9. Set secrets for production:
   ```
   npm run pages:secret -- DATABASE_URL
   npm run pages:secret -- SESSION_SECRET
   npm run pages:secret -- RESEND_API_KEY          # optional
   npm run pages:secret -- STRIPE_SECRET_KEY       # optional, needed for billing
   npm run pages:secret -- STRIPE_WEBHOOK_SECRET   # optional, needed for billing
   npm run pages:secret -- STRIPE_PRICE_ID_PREMIUM # optional, needed for billing
   npm run pages:secret -- GOOGLE_CLIENT_ID        # optional, needed for Google sign-in
   ```
   Without these, everything else works normally — the relevant endpoints just return a clear "not configured" error instead of crashing.
10. **Bootstrap your first admin** — there's no self-service way to become an admin (that would be a security hole). After registering your own account, run:
   ```
   node --env-file=.dev.vars -e "
   import('pg').then(async ({ Client }) => {
     const client = new Client({ connectionString: process.env.DATABASE_URL });
     await client.connect();
     await client.query(\"update users set is_admin = true where email = 'you@example.com'\");
     await client.end();
   });"
   ```
   Once you're an admin, `/admin.html` lets you promote/demote other admins and comp plans without touching the DB directly.

## Local development

Copy `.dev.vars.example` to `.dev.vars` and fill in `DATABASE_URL` (point it at a Neon **dev branch**, not production) and `SESSION_SECRET`.

```
npm install
npm run pages:dev
```

This runs `vite dev` for the frontend and `wrangler pages dev` for the Functions API together, proxied on one port (wrangler prints the URL). R2 (photo storage) is simulated locally by Miniflare automatically — no Cloudflare account needed for that part in dev, only Neon (`DATABASE_URL`) needs real credentials.

### Node version note

`wrangler` requires Node ≥22; this machine's default `node` is v20. A local Node 22 binary was downloaded to `~/.local/node22` (not installed system-wide, doesn't affect anything else on this account). The `pages:dev` / `pages:deploy` / `pages:secret` npm scripts already prepend it to `PATH`. Plain `npm run dev` / `npm run build` (frontend only, no Functions) work fine under the system Node 20.

## Deploy

```
npm run pages:deploy
```

Or connect the Cloudflare Pages project to a git remote for automatic deploys on push.

### Current live deployment

Deployed to **https://family-tree-next.pages.dev** (project + `DATABASE_URL` + `SESSION_SECRET` set, verified live: register/login/create-family all working against the real Neon DB). Two things still pending, both need the Cloudflare API token used for deploy to get the `Workers R2 Storage: Edit` permission (it currently only has Pages access):

1. **R2 bucket not created yet** — `[[r2_buckets]]` is commented out in `wrangler.toml` so the site could deploy without it; person photo upload will error until the bucket exists and that block is uncommented + redeployed. See setup step 4.
2. **Stripe/Resend secrets not set** — billing and invite emails are in their "not configured" fallback state on production (everything else works; see the billing/email sections above).

A custom domain hasn't been attached either — still on the `.pages.dev` subdomain.

## Known operational caveat: bcrypt CPU time

Password hashing uses `bcryptjs` (pure JS, cost factor 10) so it runs in the Workers runtime without native bindings. On Cloudflare's **free** plan, Workers/Pages Functions are capped at 10ms CPU time per request, which pure-JS bcrypt at cost 10 can approach or exceed under cold-start conditions. If register/login start erroring out in production, either upgrade to Workers Paid (higher CPU limit) or lower the bcrypt cost factor in `lib/auth.js`.

## Project layout

```
index.html, register.html, trees.html, tree.html, account.html,
tomb-map.html, claim.html, plans.html, admin.html                 — pages
src/                — frontend JS (per-page entry, src/lib for shared client code)
functions/api/**    — Pages Functions (the API), functions/api/_middleware.js does auth
lib/                — shared server-side code (db, auth, validation, http, tree assembly, stripe, quota)
db/migrations/      — Neon schema, applied in order by `npm run db:migrate`
```

## Roadmap

- **Phase 2** (in progress):
  - ✅ Person avatar upload/view/delete via R2 (`functions/api/persons/[id]/photo.js`, "Đổi ảnh đại diện" on the tree page)
  - ✅ Tomb map — pins for deceased persons with `longitude`/`latitude` set, via Leaflet + OpenStreetMap tiles (`tomb-map.html`, linked from the tree page)
  - ✅ Invite-member flow — owner/moderator invites an email to link to a person node, optionally granting moderator rights; invitee claims via `claim.html` (`functions/api/families/[id]/persons/[personId]/invite.js`, `functions/api/invites/[token]/**`)
  - ✅ Notifications — bell dropdown in the app shell, unread badge, mark-read/mark-all-read (`functions/api/notifications/**`); currently only fires on invite-accept, more triggers can be added the same way
  - ⬜ Cross-tree "heritage" linking, blood map — deliberately deferred. Heritage-linking needs a proper cross-tenant authorization design first (grafting one family's tree onto another's must not leak the source family's private data to the target family's viewers) — not something to rush.
- **Phase 3** — billing: ✅ done. Stripe Checkout (`plans.html` → `POST /api/billing/checkout`) + Billing Portal (`account.html` → `POST /api/billing/portal`) + webhook (`functions/api/billing/webhook.js`) syncing `users.plan_id`/`subscription_status`. Two seeded plans (`free`: 1 family / 50 people, `premium`: 10 families / 1000 people, `db/migrations/0003_billing.sql`) enforced in `lib/quota.js` at every person/family creation path (single-create and the bulk tree-edit batch, net of same-batch deletes). Live-tested end to end against the real DB including a hand-signed webhook payload (no real Stripe account available in this environment — verified signature verification, event handling, and the "not configured" fallbacks instead).
- **Phase 4**:
  - ✅ Admin panel (`admin.html`, `functions/api/admin/**`) — stats dashboard, user list (change plan, grant/revoke admin), family list. Gated by a `users.is_admin` flag (`db/migrations/0004_admin.sql`) with no self-service path to become admin — first admin is bootstrapped via a documented manual DB write (see setup steps above), and `isAdmin` is looked up fresh on every request rather than baked into the session cookie, so a promotion/demotion takes effect immediately without re-login. Live-tested against the real DB: 403 for non-admins, plan override changes quota immediately, admin-promotion takes effect on an already-logged-in session, invalid plan id rejected, families list correct.
  - ⬜ i18n — deliberately deferred. The product targets Vietnamese genealogy users specifically and the whole UI is already Vietnamese; retrofitting a translation layer across every page is a large mechanical effort for a currently-unclear payoff. Revisit if there's an actual English-speaking user segment.
  - ⬜ Photo colorizer — deliberately deferred. Needs a third-party AI image API (the old app used DeepAI) that requires its own account/key, and is a cosmetic nice-to-have rather than core genealogy functionality. Same "build it when there's a real key to test against" treatment as email/Stripe would apply here.
- **Phase 5** — real-data migration (see `migration/README.md` for the full writeup, including two column-encoding assumptions that turned out backwards and a Windows-1252 mojibake bug affecting ~70% of names — all found and fixed by checking against the real database and the old app's own PHP source, not guessed). The dry-run ETL (`migration/transform.js` + `migration/normalize.js`) has now been **run read-only against the entire real dataset**: 964 families, 19,966 people — 83% high confidence, 7% medium, 10% low, 253 flagged issues, all captured in a gitignored report for human review. Nothing has been written to Neon or the old database. **Still not done**: writing reviewed results into Neon (separate script, not built — its shape depends on the review), mapping `families`/`users`/`heritage` (this dry run only covered `members`), and the actual domain cutover, which is an explicit decision made with you directly, separate from everything else here.
