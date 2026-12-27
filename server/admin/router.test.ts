import { describe, expect, it } from "vitest";
import { adminRouter } from "./router";
import type { TrpcContext } from "../_core/context";

function caller(user: TrpcContext["user"]) {
  const context = { user } as TrpcContext;
  return adminRouter.createCaller(context);
}

describe("owner admin settings authorization", () => {
  it("rejects an unauthenticated caller before reading settings", async () => {
    await expect(caller(null).settings.read()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects an ordinary signed-in player before reading settings", async () => {
    const player = { id: 42, role: "user" } as TrpcContext["user"];
    await expect(caller(player).settings.read()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
