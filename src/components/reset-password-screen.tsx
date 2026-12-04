"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { LogoMark } from "@/components/ui/icon";

export function ResetPasswordScreen({ token, invalidLink }: { token: string | null; invalidLink: boolean }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(invalidLink || !token ? "El enlace no es válido o ha caducado. Solicita uno nuevo." : "");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setError(""); setNotice("");
    if (password.length < 12 || password.length > 128) {
      setError("La contraseña debe tener entre 12 y 128 caracteres."); return;
    }
    if (password !== confirmation) {
      setError("La confirmación no coincide con la nueva contraseña."); return;
    }
    setBusy(true);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) throw new Error(result.error.message ?? "No se ha podido restablecer la contraseña.");
      setNotice("Contraseña restablecida. Ya puedes iniciar sesión.");
      setPassword(""); setConfirmation("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se ha podido restablecer la contraseña.");
    } finally { setBusy(false); }
  }

  return (
    <main className="safe-x mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center py-10">
      <section className="glass reveal rounded-3xl p-7 shadow-2xl sm:p-10">
        <Link href="/" className="flex items-center gap-3"><LogoMark className="h-9 w-9" /><span className="font-semibold tracking-tight">Invoice SaaS</span></Link>
        <h1 className="text-gradient mt-6 text-3xl font-semibold tracking-tight">Restablecer contraseña</h1>
        <p className="mt-2 text-sm text-zinc-300">Elige una contraseña nueva para recuperar el acceso a tu cuenta.</p>
        {error && <p role="alert" className="mt-6 rounded-xl border border-red-400/50 bg-red-500/10 p-4 text-sm text-red-100">{error}</p>}
        {notice ? <div className="mt-6 space-y-4"><p role="status" className="rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-4 text-sm text-emerald-100">{notice}</p><Link href="/" className="btn btn-primary">Volver al acceso</Link></div> : token && !invalidLink && (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block text-sm">Nueva contraseña<input type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} className="field mt-2" /></label>
            <label className="block text-sm">Confirmar contraseña<input type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} className="field mt-2" /></label>
            <p className="text-xs text-[var(--muted)]">Mínimo 12 caracteres. Por seguridad, se cerrarán las demás sesiones.</p>
            <button type="submit" disabled={busy || !password || !confirmation} className="btn btn-primary w-full">{busy ? "Actualizando…" : "Guardar contraseña nueva"}</button>
          </form>
        )}
        {!token && <Link href="/" className="btn btn-ghost mt-5">Volver al acceso</Link>}
      </section>
    </main>
  );
}
