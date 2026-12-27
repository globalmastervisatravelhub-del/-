import { describe, expect, it } from "vitest";
import {
  andarBaharPayout, baccaratSettle, baccaratValue, blackjackSettle, buildDeck, crashMultiplierAt, crashPoint,
  dealerPlay, dicePayout, dragonTigerPayout, drawKeno, handTotal, kenoMultiplier, minesMultiplier,
  placeMines, playAndarBahar, playBaccarat, playDragonTiger, playTeenPatti, plinkoDrop, plinkoMultiplier,
  reactionMultiplier, rollDice, roulettePayout, spinRoulette, spinSlots, spinWheel,
  teenPattiPayout, teenPattiScore, type Card,
} from "./engine";

const C = (rank: string, value: number): Card => ({ rank, suit: "♠", value });

describe("crash", () => {
  it("never goes below 1.00x", () => {
    for (let i = 0; i < 200; i++) expect(crashPoint()).toBeGreaterThanOrEqual(1.0);
  });
  it("derives the displayed multiplier from elapsed server time", () => {
    expect(crashMultiplierAt(-10)).toBe(1);
    expect(crashMultiplierAt(0)).toBe(1);
    expect(crashMultiplierAt(2000)).toBeGreaterThan(crashMultiplierAt(1000));
  });
});

describe("slots", () => {
  it("returns 3 reels and a valid multiplier", () => {
    const s = spinSlots();
    expect(s.reels).toHaveLength(3);
    expect(s.multiplier).toBeGreaterThanOrEqual(0);
  });
});

describe("wheel", () => {
  it("lands on a known segment", () => {
    const w = spinWheel();
    expect(w.index).toBeGreaterThanOrEqual(0);
    expect(w.index).toBeLessThan(12);
  });
});

describe("reaction", () => {
  it("rewards faster reactions", () => {
    expect(reactionMultiplier(150)).toBeGreaterThan(reactionMultiplier(400));
    expect(reactionMultiplier(900)).toBe(1.0);
  });
});

describe("roulette", () => {
  it("spins 0-36", () => {
    for (let i = 0; i < 100; i++) {
      const n = spinRoulette();
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(36);
    }
  });
  it("pays red/black/straight correctly, zero loses even-money bets", () => {
    expect(roulettePayout({ kind: "red" }, 1)).toBe(2);
    expect(roulettePayout({ kind: "red" }, 2)).toBe(0);
    expect(roulettePayout({ kind: "black" }, 2)).toBe(2);
    expect(roulettePayout({ kind: "red" }, 0)).toBe(0);
    expect(roulettePayout({ kind: "number", number: 7 }, 7)).toBe(36);
    expect(roulettePayout({ kind: "dozen", dozen: 2 }, 13)).toBe(3);
    expect(roulettePayout({ kind: "dozen", dozen: 2 }, 12)).toBe(0);
  });
});

describe("blackjack", () => {
  it("counts soft aces", () => {
    expect(handTotal([C("A", 11), C("6", 6)]).total).toBe(17);
    expect(handTotal([C("A", 11), C("6", 6), C("9", 9)]).total).toBe(16);
  });
  it("dealer stands on 17", () => {
    const deck = buildDeck(1);
    const out = dealerPlay([C("10", 10), C("7", 7)], deck);
    expect(out).toHaveLength(2);
  });
  it("pays 3:2 on blackjack and pushes both-blackjack", () => {
    const bj = blackjackSettle([C("A", 11), C("K", 10)], [C("10", 10), C("9", 9)]);
    expect(bj.multiplier).toBe(2.5);
    const push = blackjackSettle([C("A", 11), C("K", 10)], [C("A", 11), C("Q", 10)]);
    expect(push.multiplier).toBe(1);
  });
});

describe("baccarat", () => {
  it("mod-10 values", () => {
    expect(baccaratValue([C("9", 9), C("8", 8)])).toBe(7);
    expect(baccaratValue([C("K", 10), C("9", 9)])).toBe(9);
  });
  it("plays a full hand and settles", () => {
    const r = playBaccarat(buildDeck(8));
    expect(r.player.length).toBeGreaterThanOrEqual(2);
    expect(r.banker.length).toBeGreaterThanOrEqual(2);
    const s = baccaratSettle("tie", [C("9", 9), C("8", 8)], [C("9", 9), C("8", 8)]);
    expect(s.winner).toBe("tie");
    expect(s.multiplier).toBe(9);
  });
});

