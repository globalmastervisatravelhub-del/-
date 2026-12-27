/**
 * Ayan Play — server-side game engine.
 * Every stake result and payout is decided here, server-side.
 * All amounts are virtual points only.
 */

// ---------- RNG helpers ----------
export const randInt = (min: number, max: number) =>
  Math.floor(Math.random() * (max - min + 1)) + min;

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function weightedPick<T>(items: { value: T; weight: number }[]): T {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = Math.random() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item.value;
  }
  return items[items.length - 1].value;
}

// ---------- 1. Crash ----------
// Classic bustabit-style formula with 3% house edge, floor 1.00x.
export function crashPoint(): number {
  const r = Math.random();
  if (r < 0.03) return 1.0;
  const x = 0.99 / (1 - r);
  return Math.max(1.0, Math.floor(x * 100) / 100);
}

/** Multiplier at a server-measured elapsed duration, rounded to displayed cents. */
export function crashMultiplierAt(elapsedMs: number): number {
  const seconds = Math.max(0, elapsedMs) / 1000;
  return Math.max(1, Math.floor(Math.pow(1.06, seconds * 2.2) * 100) / 100);
}

// ---------- 2. Slots ----------
export const SLOT_SYMBOLS = ["🍒", "🍋", "🔔", "⭐", "💎", "7️⃣"] as const;
const SLOT_WEIGHTS = [30, 28, 20, 12, 7, 3];
const SLOT_PAY3: Record<string, number> = {
  "🍒": 5, "🍋": 8, "🔔": 15, "⭐": 30, "💎": 75, "7️⃣": 200,
};
const SLOT_PAY2 = 1.5; // any pair pays 1.5x total return (0.5x profit) — keep generous for fun

export function spinSlots() {
  const pool = SLOT_SYMBOLS.flatMap((s, i) => Array(SLOT_WEIGHTS[i]).fill(s));
  const reels = [0, 1, 2].map(() => pool[Math.floor(Math.random() * pool.length)]);
  let multiplier = 0;
  let label = "No win";
  if (reels[0] === reels[1] && reels[1] === reels[2]) {
    multiplier = SLOT_PAY3[reels[0]];
    label = `Three ${reels[0]} — ${multiplier}x!`;
  } else if (reels[0] === reels[1] || reels[1] === reels[2] || reels[0] === reels[2]) {
    multiplier = SLOT_PAY2;
    label = "Pair — 1.5x";
  }
  return { reels: [...reels], multiplier, label };
}

// ---------- 3. Fishing ----------
// Fish values are points per hit. Client animates fish; server validates a catch.
export const FISH_TYPES = [
  { id: "clown", name: "Clownfish", emoji: "🐠", value: 5, weight: 40 },
  { id: "blue", name: "Blue Tang", emoji: "🐟", value: 10, weight: 30 },
  { id: "gold", name: "Golden Koi", emoji: "🐡", value: 25, weight: 18 },
  { id: "shark", name: "Shark", emoji: "🦈", value: 60, weight: 9 },
  { id: "whale", name: "Golden Whale", emoji: "🐳", value: 150, weight: 3 },
] as const;

export function catchFish() {
  const pick = weightedPick(FISH_TYPES.map((f) => ({ value: f, weight: f.weight })));
  // Small miss chance keeps tension; most shots connect.
  const hit = Math.random() > 0.18;
  return { hit, fish: pick, payout: hit ? pick.value : 0 };
}

// ---------- 4. Spin Wheel ----------
export const WHEEL_SEGMENTS = [
  { label: "0.5x", mult: 0.5, color: "#64748b" },
  { label: "2x", mult: 2, color: "#0ea5e9" },
  { label: "0x", mult: 0, color: "#334155" },
  { label: "5x", mult: 5, color: "#a855f7" },
  { label: "1.5x", mult: 1.5, color: "#22c55e" },
  { label: "0x", mult: 0, color: "#334155" },
  { label: "3x", mult: 3, color: "#f97316" },
  { label: "10x", mult: 10, color: "#eab308" },
  { label: "0.5x", mult: 0.5, color: "#64748b" },
  { label: "0x", mult: 0, color: "#334155" },
  { label: "2x", mult: 2, color: "#0ea5e9" },
  { label: "25x", mult: 25, color: "#ec4899" },
] as const;

