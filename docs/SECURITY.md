# Security and operational notes

## Trust boundaries

The browser never receives service-role, Groq, Stripe, Google client-secret or refresh-token credentials. All dashboard writes derive the owner from a verified Supabase session. Browser-provided owner IDs are ignored. RLS isolates authenticated reads and denies direct writes. Service-only RPCs have execute privileges revoked from public, anon and authenticated roles. Foreign keys include ownership. The Storage bucket is private and only the server creates short-lived links after authorization.

Protect the service-role credential: it intentionally bypasses RLS. Application authorization and input validation remain necessary on every service-role call. Do not add an unrestricted table proxy or accept arbitrary table/column names. Dashboard data loading uses an explicit table allowlist and never serializes encrypted OAuth tokens.

The local demo is an intentionally single-user, loopback-only simulator with in-memory state. It is unavailable under `NODE_ENV=production`. It is not an authentication substitute for deployed environments.

## Emails and uncertain outcomes

There is no automatic send on import, research, generation, approval or final confirmation. Sending is a separate typed confirmation and requires every state gate. Draft edits reset approval; confirmed content is immutable. Suppression is permanent and checked inside the atomic send claim. Neither imports nor the model infer email addresses. Header inputs reject CR/LF and messages are MIME-encoded. Never use purchased or harvested contacts.

The PostgreSQL send claim prevents two requests from dispatching the same draft, but Gmail cannot atomically commit with your database. A process crash after Gmail acceptance may leave the row `sending`; a caught ambiguous error is `uncertain`. These are operator-review states, not an automatic retry queue. Reconcile Sent mail and database records before resetting status. The same rule applies to customer delivery email claims. The database event/message ID records support this review.

## Public endpoints

Dashboard mutations validate Origin against APP_URL. OAuth validates a one-time, short-lived state cookie and requires the signed-in user at callback. Auth cookies are HTTP-only, SameSite=Lax and Secure in production. Stripe verifies its raw-body signature. Unsubscribe tokens have an HMAC and never expire; only a confirmation POST changes suppression. Public chatbot endpoints validate UUIDs, question length, explicit lead consent, configured website origin, per-request rate limits and per-bot rate limits. An origin header can be forged outside browsers; public bots should only receive approved public knowledge.

Website fetches reject private/reserved DNS addresses, pin the selected address, forbid redirects, use HTTPS certificate validation, cap response size and honor robots.txt. Research does not execute website JavaScript or submit forms. Knowledge is inactive until an operator approves it. Treat all retrieved text as untrusted; prompt instructions reduce injection risk but do not prove model correctness. Test answers and maintain conservative escalation language.

Security headers include CSP, no framing, MIME sniff protection, referrer policy and disabled device permissions. Development alone permits eval for webpack's refresh runtime; production does not. Production CSP currently permits inline Next.js hydration scripts/styles. A nonce-based strict CSP can be added as a separate hardening step with corresponding Next.js rendering tests.

## Deployment verification still required

PGlite validates SQL/RLS locally; it does not emulate every Supabase platform behavior. Verify migrations, private Storage access, real Supabase sessions and expiry, provider OAuth token revocation, webhook retry, model JSON behavior and test-recipient sending in your isolated test accounts. Audit the resulting configuration before authorizing public/live operation. Enable database backups and provider alerts, retain suppressions, and establish a data retention policy for consented leads. No real provider credentials were available during implementation.
