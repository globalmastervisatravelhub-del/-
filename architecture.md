# Ayan Play — Architecture & Design

## Stack and authoritative state
Ayan Play uses React 19 + Vite on the client, Express + tRPC on the server, and MySQL through Drizzle. Manus OAuth identifies players through the platform webdev.v1 contract (`/app-auth`, server-side token exchange, nonce-bound callback and secure `webdev_app_session`). Protected tRPC procedures own wallet, gameplay, refill, Blackjack recovery, and manual payment operations. The client renders server responses and never determines payouts. Drizzle migrations are additive and preserve migration history.

## Lobby and route model
`Home.tsx` owns the mobile lobby, registry-driven filtering/search, guest rule preview, Profile/Wallet view, ticker, history and play-slip drawers. Stable primary routes are listed in `client/public/manus-routes.json`: `/`, `/profile`, `/admin`, and 32 `/games/<game-id>` routes. The 32 game screens remain modular under `client/src/games/`; the server registry and wallet service are shared, so adding a catalog entry does not rewrite authentication or balance logic. `manifest.webmanifest` and head metadata provide PWA-ready install metadata.

## Wallet and append-only ledger
`wallets.balance` is a projection protected by relative SQL updates and sufficient-balance predicates. `walletLedger` is append-only and records every game DEBIT/CREDIT, daily BONUS, and cash-out LOCK/UNLOCK; `paymentLedger` separately records approved manual review entries. A normal settled round runs debit, payout credit, game history and both ledger entries in one transaction. Its optional persisted unique `roundKey` is backed by a database unique index: a repeated key returns the existing round result and a concurrent duplicate cannot commit a second charge. The browser tRPC link sends an idempotency key per request; UI busy states are only an additional convenience.

## Manual review and escrow cash-out
`payment_requests` has a globally unique normalized TrxID and PENDING/APPROVED/REJECTED state. Deposit requests do not affect the wallet until approval. A new withdrawal inserts PENDING, atomically removes the requested virtual points, marks `fundsLocked`, and writes a wallet `LOCK` entry. Approval finalizes the review and writes the payment DEBIT/audit trail without debiting a second time. Rejection atomically restores points and writes `UNLOCK`. Old unheld requests are still guarded at approval. No gateway, private payment credential, automatic transfer or real-money value exists.

## Settings and admin trust boundary
The server-persisted settings service owns starting points, min/max stake, refill amount/threshold, Fishing duration, presentation animation speed and published profit factor. Public reads expose only player-safe values; writes and payment reviews require the server-derived admin role. Settings are bounded and revalidated in game procedures. Active Crash/Fishing/Reaction sessions and Blackjack hands capture relevant settings so later edits cannot silently change a round. Random outcomes remain server-authoritative and non-targeted.

The existing owner panel covers settings, pending/approved/rejected payment queue, atomic review controls and audit history. User status/balance filters, support/dispute tickets, agent/affiliate roles, KYC/risk flags and RTP analytics remain explicitly unimplemented follow-up items; the UI and documentation do not claim them as complete.

## Authentication and session boundary
Protected procedures reject missing or invalid platform sessions. The secure cross-site cookie is configured for embedded HTTPS Preview, and the Authorization Bearer fallback supports Preview/WebView cookie restrictions. The requested email/username + hashed-password flow is intentionally not hand-rolled: the platform currently supports Manus OAuth. A future replacement should use Better Auth with its own schema/session cookie, rate limiting, reset/verification delivery and a migration plan, rather than mixing an insecure password table into the OAuth contract.

## Visual design
Midnight neon arcade: deep indigo surfaces, emerald felt for table games, amber-gold virtual-point accents and rose loss states. The layout favors a sticky balance header, compact mobile cards, large touch targets and focused game stages rather than a dense desktop casino wall. Motion is crisp but restrained and honors reduced-motion preferences. The brand voice is transparent: “Ayan Play — play for virtual points, just for fun.”

## Safety and operational boundaries
This is a virtual-points simulation, not a real-money gambling or payment product. No personal number, PIN/OTP, passport, iqama, medical report, remittance receipt or QR sticker data is stored. `/api/health` is unauthenticated for readiness. The project declares `pnpm dev` on runtime port 3000, and `manus-routes.json` is served as JSON rather than SPA fallback. Shared managed database writes require isolated test environments for destructive E2E verification; the final report must distinguish verified behavior from OAuth flows that need a real browser account.
