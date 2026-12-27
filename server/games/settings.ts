import { eq } from "drizzle-orm";
import { z } from "zod";
import { arcadeSettings } from "../../drizzle/schema";
import { getDb } from "../db";

export const arcadeSettingsSchema = z.object({
  startingBalance: z.number().int().min(100).max(100_000),
  minStake: z.number().int().min(1).max(1_000),
  maxStake: z.number().int().min(10).max(10_000),
  refillAmount: z.number().int().min(50).max(10_000),
  refillThreshold: z.number().int().min(1).max(10_000),
  fishingSessionSeconds: z.number().int().min(15).max(90),
  animationSpeed: z.number().min(0.5).max(1.5),
  profitFactor: z.number().min(0.5).max(1.5),
}).strict().superRefine((value, ctx) => {
  if (value.maxStake < value.minStake) {
    ctx.addIssue({ code: "custom", path: ["maxStake"], message: "Maximum stake must be at least the minimum stake." });
  }
});

export type ArcadeSettings = z.infer<typeof arcadeSettingsSchema>;

export const DEFAULT_ARCADE_SETTINGS: ArcadeSettings = {
  startingBalance: 1000,
  minStake: 10,
  maxStake: 10_000,
  refillAmount: 500,
  refillThreshold: 500,
  fishingSessionSeconds: 30,
  animationSpeed: 1,
  profitFactor: 1,
};

export async function getArcadeSettings(): Promise<ArcadeSettings> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select().from(arcadeSettings).where(eq(arcadeSettings.id, 1)).limit(1);
  if (!rows.length) return DEFAULT_ARCADE_SETTINGS;

  try {
    const parsed = arcadeSettingsSchema.safeParse(JSON.parse(rows[0].settingsJson));
    return parsed.success ? parsed.data : DEFAULT_ARCADE_SETTINGS;
  } catch {
    return DEFAULT_ARCADE_SETTINGS;
  }
}

export async function getArcadeSettingsForAdmin() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select().from(arcadeSettings).where(eq(arcadeSettings.id, 1)).limit(1);
  if (!rows.length) return { settings: DEFAULT_ARCADE_SETTINGS, updatedAt: null, updatedBy: null };
  return {
    settings: await getArcadeSettings(),
    updatedAt: rows[0].updatedAt,
    updatedBy: rows[0].updatedBy,
  };
}

export async function saveArcadeSettings(input: unknown, updatedBy: number) {
  const settings = arcadeSettingsSchema.parse(input);
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.insert(arcadeSettings).values({
    id: 1,
    settingsJson: JSON.stringify(settings),
    updatedBy,
  }).onDuplicateKeyUpdate({
    set: {
      settingsJson: JSON.stringify(settings),
      updatedBy,
    },
  });
  return getArcadeSettingsForAdmin();
}

/** Scale positive profit only; losses, stake refunds, and pushes remain unchanged. */
export function scaleGrossPayout(stake: number, grossPayout: number, factor: number): number {
  const safePayout = Math.max(0, Math.floor(grossPayout));
  if (safePayout <= stake) return safePayout;
  return stake + Math.round((safePayout - stake) * factor);
}

/** Fishing prizes are point awards rather than a return-of-stake multiplier. */
export function scaleDirectPrize(amount: number, factor: number): number {
  if (amount <= 0) return 0;
  return Math.max(1, Math.round(amount * factor));
}
