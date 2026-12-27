import { Button } from "@/components/ui/button";
import { Coins, Minus, Plus } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { usePublicGameSettings } from "./settings";

export const STAKE_PRESETS = [10, 25, 50, 100, 250, 500];

export function StakeBar({
  stake, setStake, disabled, balance,
}: {
  stake: number;
  setStake: (n: number) => void;
  disabled?: boolean;
  balance: number;
}) {
  const settings = usePublicGameSettings();
  const minStake = settings.minStake;
  const maxStake = settings.maxStake;
  const clamp = (n: number) => Math.max(minStake, Math.min(maxStake, Math.round(n) || minStake));
  const presets = Array.from(new Set([
    minStake,
    ...STAKE_PRESETS.filter((p) => p >= minStake && p <= maxStake),
    maxStake,
  ])).sort((a, b) => a - b);

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
        <span className="flex items-center gap-1 font-semibold tracking-wide">
          <Coins className="h-4 w-4 text-amber-400" /> Stake points
        </span>
        <span>Balance: <b className="text-amber-300">{balance.toLocaleString()}</b></span>
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" size="icon" variant="secondary" disabled={disabled || stake <= minStake}
          onClick={() => setStake(clamp(stake - 10))} aria-label="Decrease stake" className="h-11 w-11 rounded-xl bg-white/10 text-white hover:bg-white/20">
          <Minus className="h-5 w-5" />
        </Button>
        <input
          value={stake}
          disabled={disabled}
          inputMode="numeric"
          aria-label="Stake points"
          min={minStake}
          max={maxStake}
          onChange={(e) => setStake(clamp(Number(e.target.value.replace(/[^0-9]/g, ""))))}
          className="h-11 w-full rounded-xl border border-amber-400/40 bg-slate-900 text-center text-lg font-bold text-amber-200 outline-none"
        />
        <Button type="button" size="icon" variant="secondary" disabled={disabled || stake >= maxStake}
          onClick={() => setStake(clamp(stake + 10))} aria-label="Increase stake" className="h-11 w-11 rounded-xl bg-white/10 text-white hover:bg-white/20">
          <Plus className="h-5 w-5" />
        </Button>
      </div>
      <div className="mt-1 text-center text-[10px] text-slate-500">Allowed: {minStake.toLocaleString()}–{maxStake.toLocaleString()} points</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button key={p} type="button" disabled={disabled}
            onClick={() => setStake(p)}
            className={`rounded-full px-3 py-1 text-xs font-bold transition ${stake === p ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200 hover:bg-white/20"}`}>
            {p === maxStake ? "MAX" : p}
          </button>
        ))}
        <button type="button" disabled={disabled} onClick={() => setStake(clamp(balance))}
          className="rounded-full bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-200 hover:bg-rose-500/30">
          BALANCE
        </button>
      </div>
    </div>
  );
}

export function ResultBanner({ win, children }: { win: boolean; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" className={`rounded-2xl border px-4 py-3 text-center font-bold ${win ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200" : "border-rose-400/40 bg-rose-500/15 text-rose-200"}`}>
      {children}
    </div>
  );
}

/** Coin rain celebration when a big win lands. */
export function CoinRain({ show }: { show: boolean }) {
  const [coins, setCoins] = useState<number[]>([]);
  useEffect(() => {
    if (!show) return;
    setCoins(Array.from({ length: 24 }, (_, i) => i));
    const t = setTimeout(() => setCoins([]), 2600);
    return () => clearTimeout(t);
  }, [show]);
  if (!coins.length) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
      {coins.map((i) => (
        <span key={i} className="coin-drop absolute top-[-40px] text-2xl" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 8) * 0.12}s` }}>🪙</span>
      ))}
      <style>{`@keyframes coinDrop{0%{transform:translateY(-40px) rotate(0)}100%{transform:translateY(105vh) rotate(720deg)}}.coin-drop{animation:coinDrop 2.4s ease-in forwards}`}</style>
    </div>
  );
}

/** Celebrate a win: coin sound + optional big-win overlay text. */
export function WinFlash({ amount, big }: { amount: number; big?: boolean }) {
  if (amount <= 0) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center" aria-live="polite">
      <div className={`animate-bounce rounded-3xl border-2 px-6 py-4 text-center shadow-2xl backdrop-blur ${big ? "border-amber-300 bg-amber-500/25 text-3xl" : "border-emerald-300 bg-emerald-500/20 text-xl"} font-black text-white`}>
        {big ? "🏆 BIG WIN! 🏆" : "🎉 WIN!"}
        <div className="text-amber-300">+{amount.toLocaleString()} points</div>
      </div>
    </div>
  );
}

export type DisplayCard = { rank: string; suit: string; value: number };
export const cardLabel = (c: DisplayCard) => `${c.rank}${c.suit}`;

export function PlayingCard({ card, faceDown }: { card?: DisplayCard; faceDown?: boolean }) {
  if (faceDown || !card) {
    return <div className="flex h-16 w-12 items-center justify-center rounded-lg border-2 border-amber-300/60 bg-gradient-to-br from-indigo-700 to-indigo-900 text-lg shadow">🂠</div>;
  }
  const red = card.suit === "♥" || card.suit === "♦";
  return (
    <div className={`flex h-16 w-12 flex-col items-center justify-center rounded-lg border bg-white shadow ${red ? "border-red-200 text-red-600" : "border-slate-300 text-slate-900"}`}>
      <span className="text-base font-black leading-none">{card.rank}</span>
      <span className="text-lg leading-none">{card.suit}</span>
    </div>
  );
}

export function HandRow({ label, cards, total, hideSecond }: { label: string; cards: DisplayCard[]; total?: string; hideSecond?: boolean }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-slate-200">
        {label}
        {total !== undefined && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-black text-slate-950">{total}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {cards.map((c, i) => (
          <PlayingCard key={i} card={c} faceDown={hideSecond && i === 1} />
        ))}
      </div>
    </div>
  );
}
