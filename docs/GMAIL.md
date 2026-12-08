# Gmail OAuth setup

1. Create an isolated Google Cloud project; enable the Gmail API. Configure the OAuth consent screen with your app name, contact details and privacy policy. While testing, limit access to your test users.
2. Create a Web application OAuth client. Add the exact redirect URI `http://localhost:3000/api/gmail/callback` for local tests and your authorized deployment's HTTPS callback when ready.
3. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REDIRECT_URI`. Set a stable 32-byte base64 `TOKEN_ENCRYPTION_KEY` and an independent stable `UNSUBSCRIBE_SECRET`.
4. Set `MOCK_MODE=false`, sign in using Supabase, and choose Connect Gmail in Settings. Requested scopes are `openid email` for verified sender identity and `https://www.googleapis.com/auth/gmail.send` for sending only. The app does not request inbox read or modify access. Authorization uses a short-lived HTTP-only state cookie and a server-side authorization-code exchange. The refresh token is encrypted with AES-256-GCM before storage, in a server-only table.
5. Save the connected email as the sender email, with a truthful name and valid physical mailing address. Only the verified connected address can be the From address; aliases are not implemented.
6. Keep external operations disabled until authorized. To run an authorized test, enable `LIVE_OPERATIONS_ENABLED=true`, use only your own test recipient addresses, approve every draft, approve and finally confirm the campaign, and separately confirm sending. Gmail is a real delivery service even if the consent screen is in testing mode.

MIME uses UTF-8 encoded headers, base64 bodies and CRLF separators. Campaign emails include a commercial disclosure, sender address and signed permanent opt-out URL. GET on the opt-out page is read-only to avoid mail-scanner side effects; POST confirms suppression without sign-in. Unsubscribing is idempotent. Campaign sending checks the suppression list immediately before claiming each draft. Transactional purchase delivery is separate from commercial outreach suppression.

Disconnect revokes the Google token and removes the encrypted local connection. Google testing-mode refresh token expiry and production OAuth verification requirements depend on your project's publication/scopes. Reconnect when refresh fails. Review Google's current requirements before publishing. The app does not retry ambiguous sends; use the README reconciliation procedure.

Official references: https://developers.google.com/identity/protocols/oauth2/web-server and https://developers.google.com/workspace/gmail/api/auth/scopes and https://developers.google.com/workspace/gmail/api/guides/sending.
