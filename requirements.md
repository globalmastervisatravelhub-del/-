# Ayan Play — Requirements

## Product and safety boundary
Ayan Play is a mobile-first, international virtual-points arcade. All balances, stakes and payouts are integer virtual points with no real-money value, redemption or cash conversion. The app never collects, stores or automatically moves money. Manual deposit/withdraw forms are review requests only; they store a normalized TrxID/reference and never request personal numbers, PIN/OTP, passport, iqama, medical records, remittance receipts or QR sticker data.

## Lobby, account and navigation
- `/` is a dark, fast-loading lobby with search, category filters (Crash/Instant, Table/Card, Slots/Arcade and Sportsbook-style preview), live ticker, bet-slip/history drawers and a virtual-points disclosure.
- Guests may open every game route and read rules/paytables, but every stake/round procedure is protected and requires a signed-in account.
- `/profile` is a separate Profile & Wallet view. `/admin` is owner/admin-only.
- `client/public/manus-routes.json` lists `/`, `/profile`, `/admin` and all game routes. `manifest.webmanifest` and the head metadata make the app PWA-ready; install/offline behavior remains browser-dependent.
- Player-facing UI is English-only, touch-friendly, accessible, and respects reduced-motion preferences.

## 32-game modular catalog
The registry exposes 32 stable playable routes without changing wallet/auth code: crash, slots, fishing, wheel, reaction, roulette, blackjack, baccarat, dice, keno, mines, plinko, dragontiger, andarbahar, teenpatti, coinflip, hilo, sicbo, limbo, towers, keno80, war, sevenupdown, colorwheel, numberrush, diceroll, fruitslots, hilodice, cardmatch, treasure, targetshot and lucky7. Server procedures remain authoritative for outcomes, stake validation and payouts.

## Wallet, ledger and idempotency
- Each user has one wallet projection and a daily refill guarded by an atomic compare-and-set.
- Stakes, payouts and history commit atomically. Balance updates are relative and balance-guarded, so balances cannot go negative.
- `wallet_ledger` is append-only and records DEBIT, CREDIT, BONUS, ADJUSTMENT, LOCK and UNLOCK entries. The wallet balance is a cached projection, never the sole audit record.
- Settled game rounds support a persisted unique `roundKey`. The client sends a request-scoped idempotency key and a retry with the same key returns the existing result instead of charging twice. Client busy states remain a UX safeguard, not the security boundary.
- Reloads, game switching, double clicks and reconnects must not grant or debit twice; interactive sessions and persisted Blackjack hands are server-owned.

## Manual review and cash-out hold
- A signed-in player can submit a DEPOSIT or WITHDRAW request with channel, whole-point amount (10–1,000,000), a normalized globally unique TrxID/reference and an optional note. Status begins PENDING.
- A new virtual-point withdrawal atomically reserves points at submission (`fundsLocked` plus wallet `LOCK` ledger entry). Approval completes the manual review without a second debit. Rejection atomically restores the points with an `UNLOCK` ledger entry. Legacy unheld requests remain balance-guarded at approval.
- Deposit approval credits the wallet and writes wallet/payment ledger entries in the same transaction. Admin review is an atomic PENDING compare-and-set, so double approval cannot apply twice. Audit rows are immutable.
- There is no automatic payment gateway, payout, real-money transfer or ban bypass.

## Admin and authorization
- `/admin` uses server-side `adminProcedure`; UI visibility is not the trust boundary. Settings cover starting points, min/max stake, refill amount/threshold, Fishing duration, animation speed and published profit factor.
- Existing admin operations cover settings, payment queue, atomic approve/reject and audit history. Outcome generation is server-authoritative and never targeted at a player.
- The current release does not yet include the full requested user-status/balance filter, support/dispute ticket workflow, agent/affiliate role model, KYC flags, risk/limits engine or RTP analytics. These are explicitly tracked as follow-up work rather than represented as completed controls.

## Authentication and hosting
The current production-compatible login is Manus OAuth via the platform session contract (`webdev_app_session`, secure cross-site cookie, server validation and server-derived roles). Wallet, gameplay and payment mutations are protected. A user-requested email/username + hashed-password account system is not silently hand-written: replacing the platform auth stack requires a dedicated Better Auth migration, its own schema/session cookie, rate-limit policy, password reset/verification mail provider and migration plan. Until that migration is approved and completed, the supported login is Manus OAuth and this gap must remain visible in verification reports.

Required runtime configuration includes server/database access, the platform auth variables and `DATABASE_URL`; no private payment credentials or personal data are hardcoded. `/api/health` is unauthenticated for readiness checks. Database changes are additive Drizzle migrations and the database is shared by development and published runtime, so destructive verification requires an isolated environment.

## Verification acceptance
Run and report TypeScript check, automated tests, production build, HTTP health/manifest checks, all 32 route reload checks, guest preview/protected mutation behavior, duplicate TrxID blocking, withdrawal lock/reverse, ledger/idempotency inspection and `/admin` authorization. Label any browser-only or real-user OAuth flow that cannot be exercised in an unauthenticated sandbox instead of claiming it passed.
