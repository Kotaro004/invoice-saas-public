"use client";

import { useState } from "react";

type Props = {
  organizationId: string;
  organizationName: string;
  role: "ADMIN" | "MEMBER";
  plan: "FREE" | "PRO";
  stripeStatus: string;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasStripeCustomer: boolean;
};

const statusLabels: Record<string, string> = {
  none: "Sin suscripción",
  active: "Activa",
  past_due: "Pago pendiente",
  trialing: "Periodo de prueba",
  canceled: "Cancelada",
  unpaid: "Impagada",
  incomplete: "Pendiente de completar",
  paused: "Pausada",
};

export function BillingSettings(props: Props) {
  const [busy, setBusy] = useState<"checkout" | "portal" | null>(null);
  const [error, setError] = useState("");
  const [organizationName, setOrganizationName] = useState(props.organizationName);
  const [savedOrganizationName, setSavedOrganizationName] = useState(props.organizationName);
  const [savingOrganization, setSavingOrganization] = useState(false);
  const [organizationNotice, setOrganizationNotice] = useState("");

  async function openBilling(action: "checkout" | "portal") {
    setBusy(action);
    setError("");
    try {
      const response = await fetch(`/api/billing/${action}`, {
        method: "POST",
        headers: { "x-organization-id": props.organizationId },
      });
      const data = await response.json() as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error ?? "No se ha podido abrir la gestión de facturación.");
      window.location.assign(data.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Error inesperado.");
      setBusy(null);
    }
  }

  const isAdmin = props.role === "ADMIN";

  async function saveOrganization(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingOrganization(true);
    setError("");
    setOrganizationNotice("");
    try {
      const response = await fetch("/api/organization", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-organization-id": props.organizationId },
        body: JSON.stringify({ name: organizationName.trim() }),
      });
      const data = await response.json() as { error?: string; organization?: { name: string } };
      if (!response.ok || !data.organization) throw new Error(data.error ?? "No se ha podido guardar la organización.");
      setOrganizationName(data.organization.name);
      setSavedOrganizationName(data.organization.name);
      setOrganizationNotice("Nombre de la organización actualizado.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Error al guardar la organización.");
    } finally {
      setSavingOrganization(false);
    }
  }
  const periodEnd = props.periodEnd ? new Intl.DateTimeFormat("es-ES", { dateStyle: "long" }).format(new Date(props.periodEnd)) : null;

  return (
    <section className="space-y-6">
      <div>
        
        <h1 className="text-gradient text-3xl font-semibold tracking-tight sm:text-4xl">Plan y facturación</h1>
        <p className="mt-2 text-sm text-zinc-300">Consulta el plan de tu organización y gestiona los pagos de forma segura con Stripe.</p>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-400/50 bg-red-500/10 p-4 text-sm text-red-100">{error}</p>}

      <form onSubmit={saveOrganization} className="glass rounded-2xl p-5 sm:p-7">
        <h2 className="font-semibold">Perfil de la organización</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Nombre interno que identifica el espacio de trabajo.</p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input aria-label="Nombre de la organización" required minLength={2} maxLength={120} value={organizationName} onChange={event => setOrganizationName(event.target.value)} disabled={!isAdmin || savingOrganization} className="field flex-1" />
          {isAdmin && <button type="submit" disabled={savingOrganization || organizationName.trim().length < 2 || organizationName.trim() === savedOrganizationName} className="btn btn-ghost">{savingOrganization ? "Guardando…" : "Guardar nombre"}</button>}
        </div>
        {organizationNotice && <p role="status" className="mt-3 text-sm text-emerald-300">{organizationNotice}</p>}
        {!isAdmin && <p className="mt-3 text-xs text-[var(--muted)]">Solo un administrador puede cambiar el nombre.</p>}
      </form>

      <div className="glass rounded-2xl p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-[var(--muted)]">Plan actual</p>
            <h2 className="mt-1 text-2xl font-semibold">{props.plan}</h2>
            <p className="mt-2 text-sm text-zinc-300">{props.plan === "PRO" ? "Facturas sin límite mensual · Hasta 5 miembros" : "Hasta 5 facturas al mes · 1 miembro"}</p>
          </div>
          <span className="rounded-full border border-[var(--border)] px-3 py-1 text-sm">{statusLabels[props.stripeStatus] ?? props.stripeStatus}</span>
        </div>
        {periodEnd && <p className="mt-5 text-sm text-[var(--muted)]">{props.cancelAtPeriodEnd ? "El acceso Pro está previsto hasta" : "Fin del periodo actual:"} {periodEnd}</p>}
        {props.cancelAtPeriodEnd && <p className="mt-3 rounded-lg bg-amber-400/10 p-3 text-sm text-amber-100">La renovación está cancelada. El plan efectivo cambiará según la fecha de fin del periodo.</p>}
        <div className="mt-6 flex flex-wrap gap-3">
          {isAdmin && props.plan === "FREE" && <button type="button" disabled={busy !== null} onClick={() => openBilling("checkout")} className="btn btn-primary">{busy === "checkout" ? "Abriendo Stripe…" : "Pasar a Pro"}</button>}
          {isAdmin && props.hasStripeCustomer && <button type="button" disabled={busy !== null} onClick={() => openBilling("portal")} className="btn btn-ghost">{busy === "portal" ? "Abriendo portal…" : "Gestionar suscripción y pagos"}</button>}
          {!isAdmin && <p className="text-sm text-[var(--muted)]">Solo un administrador de la organización puede modificar la suscripción.</p>}
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border)] p-5">
        <h2 className="font-semibold">Límites del plan</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <div><dt className="text-sm text-[var(--muted)]">Facturas mensuales</dt><dd className="mt-1 text-lg font-medium">{props.plan === "PRO" ? "Sin límite" : "5"}</dd></div>
          <div><dt className="text-sm text-[var(--muted)]">Miembros de la organización</dt><dd className="mt-1 text-lg font-medium">{props.plan === "PRO" ? "5" : "1"}</dd></div>
        </dl>
      </div>
      <p className="text-xs leading-5 text-[var(--muted)]">Los pagos y datos de tarjeta se gestionan en Stripe. La aplicación no almacena los datos completos de tu tarjeta. La disponibilidad de Pro depende de la configuración de facturación del entorno.</p>
    </section>
  );
}
