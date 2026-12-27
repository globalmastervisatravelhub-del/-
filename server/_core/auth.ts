import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { username } from "better-auth/plugins";
import { and, eq } from "drizzle-orm";
import {
  adminIdentityBindings,
  authAccount,
  authRateLimit,
  authSession,
  authUser,
  authVerification,
} from "../../drizzle/schema";
import {
  clearLoginControl,
  getDb,
  getLoginControl,
  recordFailedLogin,
  syncBetterAuthUser,
} from "../db";
import { ENV } from "./env";

const CREDENTIAL_SIGN_IN_PATHS = new Set(["/sign-in/email", "/sign-in/username"]);

function normalizeIdentifier(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function getCredentialIdentifier(ctx: { path?: string; body?: unknown }): string {
  const body = ctx.body && typeof ctx.body === "object" ? ctx.body as Record<string, unknown> : {};
  const candidate = ctx.path === "/sign-in/username" ? body.username : body.email;
  return normalizeIdentifier(candidate);
}

function isFailedAuthResponse(value: unknown): boolean {
  return value instanceof APIError || Boolean(value && typeof value === "object" && "error" in value);
}

async function ownerBindingMatches(email: string, usernameValue: string): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  const rows = await db.select({ id: adminIdentityBindings.id })
    .from(adminIdentityBindings)
    .where(and(
      eq(adminIdentityBindings.email, email),
      eq(adminIdentityBindings.username, usernameValue),
      eq(adminIdentityBindings.role, "ADMIN"),
    ))
    .limit(1);
  return rows.length > 0;
}

let authPromise: Promise<any> | null = null;

export async function getAuth() {
  if (!authPromise) {
    authPromise = (async () => {
      const db = await getDb();
      if (!db) throw new Error("Database is required for Better Auth");
      const secret = ENV.betterAuthSecret;
      if (secret.length < 32) {
        throw new Error("BETTER_AUTH_SECRET must be at least 32 characters");
      }
      return betterAuth({
        appName: "Ayan Play",
        baseURL: ENV.betterAuthUrl || undefined,
        secret,
        database: drizzleAdapter(db, {
          provider: "mysql",
          schema: {
            user: authUser,
            session: authSession,
            account: authAccount,
            verification: authVerification,
            rateLimit: authRateLimit,
          },
        }),
        emailAndPassword: {
          enabled: true,
          minPasswordLength: 10,
          maxPasswordLength: 128,
        },
        user: {
          additionalFields: {
            role: {
              type: "string",
              required: false,
              defaultValue: "USER",
              input: false,
            },
          },
        },
        rateLimit: {
          enabled: true,
          storage: "database",
          window: 10,
          max: 100,
          customRules: {
            "/sign-in/email": { window: 60, max: 5 },
            "/sign-in/username": { window: 60, max: 5 },
            "/sign-up/email": { window: 60, max: 3 },
          },
        },
        advanced: {
          useSecureCookies: true,
          defaultCookieAttributes: {
            httpOnly: true,
            secure: true,
            sameSite: "none",
          },
          cookiePrefix: "ayanplay",
        },
        databaseHooks: {
          user: {
            create: {
              before: async (user) => {
                const email = normalizeIdentifier(user.email);
                const usernameValue = normalizeIdentifier((user as Record<string, unknown>).username);
                if (email && usernameValue && await ownerBindingMatches(email, usernameValue)) {
                  return { data: { ...user, role: "ADMIN" } };
                }
                return { data: { ...user, role: "USER" } };
              },
            },
          },
        },
        hooks: {
          before: createAuthMiddleware(async (ctx) => {
            if (!CREDENTIAL_SIGN_IN_PATHS.has(ctx.path)) return;
            const identifier = getCredentialIdentifier(ctx as any);
            if (!identifier) return;
            const control = await getLoginControl(identifier);
            if (control?.lockedUntil && control.lockedUntil.getTime() > Date.now()) {
              throw new APIError("TOO_MANY_REQUESTS", {
                message: "Too many failed sign-in attempts. Try again later.",
              });
            }
          }),
          after: createAuthMiddleware(async (ctx) => {
            try {
              if (!CREDENTIAL_SIGN_IN_PATHS.has(ctx.path)) return;
              const identifier = getCredentialIdentifier(ctx as any);
              if (!identifier) return;
              if (isFailedAuthResponse((ctx.context as any)?.returned)) {
                await recordFailedLogin(identifier);
              } else {
                await clearLoginControl(identifier);
              }
            } catch {
              // Never break the auth response because of lockout bookkeeping.
            }
          }),
        },
        plugins: [username({ immutableUsername: true })],
      });
    })();
  }
  return authPromise;
}

export async function getBetterAuthSession(req: { headers: Record<string, string | string[] | undefined> }) {
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session?.user) return null;
  const appUser = await syncBetterAuthUser({
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: typeof (session.user as any).role === "string" ? (session.user as any).role : null,
  });
  if (!appUser || appUser.status === "suspended") return null;
  return appUser;
}

export { toNodeHandler };
