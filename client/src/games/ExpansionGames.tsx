import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { toast } from "sonner";
import { HandRow, ResultBanner, StakeBar, type DisplayCard } from "./shared";
import { playClick, playLose, playWin, vibrate } from "@/lib/sound";

type Props = { balance: number; onBalance: (n: number) => void };

function settleFeedback(payout: number, stake: number) {
  if (payout > stake) { playWin(); vibrate(120); }
  else if (payout > 0) playClick();
  else { playLose(); vibrate(60); }
}

function BetChips<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string; sub?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className={`grid gap-2`} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={`rounded-xl px-2 py-2.5 text-sm font-bold transition ${value === o.value ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-100 hover:bg-white/20"}`}>
          {o.label}{o.sub && <span className="block text-[10px] opacity-70">{o.sub}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------- Coin Flip ----------------
export function CoinFlipGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [bet, setBet] = useState<"heads" | "tails">("heads");
  const [flipping, setFlipping] = useState(false);
  const [face, setFace] = useState<"heads" | "tails" | null>(null);
  const [result, setResult] = useState<{ payout: number } | null>(null);
  const mut = trpc.games.coinFlip.useMutation();
  const play = async () => {
    setFlipping(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, bet });
      await new Promise((res) => setTimeout(res, 650));
      setFace(r.result); setResult({ payout: r.payout }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setFlipping(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex h-48 flex-col items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-amber-900/50 to-slate-950">
        <div className={`text-7xl ${flipping ? "animate-spin" : ""}`}>{face === "tails" ? "🪙" : "🪙"}</div>
        <p className="mt-2 text-sm text-slate-300">{flipping ? "Flipping…" : face ? `Landed: ${face.toUpperCase()}` : "Heads or tails — call it!"}</p>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 Correct call — +${result.payout} points!` : "😢 Wrong side — try again"}</ResultBanner>}
      <BetChips options={[{ value: "heads", label: "Heads", sub: "1.95x" }, { value: "tails", label: "Tails", sub: "1.95x" }]} value={bet} onChange={setBet} />
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={flipping} />
      <Button onClick={play} disabled={flipping} className="h-14 w-full rounded-2xl bg-amber-400 text-lg font-black text-slate-950 hover:bg-amber-300 disabled:opacity-60">🪙 Flip Coin</Button>
    </div>
  );
}

// ---------------- Hi-Lo (cards) ----------------
export function HiLoGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [guess, setGuess] = useState<"higher" | "lower" | "same">("higher");
  const [cards, setCards] = useState<DisplayCard[]>([]);
  const [result, setResult] = useState<{ payout: number; outcome: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.hiLo.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, guess });
      setCards([r.current, r.next]); setResult({ payout: r.payout, outcome: r.outcome }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-violet-900/60 to-slate-950 p-4 text-center">
        {cards.length ? <HandRow label="Current → Next" cards={cards} /> : <p className="py-8 text-sm text-slate-400">Will the next card be higher, lower, or the same rank?</p>}
        <p className="mt-2 text-xs text-slate-400">Ace is low (1) · face cards are 10 · Same pays 9x</p>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${result.outcome.toUpperCase()} — +${result.payout} points!` : `😢 It went ${result.outcome} — try again`}</ResultBanner>}
      <BetChips options={[{ value: "higher", label: "Higher ↑", sub: "1.95x" }, { value: "same", label: "Same =", sub: "9x" }, { value: "lower", label: "Lower ↓", sub: "1.95x" }]} value={guess} onChange={setGuess} />
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-violet-500 text-lg font-black text-white hover:bg-violet-400 disabled:opacity-60">🃏 Deal Next Card</Button>
    </div>
  );
}

