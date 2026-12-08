# Chatbot Sales Engine

A Next.js App Router, TypeScript, Tailwind and Supabase workspace for selling custom website chatbots for **exactly $200 USD, once**. Live mode is the default. Apply all migrations in numerical order, set the variables in .env.example, connect Gmail in Settings, and enable live operations. Approved campaigns use the dispatch worker in vercel.json.

## Run the local demo

Use Node.js 22.13+ and npm. From this directory:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. The development server binds only to loopback. Sign in using the prefilled demo credentials. Mock mode is automatic in development unless `MOCK_MODE=false`; it is always disabled for production builds. Demo data lives in one process's memory and resets on restart or module reload. Do not use mock mode as persistent storage or expose it publicly.

The development scripts use webpack for compatibility with restricted Windows worker networking. Tailwind is built locally; no external font or asset service is required.

## Try the complete flow

1. Open Campaigns. The fictional Neighborhood launch campaign contains three example.com contacts.
2. Optionally create a campaign and import `samples/prospects.csv`. CSV headers are `name,email,website,contact_source`. Attest that the contacts were user-provided, not purchased or harvested. Maximum 50 prospects; duplicate addresses are rejected.
3. Research a prospect. Mock mode produces a labeled fictional result; connected mode reads only the supplied public HTTPS page, honoring robots.txt.
4. Generate drafts, preview/edit each draft, and individually approve each one. Generation and imports never send.
5. Approve the campaign; type `CONFIRM CAMPAIGN` in Final confirmation. This locks its prospects and content. To send, separately type `SEND APPROVED EMAILS`. In mock mode this records simulated message IDs only.
6. From Prospects, create a $200 Checkout order. In Payments, click **Simulate verified payment**. One customer, chatbot and delivery are provisioned. Repeating fulfillment does not create another product for that order.
7. In Chatbot configuration, add verified knowledge, approve it, set the exact allowed website origin and activate. For the local hosted page use `http://localhost:3000`.
8. Open the hosted assistant and ask a question. Download the ZIP from Deliveries. It contains widget JS/CSS, public configuration, README and installation guide. No provider keys are included.

## Connected development setup

Copy `.env.example` to `.env.local`, set `MOCK_MODE=false`, and supply credentials for an isolated **test** environment. Keep `LIVE_OPERATIONS_ENABLED=false` until explicitly authorized to perform external operations. This switch blocks Gmail sending and creation of real Stripe Checkout Sessions; mock simulations remain available when mock mode is enabled. The name includes test-provider operations: turning it on is required even for Stripe test Checkout and Gmail test-recipient sending.

Create a Supabase project or use the Supabase CLI with Docker:

```sh
supabase start
supabase db reset
```

For a hosted test project, link it and run `supabase db push`, or apply `supabase/migrations/001_engine.sql` using Supabase's SQL editor. These commands modify the selected database: verify it is your intended test project. No migration has been applied to an external account as part of this implementation.

Set the Supabase URL, anon key and service-role key. Create a verified test user from the Supabase Auth dashboard, then sign in with email/password. Account creation is administrator-managed; public registration is deliberately absent. Add sender identity and a valid physical mailing address in Settings. The Gmail sender must match the connected, verified Google email.

Generate **different** secrets for `TOKEN_ENCRYPTION_KEY` (32 random bytes, base64) and `UNSUBSCRIBE_SECRET` (at least 32 random bytes). Store them only in server environment settings. Keep the unsubscribe signing secret stable: opt-out URLs have no expiration. Preserve the suppression table across campaign cleanup and restores. Rotate encryption keys through a controlled decrypt/re-encrypt migration; replacing the key alone makes existing OAuth tokens unreadable.

Optional fictional database seed (requires an existing test Auth user and loaded environment variables):

```sh
SEED_FICTIONAL_DATA=yes SEED_OWNER_ID=<test-user-uuid> node --env-file=.env.local scripts/seed.mjs
```

PowerShell: set `$env:SEED_FICTIONAL_DATA='yes'` and `$env:SEED_OWNER_ID='<test-user-uuid>'` before the same Node command. The seed is explicit, adds example.com contacts only, and sends nothing.

## Architecture and invariants

