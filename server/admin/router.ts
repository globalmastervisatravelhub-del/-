import { adminProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  DEFAULT_ARCADE_SETTINGS,
  arcadeSettingsSchema,
  getArcadeSettingsForAdmin,
  saveArcadeSettings,
} from "../games/settings";
import {
  PaymentError,
  listPaymentRequestsForAdmin,
  listRecentAudit,
  reviewPaymentRequest,
} from "../payments/service";

function mapReviewError(error: unknown): never {
  if (error instanceof PaymentError) {
    throw new TRPCError({
      code: error.code === "CONFLICT" ? "CONFLICT" : error.code === "NOT_FOUND" ? "NOT_FOUND" : "BAD_REQUEST",
      message: error.message,
    });
  }
  throw error;
}

export const adminRouter = router({
  settings: router({
    read: adminProcedure.query(() => getArcadeSettingsForAdmin()),
    save: adminProcedure
      .input(arcadeSettingsSchema)
      .mutation(({ ctx, input }) => saveArcadeSettings(input, ctx.user.id)),
    reset: adminProcedure.mutation(({ ctx }) =>
      saveArcadeSettings(DEFAULT_ARCADE_SETTINGS, ctx.user.id),
    ),
  }),
  payments: router({
    list: adminProcedure
      .input(z.object({ status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional() }).optional())
      .query(async ({ input }) => {
        const rows = await listPaymentRequestsForAdmin(input?.status ?? null, 100);
        return rows.map((r) => ({
          id: r.id,
          userId: r.userId,
          type: r.type,
          channel: r.channel,
          amountPoints: r.amountPoints,
          trxId: r.trxId,
          note: r.note ?? null,
          status: r.status,
          reviewedBy: r.reviewedBy ?? null,
          reviewedAt: r.reviewedAt ?? null,
          reviewNote: r.reviewNote ?? null,
          createdAt: r.createdAt,
        }));
      }),
    review: adminProcedure
      .input(z.object({
        id: z.number().int().positive(),
        action: z.enum(["APPROVE", "REJECT"]),
        note: z.string().trim().max(200).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        try {
          return await reviewPaymentRequest(input.id, ctx.user.id, input.action, input.note ?? null);
        } catch (error) {
          mapReviewError(error);
        }
      }),
    audit: adminProcedure.query(async () => {
      const rows = await listRecentAudit(50);
      return rows.map((a) => ({
        id: a.id,
        paymentRequestId: a.paymentRequestId,
        actorUserId: a.actorUserId,
        action: a.action,
        trxId: a.trxId,
        amountPoints: a.amountPoints,
        note: a.note ?? null,
        createdAt: a.createdAt,
      }));
    }),
  }),
});