// ---------------- Sic Bo ----------------
export function SicBoGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [bet, setBet] = useState("big");
  const [dice, setDice] = useState<number[]>([]);
  const [result, setResult] = useState<{ payout: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.sicBo.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, bet });
      setDice(r.dice); setResult({ payout: r.payout, total: r.total }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  const totals = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-rose-900/60 to-slate-950 p-4 text-center">
        <div className="flex justify-center gap-2 text-5xl">{dice.length ? dice.map((d, i) => <span key={i} aria-label={`Die ${d}`}>{"⚀⚁⚂⚃⚄⚅"[d - 1]}</span>) : <span className="text-3xl text-slate-500">🎲 🎲 🎲</span>}</div>
        <p className="mt-2 text-xs text-slate-400">Big = 11–17 · Small = 4–10 (triples lose) · Exact total pays 8x · Triple pays 180x</p>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 Total ${result.total} — +${result.payout} points!` : `Total ${result.total} — no win`}</ResultBanner>}
      <div className="grid grid-cols-3 gap-2">
        <button type="button" onClick={() => setBet("small")} className={`rounded-xl px-2 py-2.5 text-sm font-bold ${bet === "small" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-white hover:bg-white/20"}`}>Small<span className="block text-[10px] opacity-70">4–10 · 2x</span></button>
        <button type="button" onClick={() => setBet("triple")} className={`rounded-xl px-2 py-2.5 text-sm font-bold ${bet === "triple" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-white hover:bg-white/20"}`}>Any Triple<span className="block text-[10px] opacity-70">180x</span></button>
        <button type="button" onClick={() => setBet("big")} className={`rounded-xl px-2 py-2.5 text-sm font-bold ${bet === "big" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-white hover:bg-white/20"}`}>Big<span className="block text-[10px] opacity-70">11–17 · 2x</span></button>
      </div>
      <label className="grid gap-1.5 text-xs font-bold text-slate-300">
        Exact total (optional alternative bet)
        <select value={bet.startsWith("total:") ? bet : ""} onChange={(e) => { if (e.target.value) setBet(e.target.value); }}
          className="h-11 rounded-xl border border-white/15 bg-slate-950 px-3 text-sm font-semibold text-white outline-none focus:border-amber-300">
          <option value="">— use Big / Small / Triple above —</option>
          {totals.map((t) => <option key={t} value={`total:${t}`}>Total {t} — pays 8x</option>)}
          {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={`triple:${n}`}>Triple {n} — pays 180x</option>)}
        </select>
      </label>
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-rose-500 text-lg font-black text-white hover:bg-rose-400 disabled:opacity-60">🎲 Roll Sic Bo</Button>
    </div>
  );
}

