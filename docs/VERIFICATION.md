# Verification results

Completed locally on December 7, 2026 (America/Chicago).

| Check | Result |
| --- | --- |
| `npm run lint` | Passed, no warnings |
| `npm run typecheck` | Passed |
| `npm test` | 23 tests passed across application services and PostgreSQL migration integration |
| `npm run build` | Passed, Next.js 16.5.1 production build using webpack |
| `npm run test:smoke` | Passed against loopback mock server |
| Browser workspace workflow | Passed: sign-in, draft generation, editing, individual approval, campaign approval, typed final confirmation and simulated sends |
| Browser product workflow | Passed: simulated $199 payment, one provisioned chatbot, approved knowledge configuration, hosted answers and prepared private ZIP |
| Browser embeddable widget | Passed: actual widget.js/widget.css loaded, answered from approved knowledge, displayed consent and recorded a fictional follow-up request |

HTTP integration also checked anonymous access denial, CSRF rejection, CSV import, generation without sending, approval gates, repeated-send rejection, repeat fulfillment idempotency, disallowed chatbot origin, authenticated ZIP content, every dashboard route, and forged Stripe signature rejection.

PostgreSQL tests use the actual migration under PGlite, with test fixtures for Supabase Auth/Storage schemas and roles. They verify the 50-prospect constraint, ownership generation, token-table read denial, RLS, service-RPC denial for authenticated clients, cross-tenant foreign keys, suppression inside send claims, duplicate claims, approval invalidation after prospect edits and duplicate/asynchronous-success fulfillment.

The initial browser test found a development CSP/webpack refresh incompatibility; development now permits the required eval runtime while production does not. Client forms use POST as a safe fallback if JavaScript has not hydrated. Final lint and build completed after these fixes. The widget was tested with open Shadow DOM for accessibility and inspection.

No real credentials were supplied. Google OAuth consent/revocation, Gmail delivery, Groq model generation, hosted Supabase Storage signed URLs and Stripe network/webhook behavior still require the isolated test-account verification described in the setup guides. No external migration, public deployment, actual email, card charge or business contact occurred. The local demo uses fictional example.com contacts and simulated provider IDs.