- Protected pages call Supabase `getUser`; the Next.js proxy refreshes secure, HTTP-only session cookies. Every dashboard mutation independently authenticates the user, validates same-origin requests and validates payloads with Zod. Row ownership comes from the session, never the browser payload.
- Authenticated Supabase Data API clients have tenant-scoped **read** policies. All business writes run through server code with the service role, after authorization. OAuth tokens have no authenticated read policy. Composite foreign keys prevent cross-tenant relationships. Private Storage has no public/client read policy; the server issues one-hour signed links after checking ownership.
- PostgreSQL locks the campaign row while accepting prospects, serializing the maximum of 50. SQL triggers invalidate approval after content changes and lock confirmed campaigns. Atomic send claims check approval, confirmation, tenant and current suppression. A draft can be claimed once. Gmail sends are never automatically retried.
- Groq requests use the official SDK, a selected model validated through `models.list`, JSON Schema output plus Zod validation, a 20-second timeout, bounded output and two SDK transient retries with backoff. Model availability does not guarantee support for structured output; select a compatible model as described in the Groq guide.
- Website research accepts only public HTTPS, checks all DNS answers, pins the selected address for the actual HTTPS connection, rejects private/reserved addresses, rejects redirects, honors robots.txt, limits response bytes and time, and strips scripts/forms/navigation. It does not crawl links, access logins, solve access controls, or collect email addresses. Supply the final canonical URL when a redirect is rejected.
- Stripe verifies the raw request body with the Stripe SDK and its timestamp tolerance. Only matching paid Checkout Sessions for 20000 cents USD can fulfill. Browser redirects have no fulfillment action. A transaction persists the event ID and provisions a customer, contact chatbot and delivery exactly once per order. Async success, async failure and expiry events are handled; paid orders cannot be downgraded by delayed failure events.
- ZIP object paths are deterministic and private. Webhook retries safely resume a pending package. A compare-and-set claim prevents concurrent delivery-email sends. Public chatbot calls return only approved knowledge for the matching tenant and chatbot, enforce configured origins and durable per-bot limits, and keep Groq credentials server-side. CORS/origin checks are a browser boundary, not an identity mechanism; the bot is intentionally public. Lead capture requires consent.
- Audit logs record actions and entity IDs, not secrets, message bodies or tokens. Logs exposed to the UI contain no OAuth token data. Production rate limits are atomic PostgreSQL counters; local demo limits are in memory.

## Recovery and practical limits

The system favors avoiding duplicate emails over automatic resend. Gmail does not offer an application idempotency key. A crash/timeout after Gmail accepts a request can leave a draft or delivery in `sending`/`uncertain`. **Do not reset and retry blindly.** Check Gmail Sent against the recipient, subject and attempt time; reconcile the message ID/status using a reviewed administrative database update. If acceptance cannot be established, choose explicitly whether to resend. Uncertain sends have no dashboard resend button. If package creation failed before email claim, use Prepare delivery or replay the Stripe event. Signed links can be regenerated from the authenticated dashboard without resending email.

Draft generation is resumable: rerun it after a provider timeout to generate only missing drafts. Campaign send requests process the remaining approved drafts; already claimed/sent rows cannot be sent twice. Long campaigns may need more than one request if a hosting timeout interrupts processing. There is no background worker that silently sends. Per-campaign dispatch is bounded to 50 contacts. Add a durable queue and operator reconciliation before scaling beyond this operating model.

One business can purchase multiple orders; each paid order has its own chatbot and delivery, while the customer row is reused. Refund/dispute automation, customer self-service login, billing tax calculation and inbound email reply tracking are outside this implementation. Revenue shows gross verified paid purchases, not net accounting revenue. A customer chatbot starts inactive to avoid publishing unapproved source content; customer delivery explains this review step.

Keep your outreach lawful and permission-based. Provide truthful identity, a real physical mailing address, commercial disclosure and a functional opt-out; honor applicable consent requirements beyond CAN-SPAM when relevant. The app implements the human-review and suppression controls but does not determine whether a particular contact list is legally eligible.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

With the mock development server running, `npm run test:smoke` runs a loopback HTTP integration story covering login, access denial, CSRF, CSV import, all approval gates, duplicate send prevention, simulated payment idempotency, chatbot answers and authenticated ZIP download. It refuses connected mode and uses fictional contacts only.

Tests exercise real PostgreSQL migration behavior using PGlite with minimal Supabase auth/storage fixtures, plus application services in mock mode. They cover campaign limits, suppression, authorization/RLS, raw-body Stripe signature verification, payment validation, idempotency, tenant knowledge isolation, encryption, SSRF address guards, CSRF and ZIP content. PGlite is not a hosted Supabase integration test: Google OAuth consent, actual Gmail sends, real Groq responses, Supabase Storage signed URLs and Stripe test-account network delivery require your configured test accounts and explicit authorization. No real emails, card charges, public deployment or business contact occurred during development.

## Guides

- [Gmail OAuth](docs/GMAIL.md)
- [Stripe webhook and fulfillment](docs/STRIPE.md)
- [Groq model setup](docs/GROQ.md)
- [Vercel deployment](docs/VERCEL.md)
- [Security and operations](docs/SECURITY.md)