// ---------------- Limbo ----------------
export function LimboGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [target, setTarget] = useState("2.00");
  const [result, setResult] = useState<{ point: number; payout: number; target: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.limbo.useMutation();
  const targetNum = Number(target);
  const valid = Number.isFinite(targetNum) && targetNum >= 1.01 && targetNum <= 100;
  const play = async () => {
    if (!valid) { toast.error("Target must be between 1.01x and 100x"); return; }
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, target: targetNum });
      setResult({ point: r.point, payout: r.payout, target: r.target }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex h-44 flex-col items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-cyan-900/60 to-slate-950">
        <div className="text-5xl font-black tabular-nums text-cyan-300">{result ? `${result.point.toFixed(2)}x` : "—"}</div>
        <p className="mt-1 text-sm text-slate-400">{result ? (result.payout > stake ? `Cleared your ${result.target.toFixed(2)}x target!` : `Missed your ${result.target.toFixed(2)}x target`) : "Pick a target — the point must land at or above it."}</p>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 Point ${result.point.toFixed(2)}x — +${result.payout} points!` : "😢 Below target — try again"}</ResultBanner>}
      <label className="grid gap-1.5 text-xs font-bold text-slate-300">
        Target multiplier
        <input type="number" inputMode="decimal" step="0.01" min="1.01" max="100" value={target} onChange={(e) => setTarget(e.target.value)}
          className="h-11 rounded-xl border border-white/15 bg-slate-950 px-3 text-sm font-semibold tabular-nums text-white outline-none focus:border-cyan-300" />
      </label>
      <div className="grid grid-cols-4 gap-2">
        {["1.50", "2.00", "5.00", "10.00"].map((v) => (
          <button key={v} type="button" onClick={() => setTarget(v)} className={`rounded-full px-2 py-1.5 text-xs font-bold ${target === v ? "bg-cyan-400 text-slate-950" : "bg-white/10 text-slate-100 hover:bg-white/20"}`}>{v}x</button>
        ))}
      </div>
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy || !valid} className="h-14 w-full rounded-2xl bg-cyan-500 text-lg font-black text-white hover:bg-cyan-400 disabled:opacity-60">🎯 Play Limbo</Button>
    </div>
  );
}

// ---------------- Towers ----------------
export function TowersGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [floor, setFloor] = useState(1);
  const [tile, setTile] = useState(0);
  const [safeTile, setSafeTile] = useState<number | null>(null);
  const [result, setResult] = useState<{ hit: boolean; payout: number; multiplier: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.towerClimb.useMutation();
  const play = async () => {
    setBusy(true); setResult(null); setSafeTile(null);
    try {
      const r = await mut.mutateAsync({ stake, floor, tile });
      setSafeTile(r.safeTile); setResult({ hit: r.hit, payout: r.payout, multiplier: r.multiplier }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-indigo-900/70 to-slate-950 p-4">
        <p className="mb-2 text-center text-xs text-slate-400">One of the 3 tiles is safe each floor. Higher floor = bigger multiplier.</p>
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((t) => (
            <button key={t} type="button" disabled={busy} onClick={() => setTile(t)}
              className={`flex h-16 items-center justify-center rounded-2xl text-2xl font-black transition ${safeTile !== null && t === safeTile ? "bg-emerald-500 text-white" : tile === t ? "bg-amber-400 text-slate-950" : "bg-white/10 text-white hover:bg-white/20"}`}>
              {safeTile !== null && t === safeTile ? "💎" : safeTile !== null && t === tile && !result?.hit ? "💥" : "🟦"}
            </button>
          ))}
        </div>
      </div>
      {result && <ResultBanner win={result.hit}>{result.hit ? `🎉 Floor ${floor} cleared — ${result.multiplier.toFixed(2)}x · +${result.payout} points!` : `💥 Wrong tile at floor ${floor} — try again`}</ResultBanner>}
      <label className="grid gap-1.5 text-xs font-bold text-slate-300">
        Target floor (1–8)
        <input type="number" min="1" max="8" step="1" value={floor} onChange={(e) => setFloor(Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
          className="h-11 rounded-xl border border-white/15 bg-slate-950 px-3 text-sm font-semibold tabular-nums text-white outline-none focus:border-amber-300" />
        <span className="font-normal text-slate-500">Floor multipliers: 1× ≈2.91x · 2× ≈8.47x · 3× ≈24.6x · 8× ≈6,400x</span>
      </label>
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-indigo-500 text-lg font-black text-white hover:bg-indigo-400 disabled:opacity-60">🏰 Climb Tower</Button>
    </div>
  );
}

// ---------------- Keno 80 ----------------
export function Keno80Game({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [picks, setPicks] = useState<number[]>([7, 23, 42]);
  const [drawn, setDrawn] = useState<number[]>([]);
  const [result, setResult] = useState<{ payout: number; matches: number; multiplier: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.keno80.useMutation();
  const toggle = (n: number) => {
    setPicks((cur) => cur.includes(n) ? cur.filter((p) => p !== n) : cur.length >= 10 ? cur : [...cur, n].sort((a, b) => a - b));
  };
  const play = async () => {
    if (!picks.length) { toast.error("Pick at least 1 number"); return; }
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, picks });
      setDrawn(r.drawn); setResult({ payout: r.payout, matches: r.matches, multiplier: r.multiplier }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-emerald-900/60 to-slate-950 p-4">
        <p className="mb-2 text-xs text-slate-400">Pick 1–10 numbers from 1–80 · 20 drawn · {picks.length} selected</p>
        <div className="grid grid-cols-8 gap-1.5">
          {Array.from({ length: 80 }, (_, i) => i + 1).map((n) => {
            const picked = picks.includes(n);
            const hit = drawn.includes(n) && picked;
            return (
              <button key={n} type="button" disabled={busy} onClick={() => toggle(n)} aria-label={`Number ${n}`}
                className={`h-9 rounded-lg text-xs font-black tabular-nums transition ${hit ? "bg-emerald-400 text-slate-950" : picked ? "bg-amber-400 text-slate-950" : drawn.includes(n) ? "bg-white/20 text-slate-200" : "bg-white/[0.07] text-slate-300 hover:bg-white/15"}`}>{n}</button>
            );
          })}
        </div>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${result.matches} matched — ${result.multiplier}x · +${result.payout} points!` : `${result.matches} matched — ${result.payout > 0 ? `+${result.payout} points returned` : "no win this draw"}`}</ResultBanner>}
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy || !picks.length} className="h-14 w-full rounded-2xl bg-emerald-500 text-lg font-black text-white hover:bg-emerald-400 disabled:opacity-60">🎱 Draw Keno 80</Button>
    </div>
  );
}

