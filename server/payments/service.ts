import { and, desc, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { paymentAuditLog, paymentLedger, paymentRequests, walletLedger, wallets } from "../../drizzle/schema";
import { getArcadeSettings } from "../games/settings";

/**
 * Manual TrxID deposit/withdraw REQUEST workflow.
 *
 * Boundaries (deliberate):
 * - Points stay virtual. This service only records a manual review request;
 *   no money is collected or paid out by the app, and no payment provider,
 *   personal number, PIN/OTP or document data is stored anywhere.
 * - Deposits change a wallet only on approval; withdrawals reserve virtual
 *   points at submission and either complete or reverse that hold on review.
 * - Approval/rejection is an atomic compare-and-set on status='PENDING'
 *   inside one DB transaction together with the wallet/payment ledger and
 *   audit row, so double-review cannot double-apply.
 */

export type PaymentType = "DEPOSIT" | "WITHDRAW";
export type PaymentStatus = "PENDING" | "APPROVED" | "REJECTED";
export type PaymentChannel = "BKASH" | "NAGAD" | "ROCKET" | "BANK" | "CARD" | "OTHER";

export const PAYMENT_CHANNELS: PaymentChannel[] = ["BKASH", "NAGAD", "ROCKET", "BANK", "CARD", "OTHER"];

/** Canonical form used for storage + the unique constraint: no spaces/hyphens, upper-case. */
export function normalizeTrxId(raw: string): string {
  return raw.trim().replace(/[\s-]/g, "").toUpperCase();
}

export function isValidNormalizedTrxId(value: string): boolean {
  return /^[A-Z0-9]{6,32}$/.test(value);
}

export class PaymentError extends Error {
  code: "BAD_REQUEST" | "CONFLICT" | "NOT_FOUND" | "INSUFFICIENT_BALANCE";
  constructor(code: PaymentError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

function affectedRows(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result;
  const n = (header as { affectedRows?: unknown } | null)?.affectedRows;
  return typeof n === "number" ? n : 0;
}

function isDuplicateEntry(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const c = current as { code?: unknown; errno?: unknown; cause?: unknown };
    if (c.code === "ER_DUP_ENTRY" || c.errno === 1062) return true;
    current = c.cause;
  }
  return false;
}

export type SubmitPaymentInput = {
  type: PaymentType;
  channel: PaymentChannel;
  amountPoints: number;
  trxId: string;
  note?: string | null;
};

export async function submitPaymentRequest(userId: number, input: SubmitPaymentInput) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const trxId = normalizeTrxId(input.trxId);
  if (!isValidNormalizedTrxId(trxId)) {
    throw new PaymentError("BAD_REQUEST", "Reference must be 6–32 letters/numbers (the TrxID from your payment receipt).");
  }
  if (!Number.isInteger(input.amountPoints) || input.amountPoints < 10 || input.amountPoints > 1_000_000) {
    throw new PaymentError("BAD_REQUEST", "Amount must be a whole number between 10 and 1,000,000 points.");
  }
  if (!PAYMENT_CHANNELS.includes(input.channel)) {
    throw new PaymentError("BAD_REQUEST", "Unsupported channel.");
  }
  try {
    return await db.transaction(async (tx) => {
      const [result] = await tx.insert(paymentRequests).values({
        userId,
        type: input.type,
        channel: input.channel,
        amountPoints: input.amountPoints,
        trxId,
        note: input.note ? input.note.trim().slice(0, 200) || null : null,
        fundsLocked: input.type === "WITHDRAW" ? 1 : 0,
        status: "PENDING",
      });
      const id = (result as { insertId?: number }).insertId ?? null;
      if (input.type === "WITHDRAW") {
        const updated = await tx.update(wallets)
          .set({ balance: sql`${wallets.balance} - ${input.amountPoints}` })
          .where(and(eq(wallets.userId, userId), sql`${wallets.balance} >= ${input.amountPoints}`));
        if (affectedRows(updated) !== 1) {
          throw new PaymentError("INSUFFICIENT_BALANCE", "Not enough virtual points to place this cash-out hold.");
        }
        const rows = await tx.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
        await tx.insert(walletLedger).values({
          userId, entryType: "LOCK", amountPoints: input.amountPoints,
          balanceAfter: rows[0]?.balance ?? 0, reference: trxId, note: "Cash-out hold pending owner review",
        });
      }
      return { id, trxId, status: "PENDING" as const, fundsLocked: input.type === "WITHDRAW" };
    });
  } catch (error) {
    if (isDuplicateEntry(error)) {
      throw new PaymentError("CONFLICT", "This TrxID/reference has already been submitted. Duplicate references are blocked.");
    }
    throw error;
  }
}

export async function listMyPaymentRequests(userId: number, limit = 30) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select().from(paymentRequests).where(eq(paymentRequests.userId, userId)).orderBy(desc(paymentRequests.id)).limit(limit);
}

export async function listMyLedger(userId: number, limit = 30) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select().from(paymentLedger).where(eq(paymentLedger.userId, userId)).orderBy(desc(paymentLedger.id)).limit(limit);
}

export async function listPaymentRequestsForAdmin(status?: PaymentStatus | null, limit = 100) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const base = db.select().from(paymentRequests);
  const rows = status
    ? await base.where(eq(paymentRequests.status, status)).orderBy(desc(paymentRequests.id)).limit(limit)
    : await base.orderBy(desc(paymentRequests.id)).limit(limit);
  return rows;
}