export function spinWheel() {
  const index = randInt(0, WHEEL_SEGMENTS.length - 1);
  return { index, segment: WHEEL_SEGMENTS[index] };
}

// ---------- 5. Reaction Arcade ----------
// Faster server-measured tap = bigger multiplier; callers must not accept client-reported time.
export function reactionMultiplier(ms: number): number {
  if (ms <= 180) return 5;
  if (ms <= 250) return 3;
  if (ms <= 350) return 2;
  if (ms <= 500) return 1.5;
  if (ms <= 800) return 1.2;
  return 1.0;
}

// ---------- 6. European Roulette (single zero, 0–36) ----------
export const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export type RouletteBet =
  | { kind: "red" | "black" | "even" | "odd" | "low" | "high" }
  | { kind: "dozen"; dozen: 1 | 2 | 3 }
  | { kind: "number"; number: number };

export function spinRoulette() {
  return randInt(0, 36);
}

export function roulettePayout(bet: RouletteBet, winning: number): number {
  const isRed = RED_NUMBERS.has(winning);
  const isBlack = winning !== 0 && !isRed;
  switch (bet.kind) {
    case "red": return isRed ? 2 : 0;
    case "black": return isBlack ? 2 : 0;
    case "even": return winning !== 0 && winning % 2 === 0 ? 2 : 0;
    case "odd": return winning % 2 === 1 ? 2 : 0;
    case "low": return winning >= 1 && winning <= 18 ? 2 : 0;
    case "high": return winning >= 19 && winning <= 36 ? 2 : 0;
    case "dozen": {
      const d = winning === 0 ? 0 : Math.ceil(winning / 12);
      return d === bet.dozen ? 3 : 0;
    }
    case "number": return winning === bet.number ? 36 : 0;
  }
}

export function rouletteLabel(n: number): string {
  if (n === 0) return "0 Green";
  return `${n} ${RED_NUMBERS.has(n) ? "Red" : "Black"}`;
}

// ---------- Cards (Blackjack + Baccarat) ----------
export type Card = { rank: string; suit: string; value: number };
const SUITS = ["♠", "♥", "♦", "♣"];
const RANKS: { rank: string; value: number }[] = [
  { rank: "A", value: 11 }, { rank: "2", value: 2 }, { rank: "3", value: 3 },
  { rank: "4", value: 4 }, { rank: "5", value: 5 }, { rank: "6", value: 6 },
  { rank: "7", value: 7 }, { rank: "8", value: 8 }, { rank: "9", value: 9 },
  { rank: "10", value: 10 }, { rank: "J", value: 10 }, { rank: "Q", value: 10 },
  { rank: "K", value: 10 },
];

export function buildDeck(decks = 4): Card[] {
  const deck: Card[] = [];
  for (let d = 0; d < decks; d++)
    for (const suit of SUITS)
      for (const { rank, value } of RANKS) deck.push({ rank, suit, value });
  return shuffle(deck);
}

export function handTotal(cards: Card[]): { total: number; soft: boolean } {
  let total = cards.reduce((s, c) => s + c.value, 0);
  let aces = cards.filter((c) => c.rank === "A").length;
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}

export const cardLabel = (c: Card) => `${c.rank}${c.suit}`;

// ---------- 7. Blackjack ----------
// Dealer stands on all 17s (including soft 17). Blackjack pays 3:2.
export function dealerPlay(dealer: Card[], deck: Card[]): Card[] {
  const hand = [...dealer];
  const rest = [...deck];
  while (handTotal(hand).total < 17) {
    const next = rest.shift();
    if (!next) break;
    hand.push(next);
  }
  return hand;
}

export function blackjackSettle(player: Card[], dealer: Card[]): { result: string; multiplier: number } {
  const p = handTotal(player).total;
  const d = handTotal(dealer).total;
  const pBJ = player.length === 2 && p === 21;
  const dBJ = dealer.length === 2 && d === 21;
  if (p > 21) return { result: "Bust — dealer wins", multiplier: 0 };
  if (pBJ && dBJ) return { result: "Push — both blackjack", multiplier: 1 };
  if (pBJ) return { result: "Blackjack! Pays 3:2", multiplier: 2.5 };
  if (dBJ) return { result: "Dealer blackjack", multiplier: 0 };
  if (d > 21) return { result: "Dealer busts — you win!", multiplier: 2 };
  if (p > d) return { result: "You win!", multiplier: 2 };
  if (p < d) return { result: "Dealer wins", multiplier: 0 };
  return { result: "Push — stake back", multiplier: 1 };
}