// ---------------- War ----------------
export function WarGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [bet, setBet] = useState<"player" | "dealer" | "tie">("player");
  const [cards, setCards] = useState<DisplayCard[]>([]);
  const [result, setResult] = useState<{ winner: string; payout: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.war.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, bet });
      setCards([r.player, r.dealer]); setResult({ winner: r.winner, payout: r.payout }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-red-900/60 to-slate-950 p-4 text-center">
        {cards.length ? <HandRow label="You → Dealer" cards={cards} /> : <p className="py-8 text-sm text-slate-400">One card each — higher card wins. Ace is low. Tie pays 11x.</p>}
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${result.winner.toUpperCase()} — +${result.payout} points!` : `😢 ${result.winner.toUpperCase()} wins — try again`}</ResultBanner>}
      <BetChips options={[{ value: "player", label: "You", sub: "2x" }, { value: "tie", label: "Tie", sub: "11x" }, { value: "dealer", label: "Dealer", sub: "2x" }]} value={bet} onChange={setBet} />
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-red-500 text-lg font-black text-white hover:bg-red-400 disabled:opacity-60">⚔️ Play War</Button>
    </div>
  );
}

// ---------------- Seven Up Down ----------------
export function SevenUpDownGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [bet, setBet] = useState<"up" | "down" | "seven">("up");
  const [roll, setRoll] = useState<{ d1: number; d2: number; total: number } | null>(null);
  const [result, setResult] = useState<{ payout: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.sevenUpDown.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, bet });
      setRoll(r); setResult({ payout: r.payout }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex h-44 flex-col items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-orange-900/60 to-slate-950">
        <div className="text-6xl">{roll ? "🎲🎲" : "🎲🎲"}</div>
        <p className="mt-2 text-sm text-slate-300">{roll ? `${roll.d1} + ${roll.d2} = ${roll.total}` : "Two dice — call under 7, over 7, or exactly 7"}</p>
      </div>
      {result && roll && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 Total ${roll.total} — +${result.payout} points!` : `Total ${roll.total} — no win`}</ResultBanner>}
      <BetChips options={[{ value: "down", label: "Down 2–6", sub: "2x" }, { value: "seven", label: "Exactly 7", sub: "5x" }, { value: "up", label: "Up 8–12", sub: "2x" }]} value={bet} onChange={setBet} />
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-orange-500 text-lg font-black text-white hover:bg-orange-400 disabled:opacity-60">🎲 Roll Dice</Button>
    </div>
  );
}

