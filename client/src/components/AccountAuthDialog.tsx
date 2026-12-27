import { Button } from "@/components/ui/button";
import { signInWithEmail, signInWithUsername, signUpWithEmail } from "@/lib/account-auth";
import { LockKeyhole, Mail, UserRound, X } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";

export function AccountAuthDialog({ open, onClose, onSuccess }: { open: boolean; onClose: () => void; onSuccess: () => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [identifierMode, setIdentifierMode] = useState<"email" | "username">("email");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        await signUpWithEmail({ name: name.trim(), email: email.trim(), username: username.trim(), password });
        toast.success("Account created. You are signed in.");
      } else if (identifierMode === "email") {
        await signInWithEmail(email.trim(), password);
        toast.success("Signed in successfully.");
      } else {
        await signInWithUsername(username.trim(), password);
        toast.success("Signed in successfully.");
      }
      setPassword("");
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not complete account request");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Ayan Play account">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#101735] p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-200">Ayan Play account</p>
            <h2 className="mt-1 text-2xl font-black">{mode === "signin" ? "Sign in to play" : "Create your account"}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">Virtual points only. Better Auth protects your session with an HttpOnly cookie.</p>
          </div>
          <Button size="icon" variant="ghost" onClick={onClose} className="text-white hover:bg-white/10" aria-label="Close"><X /></Button>
        </div>

        <div className="mt-5 grid grid-cols-2 rounded-xl bg-white/5 p-1 text-sm font-bold">
          <button type="button" onClick={() => setMode("signin")} className={`rounded-lg px-3 py-2 ${mode === "signin" ? "bg-amber-400 text-slate-950" : "text-slate-300"}`}>Sign in</button>
          <button type="button" onClick={() => setMode("signup")} className={`rounded-lg px-3 py-2 ${mode === "signup" ? "bg-amber-400 text-slate-950" : "text-slate-300"}`}>Register</button>
        </div>

        {mode === "signin" && <div className="mt-4 flex gap-2 text-xs font-bold">
          <button type="button" onClick={() => setIdentifierMode("email")} className={`rounded-full px-3 py-1.5 ${identifierMode === "email" ? "bg-sky-400 text-slate-950" : "bg-white/10 text-slate-300"}`}><Mail className="mr-1 inline h-3.5 w-3.5" />Email</button>
          <button type="button" onClick={() => setIdentifierMode("username")} className={`rounded-full px-3 py-1.5 ${identifierMode === "username" ? "bg-sky-400 text-slate-950" : "bg-white/10 text-slate-300"}`}><UserRound className="mr-1 inline h-3.5 w-3.5" />Username</button>
        </div>}

        <form onSubmit={submit} className="mt-4 space-y-3">
          {mode === "signup" && <label className="block text-sm font-semibold text-slate-200">Display name<input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-slate-950/70 px-3 text-white outline-none focus:border-amber-300" /></label>}
          {(mode === "signup" || identifierMode === "email") && <label className="block text-sm font-semibold text-slate-200">Email<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-slate-950/70 px-3 text-white outline-none focus:border-amber-300" /></label>}
          {(mode === "signup" || identifierMode === "username") && <label className="block text-sm font-semibold text-slate-200">Username<input required minLength={3} maxLength={32} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-slate-950/70 px-3 text-white outline-none focus:border-amber-300" /></label>}
          <label className="block text-sm font-semibold text-slate-200"><LockKeyhole className="mr-1 inline h-4 w-4 text-amber-300" />Password<input required type="password" minLength={10} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signin" ? "current-password" : "new-password"} className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-slate-950/70 px-3 text-white outline-none focus:border-amber-300" /><span className="mt-1 block text-[11px] font-normal text-slate-500">Use at least 10 characters. Do not reuse a sensitive password.</span></label>
          <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-amber-400 font-black text-slate-950 hover:bg-amber-300 disabled:opacity-60">{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}</Button>
        </form>
        <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-500">No app download is required. Mobile Chrome can use this site directly; Add to Home Screen remains optional.</p>
      </div>
    </div>
  );
}