// ---------- 8. Baccarat Punto Banco ----------
export function baccaratValue(cards: Card[]): number {
  const sum = cards.reduce((s, c) => {
    if (["10", "J", "Q", "K"].includes(c.rank)) return s;
    if (c.rank === "A") return s + 1;
    return s + c.value;
  }, 0);
  return sum % 10;
}

export function playBaccarat(deck: Card[]) {
  const rest = [...deck];
  const draw = () => rest.shift()!;
  const player = [draw(), draw()];
  const banker = [draw(), draw()];
  const pVal = () => baccaratValue(player);
  const bVal = () => baccaratValue(banker);

  const natural = pVal() >= 8 || bVal() >= 8;
  let playerThird: Card | null = null;
  let bankerThird: Card | null = null;

  if (!natural) {
    // Player third-card rule
    if (pVal() <= 5) {
      playerThird = draw();
      player.push(playerThird);
    }
    // Banker third-card rule depends on player's third card
    if (playerThird) {
      const t = playerThird.value === 11 ? 1 : playerThird.value % 10; // Ace counts 1
      const bv = bVal();
      const bankerDraws =
        bv <= 2 ||
        (bv === 3 && t !== 8) ||
        (bv === 4 && t >= 2 && t <= 7) ||
        (bv === 5 && t >= 4 && t <= 7) ||
        (bv === 6 && (t === 6 || t === 7));
      if (bankerDraws) { bankerThird = draw(); banker.push(bankerThird); }
    } else if (bVal() <= 5) {
      bankerThird = draw();
      banker.push(bankerThird);
    }
  }
  return { player, banker, playerThird, bankerThird };
}

export function baccaratSettle(bet: "player" | "banker" | "tie", player: Card[], banker: Card[]) {
  const p = baccaratValue(player);
  const b = baccaratValue(banker);
  const winner = p === b ? "tie" : p > b ? "player" : "banker";
  let multiplier = 0;
  if (bet === winner) {
    if (bet === "tie") multiplier = 9; // 8:1 profit + stake
    else if (bet === "banker") multiplier = 1.95; // 5% commission on winnings
    else multiplier = 2;
  }
  return { playerValue: p, bankerValue: b, winner, multiplier };
}

// ---------- 9. Dice Under/Over 7 ----------
export function rollDice() {
  const d1 = randInt(1, 6);
  const d2 = randInt(1, 6);
  return { d1, d2, total: d1 + d2 };
}

export function dicePayout(bet: "under" | "over" | "seven", total: number): number {
  if (bet === "seven") return total === 7 ? 5 : 0; // 4:1 profit + stake
  if (total === 7) return 1; // push — stake back
  if (bet === "under") return total < 7 ? 2 : 0;
  return total > 7 ? 2 : 0;
}

// ---------- 10. Keno 40 ----------
// Pick 1–5 numbers from 1–40. Draw 10. Paytable: total-return multipliers.
const KENO_PAY: Record<number, Record<number, number>> = {
  1: { 1: 3 },
  2: { 2: 12, 1: 1.5 },
  3: { 3: 45, 2: 4, 1: 1 },
  4: { 4: 150, 3: 12, 2: 2.5, 1: 1 },
  5: { 5: 600, 4: 40, 3: 6, 2: 1.5, 1: 1 },
};

export function drawKeno(): number[] {
  return shuffle(Array.from({ length: 40 }, (_, i) => i + 1)).slice(0, 10).sort((a, b) => a - b);
}

export function kenoMultiplier(picks: number[], drawn: number[]): { matches: number; multiplier: number } {
  const matches = picks.filter((p) => drawn.includes(p)).length;
  const multiplier = KENO_PAY[picks.length]?.[matches] ?? 0;
  return { matches, multiplier };
}