// ---------------- Color Wheel ----------------
const COLOR_DOT: Record<string, string> = { red: "🔴", black: "⚫", green: "🟢" };
export function ColorWheelGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [bet, setBet] = useState<"red" | "black" | "green">("red");
  const [landed, setLanded] = useState<string | null>(null);
  const [result, setResult] = useState<{ payout: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.colorWheel.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, bet });
      await new Promise((res) => setTimeout(res, 700));
      setLanded(r.color); setResult({ payout: r.payout }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex h-44 flex-col items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-slate-800 to-slate-950">
        <div className={`text-7xl ${busy ? "animate-spin" : ""}`}>{landed ? COLOR_DOT[landed] : "🎡"}</div>
        <p className="mt-2 text-sm text-slate-300">{landed ? `Landed ${landed.toUpperCase()}` : "15 segments: 5 red · 5 black · 5 green"}</p>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${landed?.toUpperCase()} — +${result.payout} points!` : "😢 Wrong color — try again"}</ResultBanner>}
      <BetChips options={[{ value: "red", label: "🔴 Red", sub: "2.7x" }, { value: "black", label: "⚫ Black", sub: "2.7x" }, { value: "green", label: "🟢 Green", sub: "14x" }]} value={bet} onChange={setBet} />
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-slate-100 text-lg font-black text-slate-950 hover:bg-white disabled:opacity-60">🎡 Spin Color Wheel</Button>
    </div>
  );
}

// ---------------- Number Rush ----------------
export function NumberRushGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [number, setNumber] = useState(7);
  const [result, setResult] = useState<{ result: number; payout: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.numberRush.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, number });
      setResult({ result: r.result, payout: r.payout }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex h-44 flex-col items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-fuchsia-900/60 to-slate-950">
        <div className="text-6xl font-black tabular-nums text-fuchsia-300">{result ? result.result : "?"}</div>
        <p className="mt-1 text-sm text-slate-400">{result ? (result.payout > stake ? "Exact hit!" : "Not your number") : "Pick 1–10. Exact hit pays 9.5x."}</p>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 Rolled ${result.result} — +${result.payout} points!` : `Rolled ${result.result} — try again`}</ResultBanner>}
      <div className="grid grid-cols-5 gap-2">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" disabled={busy} onClick={() => setNumber(n)}
            className={`h-11 rounded-xl font-black tabular-nums transition ${number === n ? "bg-fuchsia-400 text-slate-950" : "bg-white/10 text-white hover:bg-white/20"}`}>{n}</button>
        ))}
      </div>
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-fuchsia-500 text-lg font-black text-white hover:bg-fuchsia-400 disabled:opacity-60">🔢 Rush Number</Button>
    </div>
  );
}

// ---------------- Dice Roll ----------------
export function DiceRollGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [bet, setBet] = useState<"exact" | "over35" | "under35">("exact");
  const [number, setNumber] = useState(6);
  const [roll, setRoll] = useState<number | null>(null);
  const [result, setResult] = useState<{ payout: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.diceRoll.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, bet, number: bet === "exact" ? number : undefined });
      setRoll(r.roll); setResult({ payout: r.payout }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex h-44 flex-col items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-sky-900/60 to-slate-950">
        <div className="text-7xl">{roll ? "⚀⚁⚂⚃⚄⚅"[roll - 1] : "🎲"}</div>
        <p className="mt-2 text-sm text-slate-300">{roll ? `Rolled ${roll}` : "Exact number pays 5.7x · Over/Under 3.5 pays 1.9x"}</p>
      </div>
      {result && roll && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 Rolled ${roll} — +${result.payout} points!` : `Rolled ${roll} — no win`}</ResultBanner>}
      <BetChips options={[{ value: "under35", label: "Under 1–3", sub: "1.9x" }, { value: "exact", label: "Exact", sub: "5.7x" }, { value: "over35", label: "Over 4–6", sub: "1.9x" }]} value={bet} onChange={setBet} />
      {bet === "exact" && (
        <div className="grid grid-cols-6 gap-2">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button key={n} type="button" disabled={busy} onClick={() => setNumber(n)}
              className={`h-10 rounded-xl font-black tabular-nums ${number === n ? "bg-sky-400 text-slate-950" : "bg-white/10 text-white hover:bg-white/20"}`}>{n}</button>
          ))}
        </div>
      )}
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-sky-500 text-lg font-black text-white hover:bg-sky-400 disabled:opacity-60">🎲 Roll Die</Button>
    </div>
  );
}

// ---------------- Fruit Slots ----------------
export function FruitSlotsGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [reels, setReels] = useState<string[]>(["🍉", "🍒", "🍓"]);
  const [result, setResult] = useState<{ label: string; payout: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.fruitSlots.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    const iv = setInterval(() => setReels([0, 1, 2].map(() => ["🍋", "🍊", "🍇", "🍓", "🍒", "🍉"][Math.floor(Math.random() * 6)])), 90);
    try {
      const r = await mut.mutateAsync({ stake });
      await new Promise((res) => setTimeout(res, 600));
      clearInterval(iv); setReels(r.reels); setResult({ label: r.label, payout: r.payout }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { clearInterval(iv); toast.error(e instanceof Error ? e.message : "Spin failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-center gap-3 rounded-3xl border border-white/10 bg-gradient-to-b from-lime-900/60 to-slate-950 py-8">
        {reels.map((s, i) => <div key={i} className={`flex h-24 w-20 items-center justify-center rounded-2xl border-2 bg-white text-5xl shadow-lg ${busy ? "animate-bounce border-lime-300" : "border-white/30"}`}>{s}</div>)}
      </div>
      <p className="text-center text-xs text-slate-400">Any pair pays 1.4x · 🍉🍉🍉 = 120x · 🍒🍒🍒 = 40x</p>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${result.label} — +${result.payout} points!` : result.payout > 0 ? `${result.label} — +${result.payout} points` : "😢 No win — spin again"}</ResultBanner>}
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-lime-500 text-lg font-black text-slate-950 hover:bg-lime-400 disabled:opacity-60">🍉 Spin Fruits</Button>
    </div>
  );
}