describe("dice", () => {
  it("rolls 2-12 and 7 pushes under/over", () => {
    for (let i = 0; i < 100; i++) {
      const r = rollDice();
      expect(r.total).toBeGreaterThanOrEqual(2);
      expect(r.total).toBeLessThanOrEqual(12);
    }
    expect(dicePayout("under", 7)).toBe(1);
    expect(dicePayout("over", 7)).toBe(1);
    expect(dicePayout("seven", 7)).toBe(5);
    expect(dicePayout("under", 5)).toBe(2);
  });
});

describe("keno", () => {
  it("draws 10 unique numbers from 1-40", () => {
    const d = drawKeno();
    expect(d).toHaveLength(10);
    expect(new Set(d).size).toBe(10);
    expect(Math.min(...d)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...d)).toBeLessThanOrEqual(40);
  });
  it("pays the paytable", () => {
    expect(kenoMultiplier([1, 2, 3], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).multiplier).toBe(45);
    expect(kenoMultiplier([1], [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]).multiplier).toBe(0);
  });
});

describe("mines", () => {
  it("places unique mines and grows multiplier with safe reveals", () => {
    const mines = placeMines(25, 3);
    expect(mines).toHaveLength(3);
    expect(new Set(mines).size).toBe(3);
    expect(minesMultiplier(25, 3, 0)).toBe(1);
    expect(minesMultiplier(25, 3, 5)).toBeGreaterThan(minesMultiplier(25, 3, 1));
    expect(minesMultiplier(25, 3, 1)).toBeGreaterThan(1);
  });
});

describe("plinko", () => {
  it("drops through 12 rows into a valid bin with edge payouts", () => {
    for (let i = 0; i < 50; i++) {
      const d = plinkoDrop(12);
      expect(d.path).toHaveLength(12);
      expect(d.bin).toBeGreaterThanOrEqual(0);
      expect(d.bin).toBeLessThanOrEqual(12);
    }
    expect(plinkoMultiplier(0, 12)).toBe(16);
    expect(plinkoMultiplier(6, 12)).toBe(0.5);
  });
});

describe("dragon tiger", () => {
  it("plays one card each and pays tie 8:1", () => {
    const r = playDragonTiger(buildDeck(2));
    expect(r.dragonValue).toBeGreaterThanOrEqual(1);
    expect(dragonTigerPayout("tie", "tie")).toBe(9);
    expect(dragonTigerPayout("dragon", "tiger")).toBe(0);
    expect(r.winner).toBe(r.dragonValue === r.tigerValue ? "tie" : r.dragonValue > r.tigerValue ? "dragon" : "tiger");
  });
});

describe("andar bahar", () => {
  it("ends on the first card matching the joker rank", () => {
    const r = playAndarBahar(buildDeck(2));
    const last = r.sequence[r.sequence.length - 1];
    expect(last.card.rank).toBe(r.jokerRank);
    expect(last.side).toBe(r.winner);
    expect(andarBaharPayout("andar", "andar")).toBe(1.9);
    expect(andarBaharPayout("andar", "bahar")).toBe(0);
  });
});

describe("teen patti", () => {
  it("ranks trio above sequence above pair above high card", () => {
    const trio = teenPattiScore([C("A", 11), C("A", 11), C("A", 11)]);
    const pureSeq = teenPattiScore([C("A", 11), C("K", 10), C("Q", 10)]);
    const pair = teenPattiScore([
      { rank: "K", suit: "♠", value: 10 }, { rank: "K", suit: "♥", value: 10 }, { rank: "5", suit: "♦", value: 5 },
    ]);
    const high = teenPattiScore([
      { rank: "A", suit: "♠", value: 11 }, { rank: "9", suit: "♥", value: 9 }, { rank: "5", suit: "♦", value: 5 },
    ]);
    expect(trio.category).toBeGreaterThan(pureSeq.category);
    expect(pair.category).toBeGreaterThan(high.category);
    expect(teenPattiPayout("tie", "tie")).toBe(1);
    expect(teenPattiPayout("player", "dealer")).toBe(0);
    const r = playTeenPatti(buildDeck(2));
    expect(r.player).toHaveLength(3);
    expect(r.dealer).toHaveLength(3);
  });
});
