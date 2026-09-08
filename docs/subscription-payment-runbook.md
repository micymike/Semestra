# Subscription And Payment Runbook

## Required Backend Environment

Set these in the backend runtime environment:

```bash
PESAPAL_ENV=sandbox
PESAPAL_CONSUMER_KEY=...
PESAPAL_CONSUMER_SECRET=...
PESAPAL_CALLBACK_URL=https://your-domain.com/subscriptions/pesapal/callback
PESAPAL_IPN_URL=https://your-domain.com/subscriptions/pesapal/ipn
PESAPAL_CURRENCY=KES
GROQ_API_KEY=...
OPENROUTER_API_KEY=...
```

Optional:

```bash
PESAPAL_IPN_ID=...
```

Use `PESAPAL_IPN_ID` only when you have manually registered a stable IPN URL in Pesapal and want to avoid runtime registration.

## Required Mobile Environment

```bash
EXPO_PUBLIC_BACKEND_URL=https://your-backend-domain.com
EXPO_PUBLIC_FILE_EXTRACTION_URL=https://your-backend-domain.com
```

Avoid shipping provider AI keys in mobile builds. Mobile clients should call Semestra backend endpoints or gated Semestra services.

The mobile app now routes AI chat, quiz generation, flashcard generation, and query embeddings through backend endpoints. Do not add `EXPO_PUBLIC_*` AI provider keys to production mobile builds.

## Payment Verification

1. Start backend with sandbox Pesapal credentials.
2. Sign in as a normal verified user.
3. Open Account or the plan card and choose Pro monthly.
4. Confirm checkout request body contains only `plan_id` and `billing_period`.
5. Complete sandbox payment in Pesapal.
6. Confirm Pesapal calls `/subscriptions/pesapal/ipn`.
7. Confirm `payment_transactions.status` becomes `completed`.
8. Confirm `user_subscriptions` has one active Pro row.
9. Repeat the same IPN payload and confirm no duplicate active subscription is created.
10. Confirm `/subscriptions/me` returns the active paid plan.

## AI Credit Verification

1. Free user quiz generation succeeds once per day.
2. Second Free quiz generation returns an upgrade/limit message.
3. Free flashcard generation succeeds twice per day.
4. Third Free flashcard generation is blocked before provider work.
5. Pro user can generate unlimited quizzes and flashcards.
6. Pro user can use AI chat up to 100 times per day.
7. Premium user has unlimited configured AI actions.

## Production Cutover

1. Switch `PESAPAL_ENV=live`.
2. Use live Pesapal credentials.
3. Confirm callback and IPN URLs are public HTTPS URLs.
4. Run one low-value live transaction.
5. Verify the IPN activates the subscription before announcing payments.
6. Monitor `payment_transactions`, `subscription_audit_logs`, and backend logs for the first day.