// ---------------- Hi-Lo Dice ----------------
export function HiLoDiceGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [bet, setBet] = useState<"low" | "mid" | "high">("high");
  const [roll, setRoll] = useState<number | null>(null);
  const [result, setResult] = useState<{ payout: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.hiLoDice.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, bet });
      setRoll(r.roll); setResult({ payout: r.payout }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex h-44 flex-col items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-teal-900/60 to-slate-950">
        <div className="text-7xl">{roll ? "⚀⚁⚂⚃⚄⚅"[roll - 1] : "🎲"}</div>
        <p className="mt-2 text-sm text-slate-300">{roll ? `Rolled ${roll}` : "Low = 1–2 · Mid = 3–4 · High = 5–6 · pays 2.85x"}</p>
      </div>
      {result && roll && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 Rolled ${roll} — +${result.payout} points!` : `Rolled ${roll} — no win`}</ResultBanner>}
      <BetChips options={[{ value: "low", label: "Low 1–2", sub: "2.85x" }, { value: "mid", label: "Mid 3–4", sub: "2.85x" }, { value: "high", label: "High 5–6", sub: "2.85x" }]} value={bet} onChange={setBet} />
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-teal-500 text-lg font-black text-white hover:bg-teal-400 disabled:opacity-60">🎲 Roll Hi-Lo Dice</Button>
    </div>
  );
}

// ---------------- Card Match ----------------
export function CardMatchGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [guess, setGuess] = useState<"red" | "black">("red");
  const [card, setCard] = useState<DisplayCard | null>(null);
  const [result, setResult] = useState<{ payout: number; color: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.cardMatch.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, guess });
      setCard(r.card); setResult({ payout: r.payout, color: r.color }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-slate-800 to-slate-950 p-4 text-center">
        {card ? <HandRow label="Drawn card" cards={[card]} /> : <p className="py-8 text-sm text-slate-400">Guess the color of the next card. Correct pays 1.95x.</p>}
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 It was ${result.color.toUpperCase()} — +${result.payout} points!` : `It was ${result.color.toUpperCase()} — try again`}</ResultBanner>}
      <BetChips options={[{ value: "red", label: "🔴 Red", sub: "♥ ♦" }, { value: "black", label: "⚫ Black", sub: "♠ ♣" }]} value={guess} onChange={setGuess} />
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-slate-100 text-lg font-black text-slate-950 hover:bg-white disabled:opacity-60">🃏 Draw Card</Button>
    </div>
  );
}

