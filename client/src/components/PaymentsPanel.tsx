import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { ArrowDownToLine, ArrowUpFromLine, Clock3, Landmark, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const CHANNELS = [
  { value: "BKASH", label: "bKash" },
  { value: "NAGAD", label: "Nagad" },
  { value: "ROCKET", label: "Rocket" },
  { value: "BANK", label: "Bank transfer" },
  { value: "CARD", label: "Card" },
  { value: "OTHER", label: "Other" },
] as const;

type ChannelValue = (typeof CHANNELS)[number]["value"];

function channelLabel(value: string) {
  return CHANNELS.find((c) => c.value === value)?.label ?? value;
}

function statusPill(status: string) {
  if (status === "APPROVED") return "bg-emerald-400/15 text-emerald-200 border-emerald-300/30";
  if (status === "REJECTED") return "bg-rose-400/15 text-rose-200 border-rose-300/30";
  return "bg-amber-400/15 text-amber-200 border-amber-300/30";
}

/**
 * Manual TrxID review requests (virtual points only).
 * The app never collects money automatically and never asks for a PIN/OTP.
 * A request stays PENDING until the owner approves it in the Admin Panel.
 */
export function PaymentsPanel({ onBalance }: { onBalance?: (balance: number) => void }) {
  const utils = trpc.useUtils();
  const [type, setType] = useState<"DEPOSIT" | "WITHDRAW">("DEPOSIT");
  const [channel, setChannel] = useState<ChannelValue>("BKASH");
  const [amount, setAmount] = useState("");
  const [trxId, setTrxId] = useState("");
  const [note, setNote] = useState("");

  const mineQ = trpc.payments.mine.useQuery(undefined, { refetchOnWindowFocus: false });
  const ledgerQ = trpc.payments.ledger.useQuery(undefined, { refetchOnWindowFocus: false });

  const submitMut = trpc.payments.submit.useMutation({
    onSuccess: async (result) => {
      toast.success("Request submitted — status PENDING. Balance changes only after owner approval.");
      setAmount("");
      setTrxId("");
      setNote("");
      await utils.payments.mine.invalidate();
      void result;
    },
    onError: (error) => toast.error(error.message),
  });

  const amountNum = Number(amount);
  const valid =
    Number.isInteger(amountNum) && amountNum >= 10 && amountNum <= 1_000_000 &&
    trxId.trim().replace(/[\s-]/g, "").length >= 6;

  const submit = () => {
    if (!valid || submitMut.isPending) return;
    submitMut.mutate({
      type,
      channel,
      amountPoints: amountNum,
      trxId: trxId.trim(),
      note: note.trim() || undefined,
    });
  };

  return (
    <section aria-labelledby="payments-title" className="rounded-3xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="rounded-2xl bg-emerald-400/15 p-3 text-emerald-200"><Landmark className="h-5 w-5" /></div>
        <div>
          <h2 id="payments-title" className="text-base font-black text-white">Deposit / Withdraw request</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Manual review only. Send or receive through your own payment app, then submit the TrxID/reference
            here. The request stays <b className="text-amber-200">PENDING</b> until the owner approves it —
            points are added or deducted only after approval.
          </p>
        </div>
      </div>

      <div role="alert" className="mt-3 flex gap-2 rounded-2xl border border-rose-400/25 bg-rose-500/[0.08] p-3 text-xs leading-relaxed text-rose-100/90">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-200" />
        <span>
          <b>Never enter a PIN, OTP, password or card number here.</b> Only the TrxID/reference and amount are
          needed. Ayan Play points are virtual demo points with no cash value; this form does not move real money.
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2" role="tablist" aria-label="Request type">
        <Button
          type="button"
          variant={type === "DEPOSIT" ? "default" : "outline"}
          onClick={() => setType("DEPOSIT")}
          className={type === "DEPOSIT" ? "rounded-xl bg-emerald-400 font-black text-slate-950 hover:bg-emerald-300" : "rounded-xl border-white/15 bg-white/5 text-white hover:bg-white/10"}
        >
          <ArrowDownToLine className="mr-2 h-4 w-4" /> Deposit
        </Button>
        <Button
          type="button"
          variant={type === "WITHDRAW" ? "default" : "outline"}
          onClick={() => setType("WITHDRAW")}
          className={type === "WITHDRAW" ? "rounded-xl bg-amber-400 font-black text-slate-950 hover:bg-amber-300" : "rounded-xl border-white/15 bg-white/5 text-white hover:bg-white/10"}
        >
          <ArrowUpFromLine className="mr-2 h-4 w-4" /> Withdraw
        </Button>
      </div>

      <form
        className="mt-3 grid gap-3"
        onSubmit={(event) => { event.preventDefault(); submit(); }}
      >
        <label className="grid gap-1.5 text-xs font-bold text-slate-300">
          Channel
          <select
            value={channel}
            onChange={(event) => setChannel(event.currentTarget.value as ChannelValue)}
            className="h-11 rounded-xl border border-white/15 bg-slate-950 px-3 text-sm font-semibold text-white outline-none focus:border-amber-300"
          >
            {CHANNELS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>

        <label className="grid gap-1.5 text-xs font-bold text-slate-300">
          Amount (points)
          <input
            type="number"
            inputMode="numeric"
            min={10}
            max={1000000}
            step={1}
            value={amount}
            onChange={(event) => setAmount(event.currentTarget.value)}
            placeholder="e.g. 500"
            className="h-11 rounded-xl border border-white/15 bg-slate-950 px-3 text-sm font-semibold tabular-nums text-white outline-none focus:border-amber-300"
          />
          <span className="font-normal text-slate-500">Whole points, 10 – 1,000,000. 1 point = 1 virtual point.</span>
        </label>

        <label className="grid gap-1.5 text-xs font-bold text-slate-300">
          TrxID / Reference
          <input
            type="text"
            autoComplete="off"
            value={trxId}
            onChange={(event) => setTrxId(event.currentTarget.value)}
            placeholder="e.g. 9HX7K2P4Q1"
            className="h-11 rounded-xl border border-white/15 bg-slate-950 px-3 text-sm font-semibold uppercase tracking-wide text-white outline-none focus:border-amber-300"
          />
          <span className="font-normal text-slate-500">Each reference can be used only once. Duplicates are blocked.</span>
        </label>

        <label className="grid gap-1.5 text-xs font-bold text-slate-300">
          Note (optional)
          <input
            type="text"
            autoComplete="off"
            maxLength={200}
            value={note}
            onChange={(event) => setNote(event.currentTarget.value)}
            placeholder="Anything the owner should know — no PIN/OTP"
            className="h-11 rounded-xl border border-white/15 bg-slate-950 px-3 text-sm font-semibold text-white outline-none focus:border-amber-300"
          />
        </label>

        <Button type="submit" disabled={!valid || submitMut.isPending} className="h-11 rounded-xl bg-amber-400 font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50">
          {submitMut.isPending ? "Submitting…" : `Submit ${type === "DEPOSIT" ? "deposit" : "withdraw"} request`}
        </Button>
      </form>

      <div className="mt-5">
        <h3 className="flex items-center gap-2 text-sm font-black text-white"><Clock3 className="h-4 w-4 text-amber-300" /> My requests</h3>
        {mineQ.isPending ? <p className="mt-2 text-sm text-slate-400">Loading your requests…</p>
          : mineQ.isError ? <p role="alert" className="mt-2 text-sm text-rose-300">Could not load requests: {mineQ.error.message}</p>
          : !mineQ.data?.length ? <p className="mt-2 text-sm text-slate-400">No requests yet.</p>
          : (
            <ul className="mt-2 divide-y divide-white/5">
              {mineQ.data.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span>
                    <b className="text-white">{r.type === "DEPOSIT" ? "Deposit" : "Withdraw"} · {channelLabel(r.channel)}</b>
                    <span className="block text-xs tabular-nums text-slate-400">{r.amountPoints.toLocaleString()} pts · Ref {r.trxId}</span>
                    {r.reviewNote && <span className="block text-xs text-slate-400">Owner note: {r.reviewNote}</span>}
                    <span className="block text-[10px] text-slate-500">{new Date(r.createdAt).toLocaleString()}</span>
                  </span>
                  <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-black tracking-wide ${statusPill(r.status)}`}>{r.status}</span>
                </li>
              ))}
            </ul>
          )}
      </div>

      {ledgerQ.data && ledgerQ.data.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-black text-white">Approved ledger</h3>
          <ul className="mt-2 divide-y divide-white/5">
            {ledgerQ.data.map((e) => (
              <li key={e.id} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-300">
                  {e.entryType === "CREDIT" ? <span className="font-bold text-emerald-300">+{e.amountPoints.toLocaleString()}</span> : <span className="font-bold text-rose-300">−{e.amountPoints.toLocaleString()}</span>}
                  <span className="block text-xs text-slate-500">Ref {e.trxId} · balance after {e.balanceAfter.toLocaleString()}</span>
                </span>
                <span className="text-[10px] text-slate-500">{new Date(e.createdAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-slate-500">After an approval, your balance refreshes automatically on reload.</p>
        </div>
      )}
    </section>
  );
}
