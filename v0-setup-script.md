# Ayan Play — International English Setup Guide (v0 + Manus)

## Important architecture note
Use v0 to create or refine the presentation layer only. The running Ayan Play project already contains the real game-rule simulation, server-authoritative virtual-points wallet, sign-in, history, and database. A v0-generated frontend is not automatically connected to this backend; do not claim it is playable until its screens are wired to the existing API. The current published game is at <https://ayanplay-8xfa6c5y.manus.space>.

## Copy this prompt into v0

```text
Build “Ayan Play,” a polished, mobile-first virtual-points arcade for an international audience. The entire player-facing product must be English-only. Do not include Bengali text, Bengali numerals, or localized Bengali strings.

The product is a virtual-points demo with no real money, no deposits, no withdrawals, no cash conversion, no payments, and no redeemable prizes. Display this disclosure clearly in the footer and near the wallet: “Virtual points only. No real-money betting or cash prizes. Points have no monetary value.” Add an 18+ entertainment notice.

Visual direction: premium midnight-neon arcade, deep indigo (#0B1026), emerald felt for table games, amber gold (#F59E0B) for virtual points and wins, rose for losses. Use clean international English typography, high contrast, polished responsive layouts, subtle motion, and large accessible touch controls. Do not imitate another operator’s logo or claim regulatory approval.

Create a lobby at `/` and ten independently addressable, playable-demo screens at `/games/crash`, `/games/slots`, `/games/fishing`, `/games/wheel`, `/games/reaction`, `/games/roulette`, `/games/blackjack`, `/games/baccarat`, `/games/dice`, and `/games/keno`. Every game card must link to its own route; browser refresh and direct links must reopen that game. Provide a back-to-lobby action on each game screen.

Lobby: sticky header with Ayan Play wordmark, virtual-points balance, History, and Sign in; hero panel explaining the demo; responsive game-card layout with icon, English title, concise rule description, and Play button. Show the ten games: Crash, Slots, Fishing, Spin Wheel, Reaction Arcade, European Roulette, Blackjack 21, Baccarat Punto Banco, Under / Over 7, and Keno 40.

Each game screen must have a shared stake selector (10, 25, 50, 100, 250, 500, plus/minus and MAX), a clear Play action, loading/disabled states, result feedback, and the latest balance returned by the backend. Do not invent client-side payout results. Use server responses as the source of truth.

Game presentation:
- Crash: animated multiplier, live round state, and Cash Out button while the round is active.
- Slots: three animated reels and a readable paytable.
- Fishing: animated fish, session timer, catch feedback, and points earned.
- Spin Wheel: 12-segment multiplier wheel with pointer and eased spin.
- Reaction Arcade: wait state, ready state, reaction-time result, and clear tier rules.
- European Roulette: single-zero 0–36 board, red/black/even/odd/range/dozen/straight-up selections.
- Blackjack 21: dealer/player hands, card values, Hit and Stand, rules, and resumable-hand notice.
- Baccarat Punto Banco: Player/Banker/Tie selections, two hands, totals, and third-card outcome.
- Under / Over 7: two dice, Under/Over/Exactly 7 options, and clear push behavior on 7 for Under/Over.
- Keno 40: select 1–5 unique numbers from 1–40, reveal a 10-number draw, show matches and a paytable.

Professional interaction details: smooth balance number transitions, restrained win/lose sound effects, optional haptic feedback, a win celebration for positive outcomes, reduced-motion support, accessible labels, empty/loading/error states, and a history view. Do not autoplay audio; start audio only after a user gesture. Avoid fake “recent winners” or fabricated social proof.

Backend integration requirement: keep gameplay, stake validation, wallet updates, payouts, and history server-side. Use the existing Ayan Play tRPC API when integrating the generated UI. If an API call is unavailable, show a clear connection error; never silently fall back to client-calculated points. Do not implement deposits, withdrawals, payments, cash-out to currency, or prize redemption.
```

## Publish the current Ayan Play build

The existing Manus project is already published and the latest English-only build is intended to replace the current version after deployment completes. Share the published link above. The product is a virtual-points simulation; it does not offer real-money play. For app-store installation, a separate native Android build, signing, device QA, age/content ratings, and privacy review would still be required.

## If you use v0’s generated UI

A v0 project is separate from the existing Manus project. Export or connect its source, then explicitly integrate each screen with the existing server API and verify sign-in, each game, balance persistence, and history before replacing the working published app. The visual prompt alone does not connect a database or make an interface genuinely playable.
