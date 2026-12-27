import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "../db";
import { blackjackHands, gameRounds, walletLedger, wallets } from "../../drizzle/schema";
import { DEFAULT_ARCADE_SETTINGS, getArcadeSettings, scaleGrossPayout, type ArcadeSettings } from "./settings";

export const STARTING_BALANCE = DEFAULT_ARCADE_SETTINGS.startingBalance;
export const MIN_STAKE = DEFAULT_ARCADE_SETTINGS.minStake;
export const MAX_STAKE = DEFAULT_ARCADE_SETTINGS.maxStake;
export const REFILL_AMOUNT = DEFAULT_ARCADE_SETTINGS.refillAmount;
export const REFILL_THRESHOLD = DEFAULT_ARCADE_SETTINGS.refillThreshold;

export function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function ensureWallet(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
  if (rows.length > 0) return rows[0];
  const settings = await getArcadeSettings();
  // A concurrent first request may create the wallet first; the unique
  // userId constraint then keeps exactly one row (no double grant).
  await db.insert(wallets).values({ userId, balance: settings.startingBalance })
    .onDuplicateKeyUpdate({ set: { userId } });
  const created = await db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
  return created[0];
}

export async function getBalance(userId: number): Promise<number> {
  return (await ensureWallet(userId)).balance;
}

/** Debit stake and return new balance. Throws with a readable message on failure. */
export async function debitStake(userId: number, stake: number, suppliedSettings?: ArcadeSettings): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const settings = suppliedSettings ?? await getArcadeSettings();
  if (!Number.isInteger(stake) || stake < settings.minStake || stake > settings.maxStake) {
    throw new Error(`Stake must be between ${settings.minStake} and ${settings.maxStake} points`);
  }
  await ensureWallet(userId);
  // Atomic relative debit guarded by sufficient balance. The ledger row and
  // cached projection are committed together, so concurrent requests cannot
  // double-spend or create a balance change without an audit entry.
  return db.transaction(async (tx) => {
    const result = await tx.update(wallets)
      .set({ balance: sql`${wallets.balance} - ${stake}` })
      .where(and(eq(wallets.userId, userId), sql`${wallets.balance} >= ${stake}`));
    const header = Array.isArray(result) ? result[0] : result;
    if ((header as { affectedRows?: number } | null)?.affectedRows !== 1) {
      throw new Error("Not enough points — claim a daily refill");
    }
    const rows = await tx.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
    const balance = rows[0]?.balance ?? 0;
    await tx.insert(walletLedger).values({
      userId, entryType: "DEBIT", amountPoints: stake, balanceAfter: balance,
      reference: `stake:${userId}:${Date.now()}`, note: "Virtual game stake",
    });
    return balance;
  });
}

/** Credit payout (may be 0) and return new balance. */
export async function creditPayout(userId: number, payout: number): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await ensureWallet(userId);
  const amount = Math.max(0, Math.floor(payout));
  return db.transaction(async (tx) => {
    if (amount > 0) {
      await tx.update(wallets)
        .set({ balance: sql`${wallets.balance} + ${amount}` })
        .where(eq(wallets.userId, userId));
    }
    const rows = await tx.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
    const balance = rows[0]?.balance ?? 0;
    if (amount > 0) {
      await tx.insert(walletLedger).values({
        userId, entryType: "CREDIT", amountPoints: amount, balanceAfter: balance,
        reference: `payout:${userId}:${Date.now()}`, note: "Virtual game payout",
      });
    }
    return balance;
  });
}

export async function recordRound(
  userId: number,
  game: string,
  stake: number,
  payout: number,
  detail: string,
) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.insert(gameRounds).values({
    userId,
    game,
    stake,
    payout: Math.floor(payout),
    detail: detail.slice(0, 500),
  });
}