// ---------- 11. Mines (5x5, server-placed mines) ----------
function combination(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

export function minesMultiplier(totalTiles: number, mineCount: number, revealedCount: number): number {
  if (revealedCount <= 0) return 1;
  const safeTiles = totalTiles - mineCount;
  if (revealedCount > safeTiles) return 0;
  // Fair odds (choose safe tiles) with a 3% house edge, floored to 2 decimals.
  const fair = combination(totalTiles, revealedCount) / combination(safeTiles, revealedCount);
  return Math.max(1, Math.floor(fair * 0.97 * 100) / 100);
}

export function placeMines(totalTiles: number, mineCount: number): number[] {
  return shuffle(Array.from({ length: totalTiles }, (_, i) => i)).slice(0, mineCount).sort((a, b) => a - b);
}

// ---------- 12. Plinko (binomial ball drop) ----------
export const PLINKO_ROWS = 12;
export function plinkoDrop(rows = PLINKO_ROWS): { path: number[]; bin: number } {
  const path: number[] = [];
  let bin = 0;
  for (let i = 0; i < rows; i++) {
    const right = Math.random() < 0.5 ? 1 : 0;
    path.push(right);
    bin += right;
  }
  return { path, bin };
}

export function plinkoMultiplier(bin: number, rows = PLINKO_ROWS): number {
  const table: Record<number, number[]> = {
    8: [5.6, 2.1, 1.1, 1, 0.5, 0.5, 0.5, 0.5, 1, 1.1, 2.1, 5.6],
    10: [8.9, 3, 1.4, 1.1, 1, 0.5, 0.5, 1, 1.1, 1.4, 3, 8.9],
    12: [16, 9, 2, 1.4, 1.4, 1.2, 0.5, 1.2, 1.4, 1.4, 2, 9, 16],
  };
  return table[rows]?.[bin] ?? 0.5;
}

// ---------- 13. Dragon Tiger ----------
function dragonTigerValue(card: Card): number {
  if (card.rank === "A") return 1;
  if (["10", "J", "Q", "K"].includes(card.rank)) return 10;
  return card.value;
}

export function playDragonTiger(deck: Card[]) {
  const rest = [...deck];
  const dragon = rest.shift()!;
  const tiger = rest.shift()!;
  const dv = dragonTigerValue(dragon);
  const tv = dragonTigerValue(tiger);
  const winner = dv === tv ? "tie" : dv > tv ? "dragon" : "tiger";
  return { dragon, tiger, dragonValue: dv, tigerValue: tv, winner };
}

export function dragonTigerPayout(bet: "dragon" | "tiger" | "tie", winner: string): number {
  if (bet !== winner) return 0;
  if (bet === "tie") return 9;
  return 2;
}

// ---------- 14. Andar Bahar ----------
export function playAndarBahar(deck: Card[]) {
  const rest = [...deck];
  const andar: Card[] = [rest.shift()!];
  const bahar: Card[] = [rest.shift()!];
  const joker = rest.shift()!;
  const jokerRank = joker.rank;
  const sequence: { side: "andar" | "bahar"; card: Card }[] = [
    { side: "andar", card: andar[0] },
    { side: "bahar", card: bahar[0] },
  ];
  let winner: "andar" | "bahar" = "andar";
  while (rest.length) {
    const side: "andar" | "bahar" = sequence.length % 2 === 0 ? "andar" : "bahar";
    const card = rest.shift()!;
    sequence.push({ side, card });
    if (side === "andar") andar.push(card); else bahar.push(card);
    if (card.rank === jokerRank) { winner = side; break; }
  }
  return { andar, bahar, joker, jokerRank, sequence, winner };
}

export function andarBaharPayout(bet: "andar" | "bahar", winner: "andar" | "bahar"): number {
  return bet === winner ? 1.9 : 0;
}

// ---------- 15. Teen Patti (3-card hand comparison) ----------
const TEEN_RANK_VALUE: Record<string, number> = {
  "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10,
  J: 11, Q: 12, K: 13, A: 14,
};

export function teenPattiScore(cards: Card[]): { category: number; tiebreak: number[]; label: string } {
  const ranks = cards.map((c) => TEEN_RANK_VALUE[c.rank] ?? c.value).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.suit === cards[0].suit);
  const [a, b, c] = ranks;
  const isStraight = a - b === 1 && b - c === 1;
  const straightHigh = isStraight ? a : a === 14 && b === 3 && c === 2 ? 3 : 0;
  const isTrio = a === b && b === c;
  const isPair = a === b || b === c;
  if (isTrio) return { category: 5, tiebreak: [a], label: "Trio (Three of a kind)" };
  if (isStraight && isFlush) return { category: 4, tiebreak: [straightHigh], label: "Pure sequence" };
  if (isStraight) return { category: 3, tiebreak: [straightHigh], label: "Sequence" };
  if (isPair) {
    const pairRank = a === b ? a : b;
    const kicker = a === b ? c : a;
    return { category: 1, tiebreak: [pairRank, kicker], label: "Pair" };
  }
  if (isFlush) return { category: 2, tiebreak: ranks, label: "Flush (Colour)" };
  return { category: 0, tiebreak: ranks, label: "High card" };
}

