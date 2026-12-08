# Ryde Solutions live setup

1. On your HTTPS application host, configure the Groq, Stripe, Google and Supabase credentials listed in .env.example as private environment variables. Use live Stripe credentials and keep MOCK_MODE=false.
2. Apply 001_engine.sql, 002_campaign_dispatch.sql and 003_price_and_delivery.sql in order. Configure the signed Stripe webhook using docs/STRIPE.md and the dispatch cron with CRON_SECRET.
3. Sign into the dashboard. Under Settings save Ryde Solutions, therydesolutions@gmail.com, and 2657 Bluff Ridge Dr, Saint Louis, MO 63129. Connect that Gmail account through the application OAuth flow.
4. Set LIVE_OPERATIONS_ENABLED=true when ready. Import verified business inquiry addresses with their source pages, review the Groq drafts and confirm the campaign. The worker dispatches approved messages. A researched business without a verified business inquiry address needs further research.
5. Customers pay $200 once in Stripe Checkout. Verified payments provision the chatbot and its private installation download. Each ZIP contains website-chatbot/install-snippet.html and INSTALLATION.md.
