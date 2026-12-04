"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Icon, LogoMark } from "@/components/ui/icon";
import { stagger } from "@/components/ui/stagger";

type Mode = "login" | "register" | "forgot";

class UserFacingAuthError extends Error {}

function translateAuthError(error: { code?: string; message?: string } | null | undefined, fallback: string) {
  const code = error?.code?.toUpperCase() ?? "";
  const message = error?.message?.toLowerCase() ?? "";
  if (code.includes("INVALID_EMAIL") || message.includes("invalid email")) return "Introduce una dirección de correo válida.";
  if (code.includes("USER_NOT_FOUND") || code.includes("INVALID_EMAIL_OR_PASSWORD") || message.includes("invalid email or password") || message.includes("invalid password")) return "El correo o la contraseña no son correctos.";
  if (code.includes("EMAIL_ALREADY_EXISTS") || message.includes("already exists")) return "Ya existe una cuenta con ese correo electrónico.";
  if (code.includes("PASSWORD_TOO_SHORT") || message.includes("password is too short")) return "La contraseña debe tener al menos 12 caracteres.";
  if (code.includes("PASSWORD_TOO_LONG") || message.includes("password is too long")) return "La contraseña supera la longitud permitida.";
  if (code.includes("EMAIL_NOT_VERIFIED") || message.includes("email not verified")) return "Debes confirmar tu correo antes de iniciar sesión.";
  if (code.includes("RATE_LIMIT") || message.includes("too many") || message.includes("rate limit")) return "Has realizado demasiados intentos. Espera un momento y vuelve a intentarlo.";
  if (code.includes("INVALID_CREDENTIALS")) return "El correo o la contraseña no son correctos.";
  if (code.includes("PASSWORD_RESET_DISABLED") || message.includes("recuperación por correo está desactivada")) return "La recuperación de contraseña está desactivada en el modo demo.";
  return fallback;
}