export async function listRecentAudit(limit = 50) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select().from(paymentAuditLog).orderBy(desc(paymentAuditLog.id)).limit(limit);
}

export async function reviewPaymentRequest(
  requestId: number,
  adminUserId: number,
  action: "APPROVE" | "REJECT",
  note?: string | null,
) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const settings = await getArcadeSettings();
  const cleanNote = note ? note.trim().slice(0, 200) || null : null;

  return db.transaction(async (tx) => {
    const rows = await tx.select().from(paymentRequests).where(eq(paymentRequests.id, requestId)).limit(1);
    const request = rows[0];
    if (!request) throw new PaymentError("NOT_FOUND", "Payment request not found.");
    if (request.status !== "PENDING") {
      throw new PaymentError("CONFLICT", `This request is already ${request.status} and cannot be processed again.`);
    }

    const nextStatus: PaymentStatus = action === "APPROVE" ? "APPROVED" : "REJECTED";
    // Atomic compare-and-set: only one reviewer (or one retry) can win.
    const claimed = await tx
      .update(paymentRequests)
      .set({ status: nextStatus, fundsLocked: 0, reviewedBy: adminUserId, reviewedAt: new Date(), reviewNote: cleanNote })
      .where(and(eq(paymentRequests.id, requestId), eq(paymentRequests.status, "PENDING")));
    if (affectedRows(claimed) !== 1) {
      throw new PaymentError("CONFLICT", "This request was already processed by another review. Refresh and try again.");
    }

    let balanceAfter: number | null = null;

    if (action === "APPROVE") {
      // Ensure the wallet exists inside the same transaction.
      const walletRows = await tx.select().from(wallets).where(eq(wallets.userId, request.userId)).limit(1);
      let wallet = walletRows[0];
      if (!wallet) {
        await tx.insert(wallets).values({ userId: request.userId, balance: settings.startingBalance });
        const created = await tx.select().from(wallets).where(eq(wallets.userId, request.userId)).limit(1);
        wallet = created[0];
      }
      if (!wallet) throw new Error("Wallet could not be prepared for this request.");

      if (request.type === "DEPOSIT") {
        const updated = await tx
          .update(wallets)
          .set({ balance: sql`${wallets.balance} + ${request.amountPoints}` })
          .where(eq(wallets.id, wallet.id));
        if (affectedRows(updated) !== 1) throw new Error("Wallet update failed while approving deposit.");
        balanceAfter = wallet.balance + request.amountPoints;
        await tx.insert(walletLedger).values({
          userId: request.userId, entryType: "CREDIT", amountPoints: request.amountPoints,
          balanceAfter, reference: request.trxId, note: "Approved manual review credit",
        });
      } else {
        if (!request.fundsLocked) {
          const updated = await tx
            .update(wallets)
            .set({ balance: sql`${wallets.balance} - ${request.amountPoints}` })
            .where(and(eq(wallets.id, wallet.id), sql`${wallets.balance} >= ${request.amountPoints}`));
          if (affectedRows(updated) !== 1) {
            throw new PaymentError("INSUFFICIENT_BALANCE", "The player no longer has enough points for this withdrawal. Reject the request instead.");
          }
          balanceAfter = wallet.balance - request.amountPoints;
          await tx.insert(walletLedger).values({
            userId: request.userId, entryType: "DEBIT", amountPoints: request.amountPoints,
            balanceAfter, reference: request.trxId, note: "Approved legacy withdrawal debit",
          });
        } else {
          // The points were already removed and recorded as LOCK at submission.
          balanceAfter = wallet.balance;
        }
      }

      await tx.insert(paymentLedger).values({
        userId: request.userId,
        paymentRequestId: request.id,
        entryType: request.type === "DEPOSIT" ? "CREDIT" : "DEBIT",
        amountPoints: request.amountPoints,
        balanceAfter: balanceAfter ?? wallet.balance,
        trxId: request.trxId,
      });
    } else if (request.type === "WITHDRAW" && request.fundsLocked) {
      const updated = await tx
        .update(wallets)
        .set({ balance: sql`${wallets.balance} + ${request.amountPoints}` })
        .where(eq(wallets.userId, request.userId));
      if (affectedRows(updated) !== 1) throw new Error("Wallet update failed while reversing the cash-out hold.");
      const restored = await tx.select().from(wallets).where(eq(wallets.userId, request.userId)).limit(1);
      await tx.insert(walletLedger).values({
        userId: request.userId, entryType: "UNLOCK", amountPoints: request.amountPoints,
        balanceAfter: restored[0]?.balance ?? 0, reference: request.trxId, note: "Rejected cash-out hold reversed",
      });
      balanceAfter = restored[0]?.balance ?? 0;
    }

    await tx.insert(paymentAuditLog).values({
      paymentRequestId: request.id,
      actorUserId: adminUserId,
      action: action === "APPROVE" ? "PAYMENT_APPROVED" : "PAYMENT_REJECTED",
      trxId: request.trxId,
      amountPoints: request.amountPoints,
      note: cleanNote,
    });

    return {
      id: request.id,
      status: nextStatus,
      type: request.type,
      amountPoints: request.amountPoints,
      trxId: request.trxId,
      balanceAfter,
    };
  });
}
