import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Check, Landmark, LockKeyhole, Save, RotateCcw, Settings2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { startLogin } from "@/const";
import { DEFAULT_PUBLIC_GAME_SETTINGS, type PublicGameSettings } from "../games/settings";

type FieldKey = keyof PublicGameSettings;
type FieldDefinition = {
  key: FieldKey;
  label: string;
  description: string;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
};

const ECONOMY_FIELDS: FieldDefinition[] = [
  { key: "startingBalance", label: "New account starting points", description: "Applies to new wallets only; existing player balances are unchanged.", min: 100, max: 100_000 },
  { key: "minStake", label: "Minimum stake", description: "Lowest integer stake accepted by every game.", min: 1, max: 1_000 },
  { key: "maxStake", label: "Maximum stake", description: "Highest stake accepted by every game.", min: 10, max: 10_000 },
  { key: "refillAmount", label: "Daily refill amount", description: "Virtual points granted per eligible daily refill.", min: 50, max: 10_000 },
  { key: "refillThreshold", label: "Refill balance threshold", description: "Refill appears only when a player's balance is below this value.", min: 1, max: 10_000 },
];

const GAME_FIELDS: FieldDefinition[] = [
  { key: "fishingSessionSeconds", label: "Fishing session timer", description: "Server-enforced duration for each new Fishing round.", min: 15, max: 90, suffix: "seconds" },
  { key: "animationSpeed", label: "Presentation speed", description: "Changes reveal/animation timing only; never changes outcomes or odds.", min: 0.5, max: 1.5, step: 0.05, suffix: "×" },
];

const PRIZE_FIELDS: FieldDefinition[] = [
  { key: "profitFactor", label: "Published profit factor", description: "Visible to players. Scales the profit portion only; stake refunds, pushes, losses and random outcomes are unchanged.", min: 0.5, max: 1.5, step: 0.05, suffix: "×" },
];

