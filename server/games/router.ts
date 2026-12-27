import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import {
  andarBaharPayout, baccaratSettle, blackjackSettle, buildDeck, cardLabel, catchFish, crashMultiplierAt, crashPoint,
  dealerPlay, dicePayout, dragonTigerPayout, drawKeno, handTotal, kenoMultiplier, minesMultiplier,
  placeMines, playAndarBahar, playBaccarat, playDragonTiger, playTeenPatti, plinkoDrop, plinkoMultiplier,
  randInt, reactionMultiplier, rollDice, rouletteLabel, roulettePayout, spinRoulette,
  spinSlots, spinWheel, teenPattiPayout, WHEEL_SEGMENTS, type Card, type RouletteBet,
  // expansion pack (17 more games, total 32)
  flipCoin, coinFlipPayout, playHiLo, rollSicBo, sicBoPayout, limboPoint, limboPayout,
  towerSafeTiles, towerMultiplier, TOWER_MAX_FLOOR, drawKeno80, keno80Multiplier,
  playWar, warPayout, sevenUpDownPayout, spinColorWheel, colorWheelPayout,
  numberRushResult, numberRushPayout, rollSingleDie, diceRollPayout, diceExactPayout,
  spinFruitSlots, hiLoDicePayout, playCardMatch, treasureOutcome, targetShot, playLucky7,
} from "./engine";
import {
  claimRefill, clearBlackjackHand, creditPayout, debitStake, ensureWallet,
  getHistory, loadBlackjackHand, recordRound, saveBlackjackHand, settleRound,
  todayKey,
} from "./service";
import { getArcadeSettings, scaleDirectPrize, scaleGrossPayout, type ArcadeSettings } from "./settings";

const stakeInput = z.object({ stake: z.number().int().min(1).max(10000) });

function fail(message: string): never {
  throw new TRPCError({ code: "BAD_REQUEST", message });
}

async function settle(userId: number, game: string, stake: number, multiplier: number, detail: string) {
  try {
    return await settleRound(userId, game, stake, multiplier, detail);
  } catch (e) {
    fail(e instanceof Error ? e.message : "Settlement failed");
  }
}

// In-memory live sessions for Crash and Fishing (single-instance demo server).
type CrashSession = { userId: number; stake: number; point: number; startAt: number; expires: number; profitFactor: number };
const crashSessions = new Map<string, CrashSession>();
type FishSession = { userId: number; stake: number; totalPayout: number; expires: number; shots: number; hits: number; profitFactor: number };
const fishSessions = new Map<number, FishSession>();
type ReactionSession = { challengeId: string; userId: number; stake: number; readyAt: number; expires: number; settings: ArcadeSettings };
const reactionSessions = new Map<number, ReactionSession>();
type MinesSession = { userId: number; stake: number; mines: number[]; revealed: number[]; profitFactor: number; expires: number };
const minesSessions = new Map<number, MinesSession>();

const rouletteBetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("red") }), z.object({ kind: z.literal("black") }),
  z.object({ kind: z.literal("even") }), z.object({ kind: z.literal("odd") }),
  z.object({ kind: z.literal("low") }), z.object({ kind: z.literal("high") }),
  z.object({ kind: z.literal("dozen"), dozen: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
  z.object({ kind: z.literal("number"), number: z.number().int().min(0).max(36) }),
]);

