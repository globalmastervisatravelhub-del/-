import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { HandRow, ResultBanner, StakeBar, type DisplayCard } from "./shared";
import { playClick, playLose, playWin, vibrate } from "@/lib/sound";
import { motionDuration, usePublicGameSettings } from "./settings";

type Props = { balance: number; onBalance: (n: number) => void };

// ---------------- Mines ----------------
export function MinesGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [mineCount, setMineCount] = useState(3);
  const [active, setActive] = useState(false);
  const [revealed, setRevealed] = useState<number[]>([]);
  const [mines, setMines] = useState<number[] | null>(null);
  const [multiplier, setMultiplier] = useState(1);
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState<null | { win: boolean; payout: number }>(null);
  const startMut = trpc.games.minesStart.useMutation();
  const revealMut = trpc.games.minesReveal.useMutation();
  const cashoutMut = trpc.games.minesCashout.useMutation();

  const start = async () => {
    setBusy(true);
    try {
      const r = await startMut.mutateAsync({ stake, mineCount });
      setActive(true); setRevealed([]); setMines(null); setMultiplier(1); setEnded(null);
      onBalance(balance - stake);
      void r;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not start"); }
    finally { setBusy(false); }
  };

  const reveal = async (tile: number) => {
    if (!active || busy || revealed.includes(tile)) return;
    setBusy(true);
    try {
      const r = await revealMut.mutateAsync({ tile });
      setRevealed(r.revealed);
      setMultiplier(r.multiplier);
      onBalance(r.balance);
      if (r.hitMine) {
        setMines(r.mines ?? null); setActive(false); setEnded({ win: false, payout: 0 }); playLose(); vibrate(80);
      } else { playClick(); vibrate(20); }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Action failed"); }
    finally { setBusy(false); }
  };

  const cashout = async () => {
    setBusy(true);
    try {
      const r = await cashoutMut.mutateAsync();
      setMines(r.mines); setActive(false); setMultiplier(r.multiplier);
      setEnded({ win: r.payout > stake, payout: r.payout });
      onBalance(r.balance);
      if (r.payout > stake) { playWin(); vibrate(120); }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Cash out failed"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-slate-800 to-slate-950 p-4">
        <div className="mb-3 flex items-center justify-between text-sm">
          <span className="text-slate-300">💎 {25 - mineCount} safe tiles · 💣 {mineCount} mines</span>
          <span className="rounded-full bg-amber-400 px-2.5 py-0.5 font-black text-slate-950">{multiplier.toFixed(2)}x</span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {Array.from({ length: 25 }, (_, i) => {
            const isRevealed = revealed.includes(i);
            const isMine = mines?.includes(i);
            const show = isRevealed || isMine;
            return (
              <button key={i} type="button" disabled={!active || busy || isRevealed} onClick={() => reveal(i)}
                className={`flex aspect-square items-center justify-center rounded-xl text-xl font-black transition ${show && isMine ? "bg-rose-600 text-white" : show ? "bg-emerald-500/30 text-emerald-200" : "bg-white/10 text-white hover:bg-white/20 disabled:opacity-70"}`}
                aria-label={`Tile ${i + 1}`}>
                {show ? (isMine ? "💣" : "💎") : "?"}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-center text-xs text-slate-400" aria-live="polite">
          {active ? `${revealed.length} safe tiles found — cash out or risk the next tile.` : ended ? (ended.win ? "You cashed out in time!" : "Boom — you hit a mine.") : "Pick mines, start, then reveal tiles one by one."}
        </p>
      </div>
      {ended && <ResultBanner win={ended.win}>{ended.win ? `🎉 Cashed out at ${multiplier.toFixed(2)}x — +${ended.payout} points!` : "💣 Mine hit — round lost. Try again!"}</ResultBanner>}
      <div className="flex items-center gap-2">
        <label className="text-sm font-bold text-slate-300" htmlFor="mine-count">Mines</label>
        <select id="mine-count" value={mineCount} disabled={active} onChange={(e) => setMineCount(Number(e.target.value))}
          className="h-11 rounded-xl border border-amber-400/40 bg-slate-900 px-3 font-bold text-amber-200 outline-none disabled:opacity-60">
          {[1, 3, 5, 10, 15, 20, 24].map((n) => <option key={n} value={n}>{n} mines</option>)}
        </select>
        <span className="text-xs text-slate-400">More mines = higher multiplier</span>
      </div>
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={active} />
      {!active ? (
        <Button onClick={start} disabled={busy} className="h-14 w-full rounded-2xl bg-amber-400 text-lg font-black text-slate-950 hover:bg-amber-300">💣 Start Mines</Button>
      ) : (
        <Button onClick={cashout} disabled={busy || revealed.length === 0} className="h-14 w-full rounded-2xl bg-emerald-500 text-lg font-black text-white hover:bg-emerald-400 disabled:opacity-60">
          💰 Cash out {multiplier.toFixed(2)}x
        </Button>
      )}
    </div>
  );
}

// ---------------- Plinko ----------------
const PLINKO_MULTS = [16, 9, 2, 1.4, 1.4, 1.2, 0.5, 1.2, 1.4, 1.4, 2, 9, 16];
export function PlinkoGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [dropping, setDropping] = useState(false);
  const [bin, setBin] = useState<number | null>(null);
  const [result, setResult] = useState<{ payout: number; multiplier: number } | null>(null);
  const [ballStep, setBallStep] = useState(0);
  const mut = trpc.games.plinko.useMutation();
  const { animationSpeed } = usePublicGameSettings();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  const drop = async () => {
    setDropping(true); setResult(null); setBin(null); setBallStep(0);
    try {
      const r = await mut.mutateAsync({ stake });
      const stepMs = motionDuration(110, animationSpeed);
      r.path.forEach((_, i) => {
        timers.current.push(setTimeout(() => setBallStep(i + 1), stepMs * (i + 1)));
      });
      timers.current.push(setTimeout(() => {
        setBin(r.bin); setResult({ payout: r.payout, multiplier: r.multiplier });
        setDropping(false); onBalance(r.balance);
        if (r.payout > stake) { playWin(); vibrate(120); } else if (r.payout > 0) playClick(); else playLose();
      }, stepMs * (r.path.length + 1)));
    } catch (e) { setDropping(false); toast.error(e instanceof Error ? e.message : "Drop failed"); }
  };

  const ballLeft = bin === null ? 50 + (ballStep % 2 === 0 ? ballStep * 1.2 : ballStep * 1.2) : 6 + bin * 7.3;

  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-indigo-900 to-slate-950 p-4">
        <div className="relative mx-auto h-56 max-w-sm">
          <div className="absolute left-1/2 top-0 h-5 w-5 -translate-x-1/2 rounded-full bg-amber-300 shadow-lg transition-all duration-150"
            style={{ transform: `translate(${dropping || bin !== null ? (ballLeft - 50) * 2.2 : 0}px, ${dropping ? ballStep * 16 : bin !== null ? 190 : 0}px)` }} />
          {Array.from({ length: 11 }, (_, row) => (
            <div key={row} className="absolute left-0 right-0 flex justify-center gap-6" style={{ top: 34 + row * 16 }}>
              {Array.from({ length: row + 2 }, (_, i) => (
                <span key={i} className="h-1.5 w-1.5 rounded-full bg-slate-400" />
              ))}
            </div>
          ))}
          <div className="absolute bottom-0 left-0 right-0 grid grid-cols-13 gap-1" style={{ gridTemplateColumns: "repeat(13, minmax(0,1fr))" }}>
            {PLINKO_MULTS.map((m, i) => (
              <div key={i} className={`rounded-md py-1.5 text-center text-[10px] font-black ${bin === i ? "bg-amber-400 text-slate-950" : m >= 2 ? "bg-emerald-500/25 text-emerald-200" : "bg-white/10 text-slate-300"}`}>{m}x</div>
            ))}
          </div>
        </div>
        <p className="mt-2 text-center text-xs text-slate-400">Ball bounces through 12 rows — edge bins pay up to 16x.</p>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 Landed in bin ${bin} — ${result.multiplier}x · +${result.payout} points!` : result.payout > 0 ? `Bin ${bin} — ${result.multiplier}x · +${result.payout} points` : "😢 0.5x bin — stake not returned"}</ResultBanner>}
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={dropping} />
      <Button onClick={drop} disabled={dropping} className="h-14 w-full rounded-2xl bg-indigo-500 text-lg font-black text-white hover:bg-indigo-400 disabled:opacity-60">🎱 Drop Ball</Button>
    </div>
  );
}

// ---------------- Dragon Tiger ----------------
export function DragonTigerGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [bet, setBet] = useState<"dragon" | "tiger" | "tie">("dragon");
  const [dragon, setDragon] = useState<DisplayCard | null>(null);
  const [tiger, setTiger] = useState<DisplayCard | null>(null);
  const [result, setResult] = useState<{ winner: string; payout: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.dragonTiger.useMutation();

  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, bet });
      setDragon(r.dragon); setTiger(r.tiger);
      setResult({ winner: r.winner, payout: r.payout });
      onBalance(r.balance);
      if (r.payout > stake) { playWin(); vibrate(120); } else if (r.payout > 0) playClick(); else playLose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };

  const betBtn = (label: string, value: "dragon" | "tiger" | "tie", sub: string) => (
    <button key={value} type="button" onClick={() => setBet(value)}
      className={`rounded-xl px-2 py-2.5 text-sm font-bold transition ${bet === value ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-100 hover:bg-white/20"}`}>
      {label}<span className="block text-[10px] opacity-70">{sub}</span>
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 rounded-3xl border border-white/10 bg-gradient-to-b from-rose-900/60 to-slate-950 p-4">
        <div className="text-center">
          <p className="mb-2 font-black text-rose-300">🐉 DRAGON</p>
          <div className="flex justify-center">{dragon ? <HandRow label="" cards={[dragon]} /> : <span className="text-4xl">🂠</span>}</div>
        </div>
        <div className="text-center">
          <p className="mb-2 font-black text-amber-300">🐯 TIGER</p>
          <div className="flex justify-center">{tiger ? <HandRow label="" cards={[tiger]} /> : <span className="text-4xl">🂠</span>}</div>
        </div>
        <p className="col-span-2 text-center text-xs text-slate-400">One card each · higher card wins · Ace is low (1) · equal ranks = Tie</p>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${result.winner.toUpperCase()} wins — +${result.payout} points!` : result.payout > 0 ? `${result.winner} — +${result.payout} points` : `😢 ${result.winner.toUpperCase()} wins — try again`}</ResultBanner>}
      <div className="grid grid-cols-3 gap-2">
        {betBtn("🐉 Dragon", "dragon", "1:1")}{betBtn("Tie", "tie", "8:1")}{betBtn("🐯 Tiger", "tiger", "1:1")}
      </div>
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-rose-500 text-lg font-black text-white hover:bg-rose-400 disabled:opacity-60">🐉 vs 🐯 Play</Button>
    </div>
  );
}

// ---------------- Andar Bahar ----------------
export function AndarBaharGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [bet, setBet] = useState<"andar" | "bahar">("andar");
  const [andar, setAndar] = useState<DisplayCard[]>([]);
  const [bahar, setBahar] = useState<DisplayCard[]>([]);
  const [joker, setJoker] = useState<DisplayCard | null>(null);
  const [result, setResult] = useState<{ winner: string; payout: number; cards: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.andarBahar.useMutation();
  const { animationSpeed } = usePublicGameSettings();

  const play = async () => {
    setBusy(true); setResult(null); setAndar([]); setBahar([]);
    try {
      const r = await mut.mutateAsync({ stake, bet });
      setJoker(r.joker);
      const a: DisplayCard[] = []; const b: DisplayCard[] = [];
      for (const step of r.sequence) {
        if (step.side === "andar") a.push(step.card); else b.push(step.card);
        setAndar([...a]); setBahar([...b]);
        await new Promise((res) => setTimeout(res, motionDuration(260, animationSpeed)));
      }
      setResult({ winner: r.winner, payout: r.payout, cards: r.sequence.length });
      onBalance(r.balance);
      if (r.payout > stake) { playWin(); vibrate(120); } else playLose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-sky-900/70 to-slate-950 p-4">
        <div className="mb-3 flex items-center justify-center gap-2 text-sm">
          <span className="text-slate-300">Joker:</span>
          {joker ? <HandRow label="" cards={[joker]} /> : <span className="text-2xl">🂠</span>}
          <span className="text-xs text-slate-400">First matching rank wins its side</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="mb-1.5 font-black text-sky-300">ANDAR (left)</p>
            <div className="flex flex-wrap gap-1.5">{andar.length ? andar.map((c, i) => <HandRow key={i} label="" cards={[c]} />) : <span className="text-slate-500">—</span>}</div>
          </div>
          <div>
            <p className="mb-1.5 font-black text-rose-300">BAHAR (right)</p>
            <div className="flex flex-wrap gap-1.5">{bahar.length ? bahar.map((c, i) => <HandRow key={i} label="" cards={[c]} />) : <span className="text-slate-500">—</span>}</div>
          </div>
        </div>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${result.winner.toUpperCase()} wins in ${result.cards} cards — +${result.payout} points!` : `😢 ${result.winner.toUpperCase()} wins in ${result.cards} cards — try again`}</ResultBanner>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setBet("andar")} className={`rounded-xl px-2 py-2.5 text-sm font-bold transition ${bet === "andar" ? "bg-sky-400 text-slate-950" : "bg-white/10 text-slate-100 hover:bg-white/20"}`}>Andar<span className="block text-[10px] opacity-70">0.9:1 net</span></button>
        <button type="button" onClick={() => setBet("bahar")} className={`rounded-xl px-2 py-2.5 text-sm font-bold transition ${bet === "bahar" ? "bg-rose-400 text-slate-950" : "bg-white/10 text-slate-100 hover:bg-white/20"}`}>Bahar<span className="block text-[10px] opacity-70">0.9:1 net</span></button>
      </div>
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-sky-500 text-lg font-black text-white hover:bg-sky-400 disabled:opacity-60">🃏 Deal</Button>
    </div>
  );
}

// ---------------- Teen Patti ----------------
export function TeenPattiGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [bet, setBet] = useState<"player" | "dealer" | "tie">("player");
  const [player, setPlayer] = useState<DisplayCard[]>([]);
  const [dealer, setDealer] = useState<DisplayCard[]>([]);
  const [result, setResult] = useState<{ winner: string; payout: number; pLabel: string; dLabel: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const mut = trpc.games.teenPatti.useMutation();

  const play = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await mut.mutateAsync({ stake, bet });
      setPlayer(r.player); setDealer(r.dealer);
      setResult({ winner: r.winner, payout: r.payout, pLabel: r.playerScore.label, dLabel: r.dealerScore.label });
      onBalance(r.balance);
      if (r.payout > stake) { playWin(); vibrate(120); } else if (r.payout > 0) playClick(); else playLose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Play failed"); }
    finally { setBusy(false); }
  };

  const betBtn = (label: string, value: "player" | "dealer" | "tie", sub: string) => (
    <button key={value} type="button" onClick={() => setBet(value)}
      className={`rounded-xl px-2 py-2.5 text-sm font-bold transition ${bet === value ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-100 hover:bg-white/20"}`}>
      {label}<span className="block text-[10px] opacity-70">{sub}</span>
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="space-y-4 rounded-3xl border border-amber-400/20 bg-gradient-to-b from-amber-900/50 to-slate-950 p-4">
        <HandRow label={`Dealer ${result?.winner === "dealer" ? "🏆" : ""}`} cards={dealer} total={result ? result.dLabel : undefined} />
        {dealer.length === 0 && <p className="text-sm text-slate-400">Three cards each — Trio beats Pure Sequence beats Sequence beats Flush beats Pair beats High Card</p>}
        <HandRow label={`You ${result?.winner === "player" ? "🏆" : ""}`} cards={player} total={result ? result.pLabel : undefined} />
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${result.winner === "tie" ? "Tie — stake back" : result.winner === "player" ? "You win" : "Dealer wins"} — +${result.payout} points!` : result.payout > 0 ? `Tie — +${result.payout} points returned` : `😢 ${result.winner === "player" ? "You win" : "Dealer wins"} — try again`}</ResultBanner>}
      <div className="grid grid-cols-3 gap-2">
        {betBtn("You", "player", "1:1")}{betBtn("Tie", "tie", "stake back")}{betBtn("Dealer", "dealer", "1:1")}
      </div>
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={busy} />
      <Button onClick={play} disabled={busy} className="h-14 w-full rounded-2xl bg-amber-400 text-lg font-black text-slate-950 hover:bg-amber-300 disabled:opacity-60">🃏 Deal Teen Patti</Button>
    </div>
  );
}