export function playTeenPatti(deck: Card[]) {
  const rest = [...deck];
  const player = [rest.shift()!, rest.shift()!, rest.shift()!];
  const dealer = [rest.shift()!, rest.shift()!, rest.shift()!];
  const p = teenPattiScore(player);
  const d = teenPattiScore(dealer);
  let winner: "player" | "dealer" | "tie" = "tie";
  if (p.category !== d.category) winner = p.category > d.category ? "player" : "dealer";
  else {
    for (let i = 0; i < Math.max(p.tiebreak.length, d.tiebreak.length); i++) {
      const pv = p.tiebreak[i] ?? 0;
      const dv = d.tiebreak[i] ?? 0;
      if (pv !== dv) { winner = pv > dv ? "player" : "dealer"; break; }
    }
  }
  return { player, dealer, playerScore: p, dealerScore: d, winner };
}

export function teenPattiPayout(bet: "player" | "dealer" | "tie", winner: "player" | "dealer" | "tie"): number {
  if (bet !== winner) return 0;
  if (bet === "tie") return 1;
  return 2;
}

// ============================================================
// Expansion pack: 17 additional games (total 32).
// Every function is pure/server-authoritative; the router settles
// each round through the same atomic settleRound() path.
// Multipliers are total-return (stake included) unless noted.
// ============================================================

// ---------- 16. Coin Flip (heads/tails) ----------
export function flipCoin(): "heads" | "tails" {
  return Math.random() < 0.5 ? "heads" : "tails";
}
export function coinFlipPayout(bet: "heads" | "tails", result: "heads" | "tails"): number {
  return bet === result ? 1.95 : 0; // ~2.5% house edge
}

// ---------- 17. Hi-Lo (next card higher/lower/same) ----------
export function playHiLo(deck: Card[], guess: "higher" | "lower" | "same") {
  const current = deck[0];
  const next = deck[1];
  const cur = dragonTigerValue(current);
  const nxt = dragonTigerValue(next);
  const outcome = nxt > cur ? "higher" : nxt < cur ? "lower" : "same";
  let multiplier = 0;
  if (guess === outcome) multiplier = guess === "same" ? 9 : 1.95;
  return { current, next, currentValue: cur, nextValue: nxt, outcome, multiplier };
}

// ---------- 18. Sic Bo (3 dice: big/small, exact totals, triples) ----------
export function rollSicBo() {
  const dice = [randInt(1, 6), randInt(1, 6), randInt(1, 6)];
  return { dice, total: dice.reduce((a, b) => a + b, 0) };
}
export function sicBoPayout(bet: string, dice: number[], total: number): number {
  const isTriple = dice[0] === dice[1] && dice[1] === dice[2];
  if (bet === "big") return !isTriple && total >= 11 && total <= 17 ? 2 : 0;
  if (bet === "small") return !isTriple && total >= 4 && total <= 10 ? 2 : 0;
  if (bet === "triple") return isTriple ? 180 : 0;
  if (bet.startsWith("total:")) {
    const n = Number(bet.slice(6));
    return total === n ? 8 : 0;
  }
  if (bet.startsWith("triple:")) {
    const n = Number(bet.slice(7));
    return isTriple && dice[0] === n ? 180 : 0;
  }
  return 0;
}

// ---------- 19. Limbo (target multiplier vs drawn point) ----------
export function limboPoint(): number {
  // Same bustabit-style distribution as Crash point, floored at 1.00x.
  return crashPoint();
}
export function limboPayout(target: number, point: number): number {
  return point >= target ? target * 0.99 : 0;
}