/** Settle a full round: debit stake, credit payout, record history. Returns balance. */
export async function settleRound(
  userId: number,
  game: string,
  stake: number,
  payoutMultiplier: number,
  detail: string,
  suppliedSettings?: ArcadeSettings,
  roundKey?: string,
) {
  const settings = suppliedSettings ?? await getArcadeSettings();
  const basePayout = Math.floor(stake * payoutMultiplier);
  const payout = scaleGrossPayout(stake, basePayout, settings.profitFactor);
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  if (!Number.isInteger(stake) || stake < settings.minStake || stake > settings.maxStake) {
    throw new Error(`Stake must be between ${settings.minStake} and ${settings.maxStake} points`);
  }
  await ensureWallet(userId);
  const key = roundKey?.trim().slice(0, 128) || undefined;
  // One transaction: debit + credit + history either all land or none do.
  // A caller that supplies the same roundKey on retry gets the existing result
  // instead of a second debit; the unique DB index also closes the race between
  // two concurrent requests carrying the same key.
  try {
    const balance = await db.transaction(async (tx) => {
    if (key) {
      const existing = await tx.select().from(gameRounds)
        .where(and(eq(gameRounds.userId, userId), eq(gameRounds.roundKey, key))).limit(1);
      if (existing[0]) {
        const current = await tx.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
        return current[0]?.balance ?? 0;
      }
    }
    const debited = await tx.update(wallets)
      .set({ balance: sql`${wallets.balance} - ${stake}` })
      .where(and(eq(wallets.userId, userId), sql`${wallets.balance} >= ${stake}`));
    const dHeader = Array.isArray(debited) ? debited[0] : debited;
    if ((dHeader as { affectedRows?: number } | null)?.affectedRows !== 1) {
      throw new Error("Not enough points — claim a daily refill");
    }
    let next = stake > 0 ? 0 : 0;
    if (payout > 0) {
      await tx.update(wallets)
        .set({ balance: sql`${wallets.balance} + ${payout}` })
        .where(eq(wallets.userId, userId));
    }
    await tx.insert(gameRounds).values({
      userId,
      game,
      stake,
      payout: Math.floor(payout),
      detail: detail.slice(0, 500),
      roundKey: key,
    });
    const rows = await tx.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
    next = rows[0].balance;
    await tx.insert(walletLedger).values({
      userId, entryType: "DEBIT", amountPoints: stake, balanceAfter: next - payout,
      reference: `round:${userId}:${game}:${Date.now()}`, note: `${game} stake`,
    });
    if (payout > 0) {
      await tx.insert(walletLedger).values({
        userId, entryType: "CREDIT", amountPoints: payout, balanceAfter: next,
        reference: `round:${userId}:${game}:${Date.now()}:payout`, note: `${game} payout`,
      });
    }
    return next;
    });
    return { payout, balance };
  } catch (error) {
    // If a concurrent retry won the unique roundKey insert, expose the
    // committed result and current balance rather than charging twice.
    if (key && typeof error === "object" && error !== null &&
      ((error as { code?: unknown }).code === "ER_DUP_ENTRY" || (error as { errno?: unknown }).errno === 1062)) {
      const existing = await db.select().from(gameRounds)
        .where(and(eq(gameRounds.userId, userId), eq(gameRounds.roundKey, key))).limit(1);
      if (existing[0]) return { payout: existing[0].payout, balance: await getBalance(userId) };
    }
    throw error;
  }
}

export async function claimRefill(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const settings = await getArcadeSettings();
  await ensureWallet(userId);
  const today = todayKey();
  // Atomic compare-and-set on (not refilled today AND below threshold):
  // double-clicks/retries can only ever grant the refill once.
  return db.transaction(async (tx) => {
    const result = await tx.update(wallets)
      .set({ balance: sql`${wallets.balance} + ${settings.refillAmount}`, lastRefillDate: today })
      .where(and(
        eq(wallets.userId, userId),
        sql`(${wallets.lastRefillDate} IS NULL OR ${wallets.lastRefillDate} <> ${today})`,
        sql`${wallets.balance} < ${settings.refillThreshold}`,
      ));
    const header = Array.isArray(result) ? result[0] : result;
    if ((header as { affectedRows?: number } | null)?.affectedRows !== 1) {
      const wallet = await ensureWallet(userId);
      if (wallet.lastRefillDate === today) throw new Error("Daily refill already claimed today");
      throw new Error(`Refill is available when your balance drops below ${settings.refillThreshold.toLocaleString()}`);
    }
    const rows = await tx.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
    const balance = rows[0]?.balance ?? 0;
    await tx.insert(walletLedger).values({
      userId, entryType: "BONUS", amountPoints: settings.refillAmount, balanceAfter: balance,
      reference: `refill:${userId}:${today}`, note: "Daily virtual-points refill",
    });
    return { balance, amount: settings.refillAmount };
  });
}

export async function getHistory(userId: number, limit = 30) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db
    .select()
    .from(gameRounds)
    .where(eq(gameRounds.userId, userId))
    .orderBy(desc(gameRounds.id))
    .limit(limit);
}

// ----- Blackjack open-hand persistence (interrupted hand recovery) -----
export type StoredHand = {
  stake: number;
  profitFactor: number;
  playerCards: unknown[];
  dealerCards: unknown[];
  deck: unknown[];
};

export async function saveBlackjackHand(userId: number, hand: StoredHand) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const values = {
    userId,
    stake: hand.stake,
    profitFactor: hand.profitFactor,
    playerCards: JSON.stringify(hand.playerCards),
    dealerCards: JSON.stringify(hand.dealerCards),
    deck: JSON.stringify(hand.deck),
  };
  await db
    .insert(blackjackHands)
    .values(values)
    .onDuplicateKeyUpdate({
      set: {
        stake: values.stake,
        profitFactor: values.profitFactor,
        playerCards: values.playerCards,
        dealerCards: values.dealerCards,
        deck: values.deck,
      },
    });
}

export async function loadBlackjackHand(userId: number): Promise<StoredHand | null> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select().from(blackjackHands).where(eq(blackjackHands.userId, userId)).limit(1);
  if (!rows.length) return null;
  const r = rows[0];
  return {
    stake: r.stake,
    profitFactor: r.profitFactor,
    playerCards: JSON.parse(r.playerCards) as unknown[],
    dealerCards: JSON.parse(r.dealerCards) as unknown[],
    deck: JSON.parse(r.deck) as unknown[],
  };
}

export async function clearBlackjackHand(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.delete(blackjackHands).where(eq(blackjackHands.userId, userId));
}
