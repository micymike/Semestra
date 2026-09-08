# Payment And Subscription Test Plan

## Unit Tests

- `PLAN_CATALOG`: verify Free, Pro, and Premium prices, billing periods, feature lists, and AI daily limits match the product table.
- `normalizePlanId`: accepts legacy `go` as `pro`, rejects unknown plans, and never accepts frontend amounts.
- `sanitizeCallbackJson`: redacts email, phone, names, and address fields from nested Pesapal callback payloads.
- `PesapalService`: mock token, IPN registration, order creation, and status lookup responses; verify the service sends server-side amount and currency only.
- `SubscriptionManager.canUseFeature`: verify free/pro/premium permissions, upgrade CTAs, and expired subscriptions falling back to Free.
- `SubscriptionManager.consumeAiCredit`: verify limited Free actions, Pro 100 AI chats/day, and unlimited Premium actions.

## Payment Flow Tests

- Successful checkout: `POST /subscriptions/checkout` receives only `plan_id` and `billing_period`, stores a pending transaction, and returns the Pesapal redirect URL.
- Tampered client request: requests that include `amount`, `plan_price`, or unknown plan IDs must not affect pricing and should fail validation when the plan is unsupported.
- Successful IPN: Pesapal IPN triggers transaction status verification, marks the transaction completed, activates subscription through RPC, and writes an audit log.
- Duplicate IPN: repeated notifications for the same `order_tracking_id` return idempotently without creating duplicate subscriptions.
- Failed payment: failed/cancelled Pesapal status updates the transaction but does not activate a paid plan.
- Redirect without IPN: frontend callback shows a pending message only; no subscription is activated from redirect alone.

## Trial And Abuse Tests

- First verified user trial: starts a 3-day Premium trial and writes `trial_usage`, `user_subscriptions`, and `subscription_audit_logs`.
- Repeat trial by same user: returns `trial_already_used`.
- Matching fingerprint: starts the trial but soft-flags abuse instead of banning the user.
- Expiry: `expire_subscription_trials()` marks expired trials; `getCurrentPlan()` returns Free without deleting user data.

## Integration/Operational Tests

- Sandbox Pesapal checkout with `PESAPAL_ENV=sandbox` using test credentials.
- Live configuration smoke test with `PESAPAL_ENV=live` only after IPN URL is publicly reachable over HTTPS.
- Verify IPN endpoint logs sanitized callback JSON with no raw email, phone, or address fields.
- Verify mobile app falls back to Free when backend is unavailable.
- Verify paid features remain visible but disabled/CTA-backed until `/subscriptions/me` reports an active paid plan.
- Verify flashcard generation consumes `flashcards` credits through the backend before provider work.
- Verify quiz generation consumes exactly one `quiz_generator` credit even when it falls back to local question generation.
- Verify AI tutor / vault chat consumes `ai_chat` credits and returns a clear upgrade or limit message.