// ---------- 20. Towers (climb floors, cash out anytime) ----------
const TOWER_FLOORS = 8;
export function towerSafeTiles(floor: number, tiles = 3): number[] {
  return shuffle(Array.from({ length: tiles }, (_, i) => i)).slice(0, 1);
}
export function towerMultiplier(floor: number, tiles = 3): number {
  if (floor <= 0) return 1;
  const fair = Math.pow(tiles, floor); // 1-in-tiles each floor
  return Math.max(1, Math.floor(fair * 0.97 * 100) / 100);
}
export const TOWER_MAX_FLOOR = TOWER_FLOORS;
export const TOWER_TILES = 3;

// ---------- 21. Keno 80 (pick 1–10 from 1–80, draw 20) ----------
const KENO80_PAY: Record<number, Record<number, number>> = {
  1: { 1: 3 },
  2: { 2: 12, 1: 1.5 },
  3: { 3: 46, 2: 4, 1: 1 },
  4: { 4: 140, 3: 12, 2: 2, 1: 1 },
  5: { 5: 400, 4: 40, 3: 6, 2: 1.5, 1: 1 },
  6: { 6: 1600, 5: 120, 4: 10, 3: 2, 1: 1 },
  7: { 7: 7000, 6: 400, 5: 30, 4: 5, 3: 1.5, 1: 1 },
  8: { 8: 30000, 7: 1500, 6: 100, 5: 12, 4: 2, 3: 1 },
  9: { 9: 100000, 8: 5000, 7: 500, 6: 30, 5: 4, 3: 1 },
  10: { 10: 100000, 9: 10000, 8: 1000, 7: 100, 6: 10, 5: 2, 3: 1 },
};
export function drawKeno80(): number[] {
  return shuffle(Array.from({ length: 80 }, (_, i) => i + 1)).slice(0, 20).sort((a, b) => a - b);
}
export function keno80Multiplier(picks: number[], drawn: number[]): { matches: number; multiplier: number } {
  const matches = picks.filter((p) => drawn.includes(p)).length;
  return { matches, multiplier: KENO80_PAY[picks.length]?.[matches] ?? 0 };
}

// ---------- 22. Baccarat squeeze variant is covered by #8; instead: War (card war) ----------
export function playWar(deck: Card[]) {
  const player = deck[0];
  const dealer = deck[1];
  const pv = dragonTigerValue(player);
  const dv = dragonTigerValue(dealer);
  const winner: "player" | "dealer" | "tie" = pv === dv ? "tie" : pv > dv ? "player" : "dealer";
  return { player, dealer, playerValue: pv, dealerValue: dv, winner };
}
export function warPayout(bet: "player" | "dealer" | "tie", winner: "player" | "dealer" | "tie"): number {
  if (bet !== winner) return 0;
  return bet === "tie" ? 11 : 2; // tie pays 10:1
}

// ---------- 23. Seven Up Down (2 dice: 7 up / 7 down / exactly 7) ----------
export function sevenUpDownPayout(bet: "up" | "down" | "seven", total: number): number {
  if (bet === "seven") return total === 7 ? 5 : 0;
  if (bet === "up") return total > 7 ? 2 : 0;
  return total < 7 ? 2 : 0;
}

// ---------- 24. Color Wheel (red/black/green segments) ----------
export const COLOR_WHEEL = ["red", "black", "green", "red", "black", "red", "black", "red", "green", "black", "red", "black", "red", "black", "green"] as const;
export function spinColorWheel(): { index: number; color: string } {
  const index = randInt(0, COLOR_WHEEL.length - 1);
  return { index, color: COLOR_WHEEL[index] };
}
export function colorWheelPayout(bet: "red" | "black" | "green", result: string): number {
  if (bet !== result) return 0;
  return bet === "green" ? 14 : 2.7; // 5 green / 15 segments
}

// ---------- 25. Number Rush (1–10 number guess) ----------
export function numberRushResult(): number {
  return randInt(1, 10);
}
export function numberRushPayout(bet: number, result: number): number {
  return bet === result ? 9.5 : 0;
}

// ---------- 26. Dice Roll (single die: exact / over-under) ----------
export function rollSingleDie(): number {
  return randInt(1, 6);
}
export function diceRollPayout(bet: string, roll: number): number {
  if (bet === "exact") return 0; // handled with number param below
  if (bet === "over35") return roll >= 4 ? 1.9 : 0;
  if (bet === "under35") return roll <= 3 ? 1.9 : 0;
  return 0;
}
export function diceExactPayout(number: number, roll: number): number {
  return number === roll ? 5.7 : 0;
}