function Field({
  definition,
  value,
  onChange,
}: {
  definition: FieldDefinition;
  value: number;
  onChange: (key: FieldKey, value: number) => void;
}) {
  return (
    <label className="grid gap-2 rounded-2xl border border-white/10 bg-slate-900/70 p-4 sm:grid-cols-[1fr_180px] sm:items-center">
      <span>
        <span className="block font-bold text-white">{definition.label}</span>
        <span className="mt-1 block text-xs leading-relaxed text-slate-400">{definition.description}</span>
      </span>
      <span className="relative">
        <input
          type="number"
          inputMode="decimal"
          min={definition.min}
          max={definition.max}
          step={definition.step ?? 1}
          value={value}
          aria-label={definition.label}
          onChange={(event) => onChange(definition.key, Number(event.currentTarget.value))}
          className="h-12 w-full rounded-xl border border-amber-300/30 bg-slate-950 px-3 text-right text-lg font-black tabular-nums text-amber-200 outline-none focus:border-amber-300"
        />
        {definition.suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">{definition.suffix}</span>}
      </span>
    </label>
  );
}

function FieldGroup({
  title,
  description,
  fields,
  settings,
  onChange,
}: {
  title: string;
  description: string;
  fields: FieldDefinition[];
  settings: PublicGameSettings;
  onChange: (key: FieldKey, value: number) => void;
}) {
  return (
    <section className="space-y-3 rounded-3xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-black text-white">{title}</h2>
        <p className="mt-1 text-xs text-slate-400">{description}</p>
      </div>
      <div className="space-y-2">
        {fields.map((field) => <Field key={field.key} definition={field} value={settings[field.key]} onChange={onChange} />)}
      </div>
    </section>
  );
}

const CHANNEL_LABELS: Record<string, string> = {
  BKASH: "bKash", NAGAD: "Nagad", ROCKET: "Rocket", BANK: "Bank transfer", CARD: "Card", OTHER: "Other",
};

function statusPill(status: string) {
  if (status === "APPROVED") return "bg-emerald-400/15 text-emerald-200 border-emerald-300/30";
  if (status === "REJECTED") return "bg-rose-400/15 text-rose-200 border-rose-300/30";
  return "bg-amber-400/15 text-amber-200 border-amber-300/30";
}

function PaymentReviews() {
  const utils = trpc.useUtils();
  const [filter, setFilter] = useState<"PENDING" | "APPROVED" | "REJECTED" | "ALL">("PENDING");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const listQ = trpc.admin.payments.list.useQuery(
    filter === "ALL" ? {} : { status: filter },
    { refetchOnWindowFocus: false },
  );
  const auditQ = trpc.admin.payments.audit.useQuery(undefined, { refetchOnWindowFocus: false });
  const reviewMut = trpc.admin.payments.review.useMutation({
    onSuccess: async (result) => {
      toast.success(
        result.status === "APPROVED"
          ? `Approved ${result.type === "DEPOSIT" ? "deposit" : "withdrawal"} of ${result.amountPoints.toLocaleString()} pts (ref ${result.trxId}).`
          : `Request ${result.trxId} rejected. No balance change.`,
      );
      await utils.admin.payments.list.invalidate();
      await utils.admin.payments.audit.invalidate();
      await utils.games.wallet.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const review = (id: number, action: "APPROVE" | "REJECT") => {
    if (reviewMut.isPending) return;
    const note = (notes[id] ?? "").trim();
    reviewMut.mutate({ id, action, note: note || undefined });
  };

  return (
    <section className="space-y-3 rounded-3xl border border-white/10 bg-white/[0.035] p-4 sm:p-5" aria-labelledby="payment-reviews-title">
      <div className="flex items-start gap-3">
        <div className="rounded-2xl bg-emerald-400/15 p-3 text-emerald-200"><Landmark className="h-5 w-5" /></div>
        <div>
          <h2 id="payment-reviews-title" className="text-lg font-black text-white">Manual payment reviews</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Players submit a TrxID/reference; nothing changes until you approve or reject here. Approval updates the
            wallet, the append-only ledger and the audit log in one transaction. A request can be processed only
            once — double approval is blocked. Verify the reference in your own payment app before approving.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter requests">
        {(["PENDING", "APPROVED", "REJECTED", "ALL"] as const).map((value) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={filter === value ? "default" : "outline"}
            onClick={() => setFilter(value)}
            className={filter === value ? "rounded-full bg-amber-400 font-bold text-slate-950 hover:bg-amber-300" : "rounded-full border-white/15 bg-white/5 text-white hover:bg-white/10"}
          >
            {value}
          </Button>
        ))}
      </div>

      {listQ.isPending ? <p className="text-sm text-slate-400">Loading requests…</p>
        : listQ.isError ? <div role="alert" className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-200">Could not load payment requests: {listQ.error.message}</div>
        : !listQ.data?.length ? <p className="rounded-2xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-400">No {filter === "ALL" ? "" : `${filter.toLowerCase()} `}requests found.</p>
        : (
          <ul className="space-y-2">
            {listQ.data.map((r) => (
              <li key={r.id} className="rounded-2xl border border-white/10 bg-slate-950/50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <b className="text-white">{r.type === "DEPOSIT" ? "Deposit" : "Withdraw"} · {CHANNEL_LABELS[r.channel] ?? r.channel}</b>
                    <span className="block text-xs tabular-nums text-slate-400">
                      {r.amountPoints.toLocaleString()} pts · Player #{r.userId} · Ref <span className="font-bold text-slate-200">{r.trxId}</span>
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Submitted {new Date(r.createdAt).toLocaleString()}
                      {r.reviewedAt ? ` · Reviewed ${new Date(r.reviewedAt).toLocaleString()} by #${r.reviewedBy}` : ""}
                    </span>
                    {r.note && <span className="mt-1 block text-xs text-slate-400">Player note: {r.note}</span>}
                    {r.reviewNote && <span className="block text-xs text-slate-400">Review note: {r.reviewNote}</span>}
                  </div>
                  <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black tracking-wide ${statusPill(r.status)}`}>{r.status}</span>
                </div>
                {r.status === "PENDING" && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                    <input
                      type="text"
                      maxLength={200}
                      value={notes[r.id] ?? ""}
                      onChange={(event) => setNotes((current) => ({ ...current, [r.id]: event.currentTarget.value }))}
                      placeholder="Review note (optional)"
                      aria-label={`Review note for request ${r.trxId}`}
                      className="h-10 rounded-xl border border-white/15 bg-slate-900 px-3 text-sm text-white outline-none focus:border-amber-300"
                    />
                    <Button type="button" disabled={reviewMut.isPending} onClick={() => review(r.id, "APPROVE")} className="rounded-xl bg-emerald-400 font-black text-slate-950 hover:bg-emerald-300 disabled:opacity-50">
                      <Check className="mr-1.5 h-4 w-4" /> Approve
                    </Button>
                    <Button type="button" variant="outline" disabled={reviewMut.isPending} onClick={() => review(r.id, "REJECT")} className="rounded-xl border-rose-300/40 bg-rose-500/10 font-bold text-rose-100 hover:bg-rose-500/20 disabled:opacity-50">
                      <X className="mr-1.5 h-4 w-4" /> Reject
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

      <div>
        <h3 className="text-sm font-black text-white">Recent audit trail</h3>
        {auditQ.isPending ? <p className="mt-2 text-sm text-slate-400">Loading audit log…</p>
          : auditQ.isError ? <p role="alert" className="mt-2 text-sm text-rose-300">Could not load audit log: {auditQ.error.message}</p>
          : !auditQ.data?.length ? <p className="mt-2 text-sm text-slate-400">No reviews yet.</p>
          : (
            <ul className="mt-2 divide-y divide-white/5">
              {auditQ.data.slice(0, 15).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="text-slate-300">
                    <b className={a.action === "PAYMENT_APPROVED" ? "text-emerald-300" : "text-rose-300"}>{a.action === "PAYMENT_APPROVED" ? "Approved" : "Rejected"}</b>
                    <span className="block text-xs tabular-nums text-slate-400">{a.amountPoints.toLocaleString()} pts · Ref {a.trxId} · by admin #{a.actorUserId}</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-slate-500">{new Date(a.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
      </div>
    </section>
  );
}

export default function AdminPage() {
  const [, setLocation] = useLocation();
  const utils = trpc.useUtils();
  const meQ = trpc.auth.me.useQuery(undefined, { refetchOnWindowFocus: false });
  const isAdmin = meQ.data?.role === "admin";
  const settingsQ = trpc.admin.settings.read.useQuery(undefined, { enabled: isAdmin, refetchOnWindowFocus: false });
  const [settings, setSettings] = useState<PublicGameSettings>(DEFAULT_PUBLIC_GAME_SETTINGS);

  useEffect(() => {
    if (settingsQ.data) setSettings(settingsQ.data.settings);
  }, [settingsQ.data]);

  const saveMut = trpc.admin.settings.save.useMutation({
    onSuccess: async (result) => {
      setSettings(result.settings);
      await utils.admin.settings.read.invalidate();
      await utils.games.rules.invalidate();
      await utils.games.wallet.invalidate();
      toast.success("Public game settings saved.");
    },
    onError: (error) => toast.error(error.message),
  });
  const resetMut = trpc.admin.settings.reset.useMutation({
    onSuccess: async (result) => {
      setSettings(result.settings);
      await utils.admin.settings.read.invalidate();
      await utils.games.rules.invalidate();
      await utils.games.wallet.invalidate();
      toast.success("Settings restored to the safe defaults.");
    },
    onError: (error) => toast.error(error.message),
  });

  const valid = useMemo(() => {
    const vals = Object.values(settings);
    return vals.every(Number.isFinite)
      && settings.startingBalance >= 100 && settings.startingBalance <= 100_000
      && settings.minStake >= 1 && settings.minStake <= 1_000
      && settings.maxStake >= Math.max(10, settings.minStake) && settings.maxStake <= 10_000
      && settings.refillAmount >= 50 && settings.refillAmount <= 10_000
      && settings.refillThreshold >= 1 && settings.refillThreshold <= 10_000
      && settings.fishingSessionSeconds >= 15 && settings.fishingSessionSeconds <= 90
      && settings.animationSpeed >= 0.5 && settings.animationSpeed <= 1.5
      && settings.profitFactor >= 0.5 && settings.profitFactor <= 1.5;
  }, [settings]);
  const isDirty = Boolean(settingsQ.data && JSON.stringify(settings) !== JSON.stringify(settingsQ.data.settings));
  const busy = saveMut.isPending || resetMut.isPending;
  const update = (key: FieldKey, value: number) => setSettings((current) => ({ ...current, [key]: value }));

  if (meQ.isPending) {
    return <PageShell onBack={() => setLocation("/")}><p className="text-center text-sm text-slate-400">Checking owner access…</p></PageShell>;
  }
  if (!meQ.data) {
    return <PageShell onBack={() => setLocation("/")}>
      <div className="mx-auto max-w-md rounded-3xl border border-white/10 bg-white/5 p-7 text-center">
        <LockKeyhole className="mx-auto h-9 w-9 text-amber-300" />
        <h2 className="mt-3 text-xl font-black">Owner sign-in required</h2>
        <p className="mt-2 text-sm text-slate-400">Sign in with the account configured as the site owner to access these controls.</p>
        <Button onClick={() => startLogin()} className="mt-5 rounded-xl bg-amber-400 font-bold text-slate-950 hover:bg-amber-300">Sign in</Button>
      </div>
    </PageShell>;
  }
  if (!isAdmin) {
    return <PageShell onBack={() => setLocation("/")}>
      <div role="alert" className="mx-auto max-w-md rounded-3xl border border-rose-400/30 bg-rose-500/10 p-7 text-center">
        <LockKeyhole className="mx-auto h-9 w-9 text-rose-300" />
        <h2 className="mt-3 text-xl font-black">Access restricted</h2>
        <p className="mt-2 text-sm text-slate-300">This page is available only to the configured site owner. No settings were loaded.</p>
      </div>
    </PageShell>;
  }

  return (
    <PageShell onBack={() => setLocation("/")}>
      <div className="space-y-4">
        <div className="rounded-3xl border border-amber-300/25 bg-gradient-to-br from-amber-500/15 to-indigo-500/10 p-5">
          <div className="flex items-start gap-3">
            <div className="rounded-2xl bg-amber-300/15 p-3 text-amber-200"><Settings2 className="h-6 w-6" /></div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-200">Owner controls</p>
              <h2 className="mt-1 text-2xl font-black">Arcade settings</h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-300">These bounded settings are enforced by the server and disclosed to players. They affect virtual points only. Manual deposit/withdraw requests below are review-only: the app never collects or pays out real money automatically, and points have no cash value.</p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <Metric label="Stake range" value={`${settings.minStake}–${settings.maxStake}`} />
            <Metric label="Fishing round" value={`${settings.fishingSessionSeconds}s`} />
            <Metric label="Animation pace" value={`${settings.animationSpeed.toFixed(2)}×`} />
            <Metric label="Published profit factor" value={`${settings.profitFactor.toFixed(2)}×`} />
          </div>
        </div>

        <PaymentReviews />

        {settingsQ.isPending ? <div className="rounded-2xl border border-white/10 bg-white/5 p-5 text-sm text-slate-400">Loading server settings…</div>
          : settingsQ.isError ? <div role="alert" className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5 text-sm text-rose-200">Could not load owner settings: {settingsQ.error.message}</div>
            : <>
              <FieldGroup title="Virtual-points economy" description="New-wallet balance, shared stake limits, and daily refill policy." fields={ECONOMY_FIELDS} settings={settings} onChange={update} />
              <FieldGroup title="Game timing and feel" description="Fishing duration is server-enforced. Presentation speed changes only client-side animation timing." fields={GAME_FIELDS} settings={settings} onChange={update} />
              <FieldGroup title="Published payout disclosure" description="The factor is visible to every player and applies only to winning profit portions, never to random outcomes." fields={PRIZE_FIELDS} settings={settings} onChange={update} />

              <div className="rounded-2xl border border-sky-300/20 bg-sky-500/[0.07] p-4 text-xs leading-relaxed text-sky-100/80">
                <b className="text-sky-100">Fair-play boundary:</b> game results remain generated on the server. This panel cannot select winners, target a player, or secretly change chance. The published profit factor is displayed in the player game view. Settings changes apply to new rounds; active Crash, Fishing, and Blackjack rounds keep the factor they started with.
              </div>

              <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.035] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs text-slate-400">
                  <p>Last updated: <span className="text-slate-200">{settingsQ.data?.updatedAt ? new Date(settingsQ.data.updatedAt).toLocaleString() : "Safe defaults (not customized)"}</span></p>
                  {settingsQ.data?.updatedBy && <p className="mt-1">Administrator account: #{settingsQ.data.updatedBy}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" disabled={busy || !settingsQ.data} onClick={() => resetMut.mutate()} className="rounded-xl border-white/15 bg-white/5 text-white hover:bg-white/10">
                    <RotateCcw className="mr-2 h-4 w-4" /> Restore defaults
                  </Button>
                  <Button disabled={busy || !valid || !isDirty || settingsQ.isPending} onClick={() => saveMut.mutate(settings)} className="rounded-xl bg-amber-400 font-black text-slate-950 hover:bg-amber-300">
                    <Save className="mr-2 h-4 w-4" /> {saveMut.isPending ? "Saving…" : "Save settings"}
                  </Button>
                </div>
              </div>
              {!valid && <p role="alert" className="text-sm text-rose-300">Check the limits. Maximum stake must be at least the minimum, and every value must be inside its allowed range.</p>}
            </>}
      </div>
    </PageShell>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-white/10 bg-slate-950/40 p-3"><span className="block text-[10px] uppercase tracking-wide text-slate-500">{label}</span><b className="mt-1 block truncate tabular-nums text-amber-100">{value}</b></div>;
}

function PageShell({ children, onBack }: { children: React.ReactNode; onBack: () => void }) {
  return (
    <main className="min-h-screen bg-[#0b1026] px-4 py-5 text-slate-100">
      <div className="mx-auto max-w-3xl">
        <Button variant="ghost" onClick={onBack} className="mb-4 rounded-xl text-slate-300 hover:bg-white/10 hover:text-white"><ArrowLeft className="mr-2 h-4 w-4" /> Ayan Play</Button>
        {children}
      </div>
    </main>
  );
}
