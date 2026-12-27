import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { sdk, type AuthenticatedUser } from "./sdk";
import { getBetterAuthSession } from "./auth";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: AuthenticatedUser | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: AuthenticatedUser | null = null;

  try {
    user = await getBetterAuthSession(opts.req);
  } catch (error) {
    // Better Auth is the supported credential session. Keep the legacy OAuth
    // path available for existing users while deployments migrate sessions.
    try {
      user = await sdk.authenticateRequest(opts.req);
    } catch {
      // Authentication is optional for public procedures.
      user = null;
    }
  }

  if (user?.status === "suspended") user = null;

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