// ---------- 27. Fruit Slots (3 reels, weighted fruit) ----------
export const FRUIT_SYMBOLS = ["🍋", "🍊", "🍇", "🍓", "🍒", "🍉"] as const;
const FRUIT_WEIGHTS = [30, 26, 20, 12, 8, 4];
const FRUIT_PAY3: Record<string, number> = { "🍋": 4, "🍊": 6, "🍇": 10, "🍓": 18, "🍒": 40, "🍉": 120 };
export function spinFruitSlots() {
  const pool = FRUIT_SYMBOLS.flatMap((s, i) => Array(FRUIT_WEIGHTS[i]).fill(s));
  const reels = [0, 1, 2].map(() => pool[Math.floor(Math.random() * pool.length)]);
  let multiplier = 0;
  let label = "No win";
  if (reels[0] === reels[1] && reels[1] === reels[2]) {
    multiplier = FRUIT_PAY3[reels[0]];
    label = `Three ${reels[0]} — ${multiplier}x!`;
  } else if (reels[0] === reels[1] || reels[1] === reels[2] || reels[0] === reels[2]) {
    multiplier = 1.4;
    label = "Pair — 1.4x";
  }
  return { reels: [...reels], multiplier, label };
}

// ---------- 28. Hi-Lo Dice (single die target call) ----------
// Distinct from #26: bet on roll range 1-2 / 3-4 / 5-6.
export function hiLoDicePayout(bet: "low" | "mid" | "high", roll: number): number {
  if (bet !== (roll <= 2 ? "low" : roll <= 4 ? "mid" : "high")) return 0;
  return 2.85;
}

// ---------- 29. Card Match (red/black guess on drawn card) ----------
export function playCardMatch(deck: Card[], guess: "red" | "black") {
  const card = deck[0];
  const color: "red" | "black" = card.suit === "♥" || card.suit === "♦" ? "red" : "black";
  return { card, color, multiplier: guess === color ? 1.95 : 0 };
}

// ---------- 30. Treasure Hunt (5 chests: gold/silver/bomb) ----------
export function treasureOutcome(): { prize: number; label: string } {
  const r = Math.random();
  if (r < 0.30) return { prize: 0, label: "Bomb — empty chest" };
  if (r < 0.60) return { prize: 1.5, label: "Silver coins" };
  if (r < 0.85) return { prize: 3, label: "Gold coins" };
  if (r < 0.97) return { prize: 8, label: "Gem chest" };
  return { prize: 25, label: "Treasure crown" };
}

// ---------- 31. Target Shot (archery rings 0–10) ----------
export function targetShot(): { ring: number; multiplier: number } {
  // Weighted toward outer rings; bullseye is rare.
  const ring = weightedPick([
    { value: 0, weight: 18 }, { value: 1, weight: 20 }, { value: 2, weight: 18 },
    { value: 3, weight: 14 }, { value: 4, weight: 11 }, { value: 5, weight: 8 },
    { value: 6, weight: 5 }, { value: 7, weight: 3 }, { value: 8, weight: 1.5 },
    { value: 9, weight: 1 }, { value: 10, weight: 0.5 },
  ]);
  const table: Record<number, number> = { 0: 0, 1: 0.4, 2: 0.6, 3: 0.9, 4: 1.3, 5: 1.9, 6: 2.8, 7: 4.5, 8: 8, 9: 15, 10: 40 };
  return { ring, multiplier: table[ring] ?? 0 };
}

// ---------- 32. Lucky 7 (3-reel digit chase) ----------
export function playLucky7() {
  const digits = [randInt(0, 9), randInt(0, 9), randInt(0, 9)];
  const sevens = digits.filter((d) => d === 7).length;
  const sum = digits.reduce((a, b) => a + b, 0);
  let multiplier = 0;
  let label = "No win";
  if (sevens === 3) { multiplier = 100; label = "777 — jackpot!"; }
  else if (sevens === 2) { multiplier = 12; label = "Two 7s"; }
  else if (sevens === 1) { multiplier = 2; label = "One 7"; }
  else if (digits[0] === digits[1] && digits[1] === digits[2]) { multiplier = 8; label = "Triple digits"; }
  else if (sum === 7) { multiplier = 3; label = "Sum is 7"; }
  return { digits, sevens, sum, multiplier, label };
}
