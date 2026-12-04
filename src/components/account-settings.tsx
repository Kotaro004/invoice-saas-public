"use client";

import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

type Props = { initialName: string; email: string; allowEmailChange: boolean };

export function AccountSettings({ initialName, email, allowEmailChange }: Props) {
  const [name, setName] = useState(initialName);
  const [savedName, setSavedName] = useState(initialName);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [busy, setBusy] = useState<"profile" | "password" | "email" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function updateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy("profile"); setError(""); setNotice("");
    try {
      const result = await authClient.updateUser({ name: name.trim() });
      if (result.error) throw new Error(result.error.message ?? "No se ha podido actualizar el perfil.");
      setSavedName(name.trim()); setNotice("Nombre de perfil actualizado.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Error al actualizar el perfil."); }
    finally { setBusy(null); }
  }

  async function requestEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy("email"); setError(""); setNotice("");
    try {
      const result = await authClient.changeEmail({ newEmail: newEmail.trim(), callbackURL: "/dashboard/account" });
      if (result.error) throw new Error(result.error.message ?? "No se ha podido solicitar el cambio de correo.");
      setNewEmail(""); setNotice("Solicitud enviada. Confirma el cambio desde tu correo actual y verifica después la nueva dirección.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se ha podido solicitar el cambio de correo."); }
    finally { setBusy(null); }
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy("password"); setError(""); setNotice("");
    if (newPassword.length < 12 || newPassword.length > 128) { setError("La nueva contraseña debe tener entre 12 y 128 caracteres."); setBusy(null); return; }
    if (newPassword !== confirmPassword) { setError("La confirmación no coincide con la nueva contraseña."); setBusy(null); return; }
    try {
      const result = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
      if (result.error) throw new Error(result.error.message ?? "No se ha podido cambiar la contraseña.");
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setNotice("Contraseña actualizada. Se han revocado las demás sesiones.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Error al cambiar la contraseña."); }
    finally { setBusy(null); }
  }

  return <section className="space-y-6">
    <div><h1 className="text-gradient text-3xl font-semibold tracking-tight sm:text-4xl">Mi cuenta</h1><p className="mt-2 text-sm text-zinc-300">Actualiza tu perfil y protege el acceso a tu cuenta.</p></div>
    {error && <p role="alert" className="rounded-xl border border-red-400/50 bg-red-500/10 p-4 text-sm text-red-100">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-4 text-sm text-emerald-100">{notice}</p>}
    <form onSubmit={updateProfile} className="glass rounded-2xl p-5 sm:p-7">
      <h2 className="text-lg font-semibold">Perfil</h2>
      <label className="mt-5 block text-sm">Nombre<input required minLength={1} maxLength={120} value={name} onChange={event => setName(event.target.value)} className="field mt-2" /></label>
      <label className="mt-4 block text-sm">Correo electrónico actual<input readOnly value={email} className="mt-2 w-full text-[var(--muted)] field" /></label>
      <button type="submit" disabled={busy !== null || !name.trim() || name.trim() === savedName} className="mt-5 btn btn-primary">{busy === "profile" ? "Guardando…" : "Guardar perfil"}</button>
    </form>
    {allowEmailChange ? <form onSubmit={requestEmailChange} className="glass rounded-2xl p-5 sm:p-7">
      <h2 className="text-lg font-semibold">Cambiar correo electrónico</h2>
      <label className="mt-4 block text-sm">Nueva dirección de correo<input type="email" required maxLength={254} value={newEmail} onChange={event => setNewEmail(event.target.value)} className="field mt-2" /></label>
      <p className="mt-2 text-xs text-[var(--muted)]">Primero se enviará una confirmación a tu correo actual. Después tendrás que verificar la nueva dirección; el cambio no se aplica antes de completar ambos pasos.</p>
      <button type="submit" disabled={busy !== null || !newEmail.trim() || newEmail.trim().toLowerCase() === email.toLowerCase()} className="mt-4 btn btn-ghost">{busy === "email" ? "Enviando…" : "Solicitar cambio de correo"}</button>
    </form> : <p className="rounded-xl border border-[var(--border)] p-4 text-sm text-[var(--muted)]">El cambio de correo está desactivado en el modo demo.</p>}
    <form onSubmit={updatePassword} className="glass rounded-2xl p-5 sm:p-7">
      <h2 className="text-lg font-semibold">Cambiar contraseña</h2><p className="mt-1 text-sm text-[var(--muted)]">La nueva contraseña debe tener entre 12 y 128 caracteres. Las demás sesiones se cerrarán.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">Contraseña actual<input type="password" autoComplete="current-password" required value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} className="field mt-2" /></label>
        <label className="text-sm">Nueva contraseña<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={newPassword} onChange={event => setNewPassword(event.target.value)} className="field mt-2" /></label>
        <label className="text-sm">Confirmar contraseña<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} className="field mt-2" /></label>
      </div>
      <button type="submit" disabled={busy !== null || !currentPassword || !newPassword || !confirmPassword} className="mt-5 btn btn-ghost">{busy === "password" ? "Actualizando…" : "Cambiar contraseña"}</button>
    </form>
  </section>;
}