// ---------------- Treasure Hunt ----------------
export function TreasureGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [opened, setOpened] = useState<number | null>(null);
  const [result, setResult] = useState<{ label: string; payout: number; multiplier: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.treasure.useMutation();
  const play = async (chest: number) => {
    setBusy(true); setResult(null); setOpened(chest);
    try {
      const r = await mut.mutateAsync({ stake });
      await new Promise((res) => setTimeout(res, 500));
      setResult({ label: r.label, payout: r.payout, multiplier: r.multiplier }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-yellow-900/50 to-slate-950 p-4">
        <p className="mb-3 text-center text-xs text-slate-400">Pick a chest: 💣 0x · 🥈 1.5x · 🥇 3x · 💎 8x · 👑 25x</p>
        <div className="grid grid-cols-5 gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <button key={i} type="button" disabled={busy} onClick={() => play(i)} aria-label={`Chest ${i + 1}`}
              className={`flex h-16 items-center justify-center rounded-2xl text-3xl transition ${opened === i ? "bg-amber-400/30 ring-2 ring-amber-300" : "bg-white/10 hover:bg-white/20"}`}>
              {opened === i && result ? (result.multiplier === 0 ? "💣" : result.multiplier >= 8 ? "👑" : result.multiplier >= 3 ? "🥇" : "🥈") : "🎁"}
            </button>
          ))}
        </div>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${result.label} — ${result.multiplier}x · +${result.payout} points!` : result.payout > 0 ? `${result.label} — +${result.payout} points` : "💣 Bomb chest — empty. Try again!"}</ResultBanner>}
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <p className="text-center text-xs text-slate-500">Tap a chest above to open it.</p>
    </div>
  );
}

// ---------------- Target Shot ----------------
export function TargetShotGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [ring, setRing] = useState<number | null>(null);
  const [result, setResult] = useState<{ payout: number; multiplier: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.targetShot.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake });
      await new Promise((res) => setTimeout(res, 600));
      setRing(r.ring); setResult({ payout: r.payout, multiplier: r.multiplier }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  const ringColor = (n: number) => n >= 9 ? "text-rose-400" : n >= 6 ? "text-amber-300" : n >= 3 ? "text-emerald-300" : "text-slate-300";
  return (
    <div className="space-y-3">
      <div className="flex h-48 flex-col items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-stone-900 to-slate-950">
        <div className={`text-7xl ${busy ? "animate-ping" : ""}`}>🎯</div>
        <p className={`mt-2 text-xl font-black tabular-nums ${ring !== null ? ringColor(ring) : "text-slate-400"}`}>{ring !== null ? `Ring ${ring}${ring === 10 ? " — BULLSEYE!" : ""}` : "Take your shot"}</p>
        <p className="text-xs text-slate-500">Outer rings pay little · Bullseye (10) pays 40x</p>
      </div>
      {result && ring !== null && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 Ring ${ring} — ${result.multiplier}x · +${result.payout} points!` : result.payout > 0 ? `Ring ${ring} — +${result.payout} points returned` : `Ring ${ring} — missed the scoring zone`}</ResultBanner>}
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-stone-100 text-lg font-black text-slate-950 hover:bg-white disabled:opacity-60">🏹 Take Shot</Button>
    </div>
  );
}

// ---------------- Lucky 7 ----------------
export function Lucky7Game({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [digits, setDigits] = useState<number[]>([]);
  const [result, setResult] = useState<{ label: string; payout: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.lucky7.useMutation();
  const play = async () => {
    setBusy(true); setResult(null);
    const iv = setInterval(() => setDigits([0, 1, 2].map(() => Math.floor(Math.random() * 10))), 80);
    try {
      const r = await mut.mutateAsync({ stake });
      await new Promise((res) => setTimeout(res, 600));
      clearInterval(iv); setDigits(r.digits); setResult({ label: r.label, payout: r.payout }); onBalance(r.balance); settleFeedback(r.payout, stake);
    } catch (e) { clearInterval(iv); toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-center gap-3 rounded-3xl border border-white/10 bg-gradient-to-b from-red-900/60 to-slate-950 py-8">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`flex h-24 w-20 items-center justify-center rounded-2xl border-2 bg-slate-950 text-5xl font-black tabular-nums shadow-lg ${digits[i] === 7 ? "border-red-400 text-red-400" : "border-white/30 text-white"}`}>
            {digits.length ? digits[i] : "?"}
          </div>
        ))}
      </div>
      <p className="text-center text-xs text-slate-400">777 = 100x · Two 7s = 12x · One 7 = 2x · Triple digits = 8x · Sum 7 = 3x</p>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${result.label} — +${result.payout} points!` : result.payout > 0 ? `${result.label} — +${result.payout} points` : "😢 No win — spin again"}</ResultBanner>}
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-red-500 text-lg font-black text-white hover:bg-red-400 disabled:opacity-60">7️⃣ Spin Lucky 7</Button>
    </div>
  );
}
