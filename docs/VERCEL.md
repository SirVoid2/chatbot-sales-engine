# Vercel deployment guide

No deployment was performed. When you authorize deployment:

1. Commit this application as its own repository root, or select `outputs/chatbot-sales-engine` as the root if importing the parent workspace. Import it as a Next.js project. Use Node.js 22, install with `npm ci`, and build with `npm run build`. `vercel.json` sets bounded request durations; verify your plan supports them.
2. Configure isolated Preview and Production Supabase projects and provider credentials. Apply the migration to the intended database before first use. Keep server keys out of variables prefixed `NEXT_PUBLIC_`. Only the Supabase URL and anon key may be public.
3. Set `MOCK_MODE=false`. Production always rejects mock mode even if the variable is accidentally true. Set `APP_URL` to the exact HTTPS origin so same-origin protections and generated URLs match. Set the Google callback URI and OAuth client's authorized redirect to the same host.
4. Set `LIVE_OPERATIONS_ENABLED=false` while reviewing. Add the Stripe test secret, webhook secret, Groq key/model, Google client credentials, stable encryption/signing secrets and sender identity. Keep Preview on test providers. Environment changes require a new deployment.
5. Protect the dashboard through Supabase sign-in. Keep the Stripe webhook and public widget/chat paths reachable as needed; Vercel Deployment Protection that blocks those paths prevents Stripe or customer websites from reaching them. Do not expose a preview just to bypass protection without considering the test data it serves.
6. Once authorized, run the full test story with controlled recipients and Stripe test payments: import → draft → edit → approve → campaign confirmation → explicit send, and test Checkout → signed webhook → one delivery → signed download → approved chatbot knowledge → widget response. Check application logs and provider dashboards. Never treat a success redirect as evidence of payment.
7. Only after separate live-operation authorization, switch the intended environment to live Stripe credentials/webhook, verify Google production consent requirements, confirm sender identity and mailing address, and enable external operations. This application does not perform that switch for you.

Assets in `public/widget.js` and `public/widget.css` are explicitly included in server file tracing for ZIP generation. All persistent state belongs in Supabase PostgreSQL/private Storage; production does not write to the local filesystem. Public endpoint rate limits use PostgreSQL counters, so they work across instances. Configure platform request limits and monitoring for additional abuse protection. The database rate-limit table can be pruned periodically for expired keys by an authorized administrator.

CI runs lint, typecheck, tests and production build; it does not deploy. A provider's maximum function duration can interrupt a large draft generation/send request; rerun missing generation or remaining approved sends through the UI, and reconcile any `sending`/`uncertain` status before considering a resend. Add durable jobs before increasing scale.

Official reference: https://vercel.com/docs/frameworks/full-stack/nextjs.
