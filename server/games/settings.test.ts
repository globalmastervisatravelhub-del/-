import { describe, expect, it } from "vitest";
import { DEFAULT_ARCADE_SETTINGS, arcadeSettingsSchema, scaleDirectPrize, scaleGrossPayout } from "./settings";

describe("arcade settings", () => {
  it("accepts the safe defaults", () => {
    expect(arcadeSettingsSchema.parse(DEFAULT_ARCADE_SETTINGS)).toEqual(DEFAULT_ARCADE_SETTINGS);
  });

  it("rejects values outside explicit bounds and an inverted stake range", () => {
    expect(arcadeSettingsSchema.safeParse({ ...DEFAULT_ARCADE_SETTINGS, minStake: 0 }).success).toBe(false);
    expect(arcadeSettingsSchema.safeParse({ ...DEFAULT_ARCADE_SETTINGS, fishingSessionSeconds: 120 }).success).toBe(false);
    expect(arcadeSettingsSchema.safeParse({ ...DEFAULT_ARCADE_SETTINGS, animationSpeed: 2 }).success).toBe(false);
    expect(arcadeSettingsSchema.safeParse({ ...DEFAULT_ARCADE_SETTINGS, minStake: 800, maxStake: 700 }).success).toBe(false);
  });
});

describe("published profit factor", () => {
  it("scales only positive profit while preserving losses and stake refunds", () => {
    expect(scaleGrossPayout(100, 200, 0.5)).toBe(150);
    expect(scaleGrossPayout(100, 200, 1)).toBe(200);
    expect(scaleGrossPayout(100, 0, 1.5)).toBe(0);
    expect(scaleGrossPayout(100, 100, 0.5)).toBe(100);
    expect(scaleGrossPayout(100, 50, 1.5)).toBe(50);
  });

  it("scales direct virtual prizes and keeps zero rewards at zero", () => {
    expect(scaleDirectPrize(100, 0.5)).toBe(50);
    expect(scaleDirectPrize(100, 1.5)).toBe(150);
    expect(scaleDirectPrize(0, 1.5)).toBe(0);
  });
});
