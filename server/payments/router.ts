import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import {
  PaymentError,
  listMyLedger,
  listMyPaymentRequests,
  submitPaymentRequest,
} from "./service";

const submitSchema = z.object({
  type: z.enum(["DEPOSIT", "WITHDRAW"]),
  channel: z.enum(["BKASH", "NAGAD", "ROCKET", "BANK", "CARD", "OTHER"]),
  amountPoints: z.number().int().min(10).max(1_000_000),
  trxId: z.string().trim().min(6).max(40),
  // Optional free-text only. Players must never enter a PIN/OTP here; the UI says so.
  note: z.string().trim().max(200).optional(),
});

function mapPaymentError(error: unknown): never {
  if (error instanceof PaymentError) {
    const code =
      error.code === "CONFLICT" ? "CONFLICT" :
      error.code === "NOT_FOUND" ? "NOT_FOUND" :
      error.code === "INSUFFICIENT_BALANCE" ? "BAD_REQUEST" : "BAD_REQUEST";
    throw new TRPCError({ code, message: error.message });
  }
  throw error;
}

export const paymentsRouter = router({
  submit: protectedProcedure.input(submitSchema).mutation(async ({ ctx, input }) => {
    try {
      const created = await submitPaymentRequest(ctx.user.id, {
        type: input.type,
        channel: input.channel,
        amountPoints: input.amountPoints,
        trxId: input.trxId,
        note: input.note ?? null,
      });
      return { ...created, message: "Request submitted. It stays PENDING until the owner reviews it — your balance does not change yet." };
    } catch (error) {
      mapPaymentError(error);
    }
  }),

  mine: protectedProcedure.query(async ({ ctx }) => {
    const requests = await listMyPaymentRequests(ctx.user.id, 30);
    return requests.map((r) => ({
      id: r.id,
      type: r.type,
      channel: r.channel,
      amountPoints: r.amountPoints,
      trxId: r.trxId,
      status: r.status,
      reviewNote: r.reviewNote ?? null,
      createdAt: r.createdAt,
      reviewedAt: r.reviewedAt ?? null,
    }));
  }),

  ledger: protectedProcedure.query(async ({ ctx }) => {
    const entries = await listMyLedger(ctx.user.id, 30);
    return entries.map((e) => ({
      id: e.id,
      paymentRequestId: e.paymentRequestId,
      entryType: e.entryType,
      amountPoints: e.amountPoints,
      balanceAfter: e.balanceAfter,
      trxId: e.trxId,
      createdAt: e.createdAt,
    }));
  }),
});

export { mapPaymentError };
