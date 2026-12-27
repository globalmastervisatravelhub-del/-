import { describe, expect, it } from "vitest";
import { isValidNormalizedTrxId, normalizeTrxId } from "./service";
import { paymentsRouter } from "./router";
import { adminRouter } from "../admin/router";
import type { TrpcContext } from "../_core/context";

describe("TrxID normalization (duplicate detection basis)", () => {
  it("strips spaces and hyphens and upper-cases", () => {
    expect(normalizeTrxId(" 9hx7-k2p4 q1 ")).toBe("9HX7K2P4Q1");
    expect(normalizeTrxId("TEST-DEP 001")).toBe("TESTDEP001");
  });

  it("makes formatted duplicates collide with the stored form", () => {
    expect(normalizeTrxId("test dep-001")).toBe(normalizeTrxId("TESTDEP001"));
  });

  it("accepts 6–32 alphanumerics and rejects anything else", () => {
    expect(isValidNormalizedTrxId("ABC123")).toBe(true);
    expect(isValidNormalizedTrxId("A1B2C3D4E5F6G7H8I9J0KLMNOP")).toBe(true);
    expect(isValidNormalizedTrxId("SHORT")).toBe(false);
    expect(isValidNormalizedTrxId("HAS UNDERSCORE_1")).toBe(false);
    expect(isValidNormalizedTrxId("")).toBe(false);
  });
});

function paymentsCaller(user: TrpcContext["user"]) {
  return paymentsRouter.createCaller({ user } as TrpcContext);
}
function adminCaller(user: TrpcContext["user"]) {
  return adminRouter.createCaller({ user } as TrpcContext);
}

describe("payment authorization", () => {
  it("rejects unauthenticated payment submission", async () => {
    await expect(
      paymentsCaller(null).submit({ type: "DEPOSIT", channel: "BKASH", amountPoints: 500, trxId: "TESTDEP001" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects unauthenticated request listing", async () => {
    await expect(paymentsCaller(null).mine()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects an ordinary player from the admin payment queue", async () => {
    const player = { id: 42, role: "user" } as TrpcContext["user"];
    await expect(adminCaller(player).payments.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(adminCaller(player).payments.audit()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects an ordinary player from approving a request", async () => {
    const player = { id: 42, role: "user" } as TrpcContext["user"];
    await expect(adminCaller(player).payments.review({ id: 1, action: "APPROVE" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("rejects unauthenticated admin review before any DB access", async () => {
    await expect(adminCaller(null).payments.review({ id: 1, action: "REJECT" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