export function AuthScreen({ demoMode }: { demoMode: boolean }) {
  const { data: session, isPending } = authClient.useSession();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "forgot") {
        const result = await authClient.requestPasswordReset({
          email: email.trim(),
          redirectTo: new URL("/reset-password", window.location.origin).toString(),
        });
        if (result.error) throw new UserFacingAuthError(translateAuthError(result.error, "No se ha podido solicitar el restablecimiento."));
        setNotice("Si existe una cuenta con ese correo, recibirás un enlace para restablecer la contraseña.");
      } else if (mode === "register") {
        const result = await authClient.signUp.email({ name: name.trim(), email: email.trim(), password });
        if (result.error) throw new UserFacingAuthError(translateAuthError(result.error, "No se pudo crear la cuenta. Inténtalo de nuevo."));
        setNotice(demoMode ? "Cuenta creada. Ya puedes iniciar sesión." : "Revisa tu correo para confirmar la cuenta.");
        setMode("login");
      } else {
        const result = await authClient.signIn.email({ email: email.trim(), password });
        if (result.error) throw new UserFacingAuthError(translateAuthError(result.error, "No se pudo iniciar sesión. Comprueba tus credenciales e inténtalo de nuevo."));
        window.location.assign("/dashboard");
      }
    } catch (cause) {
      setError(cause instanceof UserFacingAuthError ? cause.message : "No se ha podido completar la operación. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError("");
    try {
      const result = await authClient.signOut();
      if (result.error) throw new UserFacingAuthError(translateAuthError(result.error, "No se pudo cerrar la sesión. Inténtalo de nuevo."));
      window.location.assign("/");
    } catch (cause) {
      setError(cause instanceof UserFacingAuthError ? cause.message : "No se pudo cerrar la sesión. Inténtalo de nuevo.");
      setBusy(false);
    }
  }

  const switchMode = (next: Mode) => {
    setMode(next);
    setError("");
    setNotice("");
  };
  const tab = (active: boolean) => `min-h-11 flex-1 rounded-lg px-3 text-sm font-medium transition-colors ${active ? "bg-violet-400/25 text-white shadow-[inset_0_0_0_1px_rgba(167,139,250,0.45)]" : "text-zinc-300"}`;

  return (
    <main className="safe-x mx-auto flex min-h-dvh w-full max-w-6xl flex-col justify-center py-8 sm:px-8">
      {demoMode && (
        <div className="reveal mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-300/40 bg-violet-300/10 px-4 py-3 text-sm" style={stagger(0)}>
          <span className="flex items-center gap-2 font-semibold text-violet-100"><span className="live-dot h-2 w-2 rounded-full bg-emerald-400" />Demo, modo test</span>
          <span className="text-zinc-200">No introduzcas datos reales ni información bancaria.</span>
        </div>
      )}

      <section className="grid items-center gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
        <div className="reveal" style={stagger(1)}>
          <div className="mb-6 flex items-center gap-3 sm:mb-8">
            <LogoMark className="h-10 w-10" />
            <span className="text-lg font-semibold tracking-tight">Invoice SaaS</span>
          </div>
          <h1 className="text-gradient max-w-xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">Factura en minutos. Cobra sin perseguir a nadie.</h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-zinc-300">Crea facturas y presupuestos con el IVA calculado al instante, descarga el PDF y sigue qué está pagado y qué está pendiente.</p>

          <div className="float glass mt-10 hidden max-w-md rounded-2xl p-5 shadow-[0_30px_80px_-30px_rgba(139,92,246,0.7)] md:block" aria-hidden="true">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">F-2026-0042</p>
                <p className="text-xs text-[var(--muted)]">Estudio Lumbre</p>
              </div>
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-200">Pagada</span>
            </div>
            <hr className="hairline my-4" />
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-[var(--muted)]">Diseño de identidad</span><span className="font-numeric">1.200,00 €</span></div>
              <div className="flex justify-between"><span className="text-[var(--muted)]">IVA 21 %</span><span className="font-numeric">252,00 €</span></div>
            </div>
            <div className="mt-4 flex items-end justify-between">
              <span className="text-sm text-[var(--muted)]">Total</span>
              <span className="text-gradient font-numeric text-2xl font-semibold">1.452,00 €</span>
            </div>
          </div>

          <p className="mt-8 hidden items-center gap-2 text-sm text-[var(--muted)] md:flex"><Icon name="check" className="h-4 w-4 text-violet-300" />Cada organización tiene sus datos aislados.</p>
        </div>

        <div className="glass reveal rounded-3xl p-6 shadow-2xl sm:p-9" style={stagger(2)}>
          {isPending ? <p role="status" className="text-sm text-zinc-200">Comprobando sesión…</p> : session?.user ? (
            <div className="space-y-5">
              <h2 className="text-2xl font-semibold">Sesión iniciada</h2>
              <p className="text-sm text-zinc-200">Has iniciado sesión como {session.user.email}.</p>
              <Link href="/dashboard" className="btn btn-primary w-full">Ir al panel</Link>
              <button type="button" onClick={logout} disabled={busy} className="btn btn-ghost w-full">{busy ? "Cerrando sesión…" : "Cerrar sesión"}</button>
            </div>
          ) : (
            <>
              {mode !== "forgot" && <div className="mb-6 flex gap-1 rounded-xl border border-[var(--border)] bg-black/25 p-1" role="group" aria-label="Tipo de acceso">
                <button type="button" onClick={() => switchMode("login")} aria-pressed={mode === "login"} className={tab(mode === "login")}>Iniciar sesión</button>
                <button type="button" onClick={() => switchMode("register")} aria-pressed={mode === "register"} className={tab(mode === "register")}>Crear cuenta</button>
              </div>}
              <h2 className="text-2xl font-semibold">{mode === "forgot" ? "Recuperar contraseña" : mode === "login" ? "Bienvenido de nuevo" : "Crea tu cuenta"}</h2>
              <p className="mt-2 text-sm text-zinc-300">{mode === "forgot" ? "Te enviaremos un enlace si existe una cuenta asociada a ese correo." : mode === "login" ? "Introduce tus credenciales para continuar." : "Regístrate para crear tu espacio de trabajo."}</p>
              <form onSubmit={submit} className="mt-6 space-y-4">
                {mode === "register" && <div><label htmlFor="name" className="mb-1.5 block text-sm font-medium">Nombre</label><input id="name" name="name" autoComplete="name" required value={name} onChange={e => setName(e.target.value)} className="field" /></div>}
                <div><label htmlFor="email" className="mb-1.5 block text-sm font-medium">Correo electrónico</label><input id="email" name="email" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} className="field" /></div>
                {mode !== "forgot" && <div><label htmlFor="password" className="mb-1.5 block text-sm font-medium">Contraseña</label><input id="password" name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={12} maxLength={128} required value={password} onChange={e => setPassword(e.target.value)} className="field" /><p className="mt-1.5 text-xs text-[var(--muted)]">Mínimo 12 caracteres.</p></div>}
                {error && <p role="alert" className="toast-in rounded-lg border border-red-400/50 bg-red-500/15 p-3 text-sm text-red-100">{error}</p>}
                {notice && <p role="status" className="toast-in rounded-lg border border-emerald-400/50 bg-emerald-500/15 p-3 text-sm text-emerald-100">{notice}</p>}
                <button type="submit" disabled={busy} className="btn btn-primary w-full">{busy ? <><span className="spinner" />Procesando…</> : mode === "forgot" ? "Enviar enlace" : mode === "login" ? "Iniciar sesión" : "Crear cuenta"}</button>
                {mode === "login" && <button type="button" onClick={() => switchMode("forgot")} className="w-full py-2 text-sm text-violet-200">¿Has olvidado tu contraseña?</button>}
                {mode === "forgot" && <button type="button" onClick={() => switchMode("login")} className="w-full py-2 text-sm text-violet-200">Volver a iniciar sesión</button>}
              </form>
            </>
          )}
          {error && session?.user && <p role="alert" className="mt-4 text-sm text-red-100">{error}</p>}
        </div>
      </section>
    </main>
  );
}