export const gamesRouter = router({
  rules: publicProcedure.query(() => getArcadeSettings()),

  wallet: protectedProcedure.query(async ({ ctx }) => {
    const settings = await getArcadeSettings();
    const w = await ensureWallet(ctx.user.id);
    return {
      balance: w.balance,
      canRefill: w.balance < settings.refillThreshold && w.lastRefillDate !== todayKey(),
      refillAmount: settings.refillAmount,
      refillThreshold: settings.refillThreshold,
      lastRefillDate: w.lastRefillDate ?? null,
    };
  }),

  refill: protectedProcedure.mutation(async ({ ctx }) => {
    try {
      const r = await claimRefill(ctx.user.id);
      return { balance: r.balance, amount: r.amount };
    } catch (e) { fail(e instanceof Error ? e.message : "Refill failed"); }
  }),

  history: protectedProcedure
    .input(z.object({ limit: z.number().int().min(1).max(100).default(30) }))
    .query(async ({ ctx, input }) => getHistory(ctx.user.id, input.limit)),

  // ----- Slots -----
  slots: protectedProcedure.input(stakeInput).mutation(async ({ ctx, input }) => {
    const spin = spinSlots();
    const detail = `Reels ${spin.reels.join(" ")} — ${spin.label}`;
    const r = await settle(ctx.user.id, "slots", input.stake, spin.multiplier, detail);
    return { ...spin, payout: r.payout, balance: r.balance };
  }),

  // ----- Spin Wheel -----
  wheel: protectedProcedure.input(stakeInput).mutation(async ({ ctx, input }) => {
    const spin = spinWheel();
    const detail = `Wheel landed on ${spin.segment.label}`;
    const r = await settle(ctx.user.id, "wheel", input.stake, spin.segment.mult, detail);
    return { index: spin.index, label: spin.segment.label, multiplier: spin.segment.mult, payout: r.payout, balance: r.balance };
  }),

  // ----- Reaction Arcade -----
  reactionStart: protectedProcedure
    .input(stakeInput)
    .mutation(async ({ ctx, input }) => {
      const settings = await getArcadeSettings();
      if (input.stake < settings.minStake || input.stake > settings.maxStake) {
        fail(`Stake must be between ${settings.minStake} and ${settings.maxStake} points`);
      }
      const wallet = await ensureWallet(ctx.user.id);
      if (wallet.balance < input.stake) fail("Not enough points — claim a daily refill");
      const waitMs = randInt(1200, 4000);
      const now = Date.now();
      const challengeId = `${ctx.user.id}-${now}-${Math.random().toString(36).slice(2, 8)}`;
      reactionSessions.set(ctx.user.id, {
        challengeId,
        userId: ctx.user.id,
        stake: input.stake,
        readyAt: now + waitMs,
        expires: now + waitMs + 10_000,
        settings,
      });
      return { challengeId, waitMs };
    }),

  reactionTap: protectedProcedure
    .input(z.object({ challengeId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const session = reactionSessions.get(ctx.user.id);
      if (!session || session.userId !== ctx.user.id || session.challengeId !== input.challengeId) fail("Reaction challenge expired — start again");
      const now = Date.now();
      reactionSessions.delete(ctx.user.id);
      if (now > session.expires) fail("Reaction challenge expired — start again");
      if (now < session.readyAt) {
        return { early: true, ms: 0, multiplier: 0, payout: 0, balance: (await ensureWallet(ctx.user.id)).balance };
      }
      const ms = Math.max(1, now - session.readyAt);
      const multiplier = reactionMultiplier(ms);
      try {
        const r = await settleRound(ctx.user.id, "reaction", session.stake, multiplier, `Reaction ${ms}ms — ${multiplier}x`, session.settings);
        return { early: false, ms, multiplier, payout: r.payout, balance: r.balance };
      } catch (e) { fail(e instanceof Error ? e.message : "Reaction round failed"); }
    }),

  // ----- Roulette -----
  roulette: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: rouletteBetSchema }))
    .mutation(async ({ ctx, input }) => {
      const winning = spinRoulette();
      const mult = roulettePayout(input.bet as RouletteBet, winning);
      const label = rouletteLabel(winning);
      const r = await settle(ctx.user.id, "roulette", input.stake, mult, `Winning ${label}`);
      return { winning, label, multiplier: mult, payout: r.payout, balance: r.balance };
    }),

  // ----- Dice Under/Over 7 -----
  dice: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["under", "over", "seven"]) }))
    .mutation(async ({ ctx, input }) => {
      const roll = rollDice();
      const mult = dicePayout(input.bet, roll.total);
      const detail = `Rolled ${roll.d1}+${roll.d2}=${roll.total} — bet ${input.bet}`;
      const r = await settle(ctx.user.id, "dice", input.stake, mult, detail);
      return { ...roll, multiplier: mult, payout: r.payout, balance: r.balance };
    }),

  // ----- Keno 40 -----
  keno: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), picks: z.array(z.number().int().min(1).max(40)).min(1).max(5) }))
    .mutation(async ({ ctx, input }) => {
      if (new Set(input.picks).size !== input.picks.length) fail("Picks must be unique");
      const drawn = drawKeno();
      const { matches, multiplier } = kenoMultiplier(input.picks, drawn);
      const detail = `Picks ${input.picks.join(",")} — ${matches} matched`;
      const r = await settle(ctx.user.id, "keno", input.stake, multiplier, detail);
      return { picks: input.picks, drawn, matches, multiplier, payout: r.payout, balance: r.balance };
    }),

  // ----- Baccarat Punto Banco -----
  baccarat: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["player", "banker", "tie"]) }))
    .mutation(async ({ ctx, input }) => {
      const result = playBaccarat(buildDeck(8));
      const s = baccaratSettle(input.bet, result.player, result.banker);
      const detail = `Player ${s.playerValue} vs Banker ${s.bankerValue} — winner ${s.winner}`;
      const r = await settle(ctx.user.id, "baccarat", input.stake, s.multiplier, detail);
      return {
        playerCards: result.player, bankerCards: result.banker,
        playerValue: s.playerValue, bankerValue: s.bankerValue, winner: s.winner,
        multiplier: s.multiplier, payout: r.payout, balance: r.balance,
      };
    }),

  // ----- Crash (interactive) -----
  crashStart: protectedProcedure.input(stakeInput).mutation(async ({ ctx, input }) => {
    const settings = await getArcadeSettings();
    try { await debitStake(ctx.user.id, input.stake, settings); }
    catch (e) { fail(e instanceof Error ? e.message : "Could not place stake"); }
    const id = `${ctx.user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const startAt = Date.now();
    crashSessions.set(id, { userId: ctx.user.id, stake: input.stake, point: crashPoint(), startAt, expires: startAt + 120_000, profitFactor: settings.profitFactor });
    return { roundId: id, stake: input.stake };
  }),

  crashCashout: protectedProcedure
    .input(z.object({ roundId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const s = crashSessions.get(input.roundId);
      if (!s || s.userId !== ctx.user.id || s.expires < Date.now()) fail("Round expired — place a new bet");
      crashSessions.delete(input.roundId);
      const at = crashMultiplierAt(Date.now() - s.startAt);
      if (at >= s.point) {
        await recordRound(ctx.user.id, "crash", s.stake, 0, `Crashed at ${s.point.toFixed(2)}x — too late at ${at.toFixed(2)}x`);
        const w = await ensureWallet(ctx.user.id);
        return { cashedOut: false, crashPoint: s.point, payout: 0, balance: w.balance };
      }
      const payout = scaleGrossPayout(s.stake, Math.floor(s.stake * at), s.profitFactor);
      const balance = await creditPayout(ctx.user.id, payout);
      await recordRound(ctx.user.id, "crash", s.stake, payout, `Cashed out at ${at.toFixed(2)}x (crash was ${s.point.toFixed(2)}x)`);
      return { cashedOut: true, crashPoint: s.point, multiplier: at, payout, balance };
    }),

  crashLost: protectedProcedure
    .input(z.object({ roundId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const s = crashSessions.get(input.roundId);
      if (!s || s.userId !== ctx.user.id) fail("Round not found");
      crashSessions.delete(input.roundId);
      await recordRound(ctx.user.id, "crash", s.stake, 0, `Crashed at ${s.point.toFixed(2)}x`);
      const w = await ensureWallet(ctx.user.id);
      return { crashPoint: s.point, payout: 0, balance: w.balance };
    }),

  // ----- Fishing (session) -----
  fishingStart: protectedProcedure.input(stakeInput).mutation(async ({ ctx, input }) => {
    const settings = await getArcadeSettings();
    try { await debitStake(ctx.user.id, input.stake, settings); }
    catch (e) { fail(e instanceof Error ? e.message : "Could not place stake"); }
    fishSessions.set(ctx.user.id, { userId: ctx.user.id, stake: input.stake, totalPayout: 0, expires: Date.now() + settings.fishingSessionSeconds * 1000, shots: 0, hits: 0, profitFactor: settings.profitFactor });
    return { stake: input.stake, seconds: settings.fishingSessionSeconds };
  }),

  fishingCatch: protectedProcedure.mutation(async ({ ctx }) => {
    const s = fishSessions.get(ctx.user.id);
    if (!s || s.expires < Date.now()) fail("Fishing session ended — start a new round");
    s.shots++;
    const c = catchFish();
    // Fish value scaled by stake/100 so a 100-point session pays face value.
    const basePayout = c.hit ? Math.max(1, Math.round((c.fish.value * s.stake) / 100)) : 0;
    const payout = scaleDirectPrize(basePayout, s.profitFactor);
    if (c.hit) { s.hits++; s.totalPayout += payout; await creditPayout(ctx.user.id, payout); }
    const w = await ensureWallet(ctx.user.id);
    return { hit: c.hit, fish: c.fish, payout, balance: w.balance, totalPayout: s.totalPayout, shotsLeftMs: s.expires - Date.now() };
  }),

  fishingEnd: protectedProcedure.mutation(async ({ ctx }) => {
    const s = fishSessions.get(ctx.user.id);
    if (!s) fail("No active fishing session");
    fishSessions.delete(ctx.user.id);
    await recordRound(ctx.user.id, "fishing", s.stake, s.totalPayout, `Fishing session: ${s.hits}/${s.shots} hits`);
    const w = await ensureWallet(ctx.user.id);
    return { totalPayout: s.totalPayout, stake: s.stake, hits: s.hits, shots: s.shots, balance: w.balance };
  }),

  // ----- Blackjack (persisted hand, resume after interruption) -----
  blackjackDeal: protectedProcedure.input(stakeInput).mutation(async ({ ctx, input }) => {
    const existing = await loadBlackjackHand(ctx.user.id);
    if (existing) fail("You have an open hand — resume or finish it first");
    const settings = await getArcadeSettings();
    try { await debitStake(ctx.user.id, input.stake, settings); }
    catch (e) { fail(e instanceof Error ? e.message : "Could not place stake"); }
    const deck = buildDeck(4);
    const player = [deck.shift()!, deck.shift()!];
    const dealer = [deck.shift()!, deck.shift()!];
    const pTotal = handTotal(player).total;
    const dTotal = handTotal(dealer).total;
    const isNatural = pTotal === 21 || dTotal === 21;
    if (isNatural) {
      const settled = blackjackSettle(player, dealer);
      const payout = scaleGrossPayout(input.stake, Math.floor(input.stake * settled.multiplier), settings.profitFactor);
      const balance = await creditPayout(ctx.user.id, payout);
      await recordRound(ctx.user.id, "blackjack", input.stake, payout, settled.result);
      return { playerCards: player, dealerCards: dealer, playerTotal: pTotal, dealerTotal: dTotal, done: true, result: settled.result, multiplier: settled.multiplier, payout, balance };
    }
    await saveBlackjackHand(ctx.user.id, { stake: input.stake, profitFactor: settings.profitFactor, playerCards: player, dealerCards: dealer, deck });
    const w = await ensureWallet(ctx.user.id);
    return { playerCards: player, dealerCards: dealer, playerTotal: pTotal, dealerTotal: handTotal([dealer[0]]).total, done: false, result: "", multiplier: 0, payout: 0, balance: w.balance };
  }),

  blackjackResume: protectedProcedure.query(async ({ ctx }) => {
    const hand = await loadBlackjackHand(ctx.user.id);
    if (!hand) return null;
    const player = hand.playerCards as Card[];
    const dealer = hand.dealerCards as Card[];
    return {
      stake: hand.stake, playerCards: player, dealerCards: dealer,
      playerTotal: handTotal(player).total,
      dealerShown: handTotal([dealer[0]]).total,
    };
  }),

  blackjackHit: protectedProcedure.mutation(async ({ ctx }) => {
    const hand = await loadBlackjackHand(ctx.user.id);
    if (!hand) fail("No open hand — deal a new game");
    const player = [...(hand.playerCards as Card[])];
    const dealer = hand.dealerCards as Card[];
    const deck = [...(hand.deck as Card[])];
    const next = deck.shift();
    if (!next) fail("Deck exhausted — start a new hand");
    player.push(next);
    const total = handTotal(player).total;
    if (total > 21) {
      await clearBlackjackHand(ctx.user.id);
      await recordRound(ctx.user.id, "blackjack", hand.stake, 0, `Bust at ${total}`);
      const w = await ensureWallet(ctx.user.id);
      return { playerCards: player, dealerCards: dealer, playerTotal: total, done: true, result: `Bust (${total}) — dealer wins`, multiplier: 0, payout: 0, balance: w.balance };
    }
    if (total === 21) {
      const finalDealer = dealerPlay(dealer, deck);
      const settled = blackjackSettle(player, finalDealer);
      await clearBlackjackHand(ctx.user.id);
      const payout = scaleGrossPayout(hand.stake, Math.floor(hand.stake * settled.multiplier), hand.profitFactor);
      const balance = await creditPayout(ctx.user.id, payout);
      await recordRound(ctx.user.id, "blackjack", hand.stake, payout, settled.result);
      return { playerCards: player, dealerCards: finalDealer, playerTotal: total, dealerTotal: handTotal(finalDealer).total, done: true, result: settled.result, multiplier: settled.multiplier, payout, balance };
    }
    await saveBlackjackHand(ctx.user.id, { stake: hand.stake, profitFactor: hand.profitFactor, playerCards: player, dealerCards: dealer, deck });
    const w = await ensureWallet(ctx.user.id);
    return { playerCards: player, dealerCards: dealer, playerTotal: total, done: false, result: "", multiplier: 0, payout: 0, balance: w.balance };
  }),

  blackjackStand: protectedProcedure.mutation(async ({ ctx }) => {
    const hand = await loadBlackjackHand(ctx.user.id);
    if (!hand) fail("No open hand — deal a new game");
    const player = hand.playerCards as Card[];
    const dealer = hand.dealerCards as Card[];
    const deck = hand.deck as Card[];
    const finalDealer = dealerPlay(dealer, deck);
    const settled = blackjackSettle(player, finalDealer);
    await clearBlackjackHand(ctx.user.id);
    const payout = scaleGrossPayout(hand.stake, Math.floor(hand.stake * settled.multiplier), hand.profitFactor);
    const balance = await creditPayout(ctx.user.id, payout);
    await recordRound(ctx.user.id, "blackjack", hand.stake, payout, settled.result);
    return {
      playerCards: player, dealerCards: finalDealer,
      playerTotal: handTotal(player).total, dealerTotal: handTotal(finalDealer).total,
      done: true, result: settled.result, multiplier: settled.multiplier, payout, balance,
    };
  }),

  blackjackForfeit: protectedProcedure.mutation(async ({ ctx }) => {
    const hand = await loadBlackjackHand(ctx.user.id);
    if (!hand) return { balance: (await ensureWallet(ctx.user.id)).balance };
    await clearBlackjackHand(ctx.user.id);
    await recordRound(ctx.user.id, "blackjack", hand.stake, 0, "Hand abandoned");
    const w = await ensureWallet(ctx.user.id);
    return { balance: w.balance };
  }),

  // ----- Mines (5x5, cash out anytime) -----
  minesStart: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), mineCount: z.number().int().min(1).max(24) }))
    .mutation(async ({ ctx, input }) => {
      const settings = await getArcadeSettings();
      try { await debitStake(ctx.user.id, input.stake, settings); }
      catch (e) { fail(e instanceof Error ? e.message : "Could not place stake"); }
      const mines = placeMines(25, input.mineCount);
      minesSessions.set(ctx.user.id, { userId: ctx.user.id, stake: input.stake, mines, revealed: [], profitFactor: settings.profitFactor, expires: Date.now() + 300_000 });
      return { stake: input.stake, mineCount: input.mineCount, multiplier: 1 };
    }),

  minesReveal: protectedProcedure
    .input(z.object({ tile: z.number().int().min(0).max(24) }))
    .mutation(async ({ ctx, input }) => {
      const s = minesSessions.get(ctx.user.id);
      if (!s || s.expires < Date.now()) fail("Mines round expired — start a new round");
      if (s.revealed.includes(input.tile)) fail("Tile already revealed");
      if (s.mines.includes(input.tile)) {
        minesSessions.delete(ctx.user.id);
        await recordRound(ctx.user.id, "mines", s.stake, 0, `Hit a mine after ${s.revealed.length} safe tiles`);
        const w = await ensureWallet(ctx.user.id);
        return { hitMine: true, tile: input.tile, mines: s.mines, revealed: s.revealed, multiplier: 0, payout: 0, balance: w.balance };
      }
      s.revealed.push(input.tile);
      const multiplier = minesMultiplier(25, s.mines.length, s.revealed.length);
      return { hitMine: false, tile: input.tile, revealed: s.revealed, multiplier, balance: (await ensureWallet(ctx.user.id)).balance };
    }),

  minesCashout: protectedProcedure.mutation(async ({ ctx }) => {
      const s = minesSessions.get(ctx.user.id);
      if (!s || s.expires < Date.now()) fail("Mines round expired — start a new round");
      minesSessions.delete(ctx.user.id);
      const multiplier = minesMultiplier(25, s.mines.length, s.revealed.length);
      const payout = scaleGrossPayout(s.stake, Math.floor(s.stake * multiplier), s.profitFactor);
      const balance = await creditPayout(ctx.user.id, payout);
      await recordRound(ctx.user.id, "mines", s.stake, payout, `Cashed out at ${multiplier.toFixed(2)}x after ${s.revealed.length} safe tiles`);
      return { mines: s.mines, revealed: s.revealed, multiplier, payout, balance };
    }),

  // ----- Plinko -----
  plinko: protectedProcedure.input(stakeInput).mutation(async ({ ctx, input }) => {
    const drop = plinkoDrop(12);
    const multiplier = plinkoMultiplier(drop.bin, 12);
    const r = await settle(ctx.user.id, "plinko", input.stake, multiplier, `Plinko bin ${drop.bin} — ${multiplier}x`);
    return { path: drop.path, bin: drop.bin, multiplier, payout: r.payout, balance: r.balance };
  }),

  // ----- Dragon Tiger -----
  dragonTiger: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["dragon", "tiger", "tie"]) }))
    .mutation(async ({ ctx, input }) => {
      const result = playDragonTiger(buildDeck(4));
      const multiplier = dragonTigerPayout(input.bet, result.winner);
      const r = await settle(ctx.user.id, "dragontiger", input.stake, multiplier, `Dragon ${result.dragonValue} vs Tiger ${result.tigerValue} — ${result.winner} wins`);
      return { ...result, multiplier, payout: r.payout, balance: r.balance };
    }),

  // ----- Andar Bahar -----
  andarBahar: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["andar", "bahar"]) }))
    .mutation(async ({ ctx, input }) => {
      const result = playAndarBahar(buildDeck(2));
      const multiplier = andarBaharPayout(input.bet, result.winner);
      const r = await settle(ctx.user.id, "andarbahar", input.stake, multiplier, `Joker ${result.jokerRank} — ${result.winner} wins in ${result.sequence.length} cards`);
      return { ...result, multiplier, payout: r.payout, balance: r.balance };
    }),

  // ----- Teen Patti -----
  teenPatti: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["player", "dealer", "tie"]) }))
    .mutation(async ({ ctx, input }) => {
      const result = playTeenPatti(buildDeck(2));
      const multiplier = teenPattiPayout(input.bet, result.winner);
      const r = await settle(ctx.user.id, "teenpatti", input.stake, multiplier, `You ${result.playerScore.label} vs Dealer ${result.dealerScore.label} — ${result.winner}`);
      return { ...result, multiplier, payout: r.payout, balance: r.balance };
    }),

  // ----- Expansion pack (17 more games) -----
  coinFlip: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["heads", "tails"]) }))
    .mutation(async ({ ctx, input }) => {
      const result = flipCoin();
      const multiplier = coinFlipPayout(input.bet, result);
      const r = await settle(ctx.user.id, "coinflip", input.stake, multiplier, `Coin landed ${result} — bet ${input.bet}`);
      return { result, multiplier, payout: r.payout, balance: r.balance };
    }),

  hiLo: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), guess: z.enum(["higher", "lower", "same"]) }))
    .mutation(async ({ ctx, input }) => {
      const result = playHiLo(buildDeck(1), input.guess);
      const r = await settle(ctx.user.id, "hilo", input.stake, result.multiplier, `${cardLabel(result.current)} (${result.currentValue}) → ${cardLabel(result.next)} (${result.nextValue}) — ${result.outcome}`);
      return { ...result, payout: r.payout, balance: r.balance };
    }),

  sicBo: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.string().min(1).max(16) }))
    .mutation(async ({ ctx, input }) => {
      const valid = input.bet === "big" || input.bet === "small" || input.bet === "triple" ||
        /^total:(4|5|6|7|8|9|10|11|12|13|14|15|16|17)$/.test(input.bet) ||
        /^triple:[1-6]$/.test(input.bet);
      if (!valid) fail("Invalid Sic Bo bet");
      const roll = rollSicBo();
      const multiplier = sicBoPayout(input.bet, roll.dice, roll.total);
      const r = await settle(ctx.user.id, "sicbo", input.stake, multiplier, `Dice ${roll.dice.join("+")}=${roll.total} — bet ${input.bet}`);
      return { ...roll, multiplier, payout: r.payout, balance: r.balance };
    }),

  limbo: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), target: z.number().min(1.01).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const point = limboPoint();
      const multiplier = limboPayout(input.target, point);
      const r = await settle(ctx.user.id, "limbo", input.stake, multiplier, `Target ${input.target.toFixed(2)}x — point ${point.toFixed(2)}x`);
      return { target: input.target, point, multiplier, payout: r.payout, balance: r.balance };
    }),

  towerClimb: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), floor: z.number().int().min(1).max(8), tile: z.number().int().min(0).max(2) }))
    .mutation(async ({ ctx, input }) => {
      const safe = towerSafeTiles(input.floor);
      const hit = safe.includes(input.tile);
      const multiplier = hit ? towerMultiplier(input.floor) : 0;
      const r = await settle(ctx.user.id, "towers", input.stake, multiplier, hit ? `Reached floor ${input.floor} — ${multiplier.toFixed(2)}x` : `Fell at floor ${input.floor}`);
      return { safeTile: safe[0], hit, floor: input.floor, multiplier, payout: r.payout, balance: r.balance };
    }),

  keno80: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), picks: z.array(z.number().int().min(1).max(80)).min(1).max(10) }))
    .mutation(async ({ ctx, input }) => {
      if (new Set(input.picks).size !== input.picks.length) fail("Picks must be unique");
      const drawn = drawKeno80();
      const { matches, multiplier } = keno80Multiplier(input.picks, drawn);
      const r = await settle(ctx.user.id, "keno80", input.stake, multiplier, `Picks ${input.picks.join(",")} — ${matches} matched (Keno 80)`);
      return { picks: input.picks, drawn, matches, multiplier, payout: r.payout, balance: r.balance };
    }),

  war: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["player", "dealer", "tie"]) }))
    .mutation(async ({ ctx, input }) => {
      const result = playWar(buildDeck(1));
      const multiplier = warPayout(input.bet, result.winner);
      const r = await settle(ctx.user.id, "war", input.stake, multiplier, `You ${cardLabel(result.player)} vs Dealer ${cardLabel(result.dealer)} — ${result.winner}`);
      return { ...result, multiplier, payout: r.payout, balance: r.balance };
    }),

  sevenUpDown: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["up", "down", "seven"]) }))
    .mutation(async ({ ctx, input }) => {
      const roll = rollDice();
      const multiplier = sevenUpDownPayout(input.bet, roll.total);
      const r = await settle(ctx.user.id, "sevenupdown", input.stake, multiplier, `Rolled ${roll.d1}+${roll.d2}=${roll.total} — bet ${input.bet}`);
      return { ...roll, multiplier, payout: r.payout, balance: r.balance };
    }),

  colorWheel: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["red", "black", "green"]) }))
    .mutation(async ({ ctx, input }) => {
      const spin = spinColorWheel();
      const multiplier = colorWheelPayout(input.bet, spin.color);
      const r = await settle(ctx.user.id, "colorwheel", input.stake, multiplier, `Landed ${spin.color} — bet ${input.bet}`);
      return { ...spin, multiplier, payout: r.payout, balance: r.balance };
    }),

  numberRush: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), number: z.number().int().min(1).max(10) }))
    .mutation(async ({ ctx, input }) => {
      const result = numberRushResult();
      const multiplier = numberRushPayout(input.number, result);
      const r = await settle(ctx.user.id, "numberrush", input.stake, multiplier, `Number ${result} — bet ${input.number}`);
      return { result, multiplier, payout: r.payout, balance: r.balance };
    }),

  diceRoll: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["exact", "over35", "under35"]), number: z.number().int().min(1).max(6).optional() }))
    .mutation(async ({ ctx, input }) => {
      if (input.bet === "exact" && !input.number) fail("Pick a number for an exact bet");
      const roll = rollSingleDie();
      const multiplier = input.bet === "exact"
        ? diceExactPayout(input.number!, roll)
        : diceRollPayout(input.bet, roll);
      const r = await settle(ctx.user.id, "diceroll", input.stake, multiplier, `Rolled ${roll} — bet ${input.bet}${input.number ? ` ${input.number}` : ""}`);
      return { roll, multiplier, payout: r.payout, balance: r.balance };
    }),

  fruitSlots: protectedProcedure.input(stakeInput).mutation(async ({ ctx, input }) => {
    const spin = spinFruitSlots();
    const r = await settle(ctx.user.id, "fruitslots", input.stake, spin.multiplier, `Fruit reels ${spin.reels.join(" ")} — ${spin.label}`);
    return { ...spin, payout: r.payout, balance: r.balance };
  }),

  hiLoDice: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), bet: z.enum(["low", "mid", "high"]) }))
    .mutation(async ({ ctx, input }) => {
      const roll = rollSingleDie();
      const multiplier = hiLoDicePayout(input.bet, roll);
      const r = await settle(ctx.user.id, "hilodice", input.stake, multiplier, `Rolled ${roll} — bet ${input.bet}`);
      return { roll, multiplier, payout: r.payout, balance: r.balance };
    }),

  cardMatch: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000), guess: z.enum(["red", "black"]) }))
    .mutation(async ({ ctx, input }) => {
      const result = playCardMatch(buildDeck(1), input.guess);
      const r = await settle(ctx.user.id, "cardmatch", input.stake, result.multiplier, `Drew ${cardLabel(result.card)} (${result.color}) — guessed ${input.guess}`);
      return { ...result, payout: r.payout, balance: r.balance };
    }),

  treasure: protectedProcedure.input(stakeInput).mutation(async ({ ctx, input }) => {
    const outcome = treasureOutcome();
    const r = await settle(ctx.user.id, "treasure", input.stake, outcome.prize, `Treasure hunt — ${outcome.label}`);
    return { ...outcome, multiplier: outcome.prize, payout: r.payout, balance: r.balance };
  }),

  targetShot: protectedProcedure.input(stakeInput).mutation(async ({ ctx, input }) => {
    const shot = targetShot();
    const r = await settle(ctx.user.id, "targetshot", input.stake, shot.multiplier, `Hit ring ${shot.ring}`);
    return { ...shot, payout: r.payout, balance: r.balance };
  }),

  lucky7: protectedProcedure.input(stakeInput).mutation(async ({ ctx, input }) => {
    const play = playLucky7();
    const r = await settle(ctx.user.id, "lucky7", input.stake, play.multiplier, `Digits ${play.digits.join("-")} — ${play.label}`);
    return { ...play, payout: r.payout, balance: r.balance };
  }),
});

export { cardLabel };
