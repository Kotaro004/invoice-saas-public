"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Member = { userId: string; role: "ADMIN" | "MEMBER"; createdAt: string; user: { name: string; email: string } };
type Payload = { members: Member[]; plan: "FREE" | "PRO"; memberLimit: number; error?: string };

export function TeamManager({ organizationId, currentUserId }: { organizationId: string; currentUserId: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/members", { headers: { "x-organization-id": organizationId }, cache: "no-store" });
    const payload = await response.json() as Payload;
    if (!response.ok) throw new Error(payload.error ?? "No se pudo cargar el equipo.");
    setData(payload);
  }, [organizationId]);

  useEffect(() => { load().catch(() => setError("No se pudo cargar el equipo.")); }, [load]);

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/members", { method: "POST", headers: { "content-type": "application/json", "x-organization-id": organizationId }, body: JSON.stringify({ email }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "No se pudo añadir al miembro.");
      setEmail(""); setNotice("Miembro añadido correctamente."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo añadir al miembro."); }
    finally { setBusy(false); }
  }

  async function updateRole(member: Member, role: Member["role"]) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/members", { method: "PATCH", headers: { "content-type": "application/json", "x-organization-id": organizationId }, body: JSON.stringify({ userId: member.userId, role }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "No se pudo cambiar el rol.");
      setNotice("Permisos actualizados."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo cambiar el rol."); }
    finally { setBusy(false); }
  }

  async function removeMember(member: Member) {
    if (!window.confirm(`¿Eliminar a ${member.user.name} de esta organización? Su cuenta y sus datos personales no se eliminarán.`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/members?userId=${encodeURIComponent(member.userId)}`, { method: "DELETE", headers: { "x-organization-id": organizationId } });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "No se pudo eliminar al miembro.");
      setNotice("Miembro eliminado de la organización."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo eliminar al miembro."); }
    finally { setBusy(false); }
  }

  return <section className="space-y-6">
    <div className="glass rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Equipo de la organización</h2><p className="mt-1 text-sm text-[var(--muted)]">Gestiona quién puede acceder a este espacio de trabajo.</p></div>
        {data && <span className="rounded-full border border-[var(--border)] px-3 py-1 text-xs text-zinc-300">{data.plan} · {data.members.length}/{data.memberLimit} miembros</span>}
      </div>
      <form onSubmit={addMember} className="mt-6 flex flex-col gap-3 sm:flex-row">
        <label className="sr-only" htmlFor="member-email">Correo de una cuenta existente</label>
        <input id="member-email" type="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="correo@ejemplo.com" className="field min-w-0 flex-1" />
        <button disabled={busy || !data || data.members.length >= data.memberLimit} className="btn btn-primary">{busy ? "Procesando…" : "Añadir miembro"}</button>
      </form>
      <p className="mt-2 text-xs text-[var(--muted)]">Solo puedes añadir cuentas que ya estén registradas. Se incorporan como miembros, sin permisos de administración.</p>
      {data && data.members.length >= data.memberLimit && <p className="mt-3 text-sm text-amber-200">Has alcanzado el límite de tu plan. Consulta Plan y facturación para ampliar el equipo.</p>}
      {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
      {notice && <p role="status" className="mt-4 text-sm text-emerald-300">{notice}</p>}
    </div>
    <div className="overflow-hidden glass rounded-2xl">
      <div className="border-b border-[var(--border)] px-5 py-4"><h3 className="font-semibold">Miembros ({data?.members.length ?? "…" })</h3></div>
      {!data ? <p className="p-5 text-sm text-[var(--muted)]">Cargando miembros…</p> : data.members.length === 0 ? <p className="p-5 text-sm text-[var(--muted)]">Todavía no hay miembros.</p> : <ul className="divide-y divide-[var(--border)]">
        {data.members.map(member => <li key={member.userId} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><p className="truncate font-medium">{member.user.name}{member.userId === currentUserId ? " (tú)" : ""}</p><p className="truncate text-sm text-[var(--muted)]">{member.user.email}</p><p className="mt-1 text-xs text-[var(--muted)]">Miembro desde {new Date(member.createdAt).toLocaleDateString("es-ES")}</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor={`role-${member.userId}`}>Rol de {member.user.name}</label>
            <select id={`role-${member.userId}`} value={member.role} disabled={busy} onChange={event => updateRole(member, event.target.value as Member["role"])} className="field w-auto min-h-10 py-1.5 text-sm">
              <option value="ADMIN">Administrador</option><option value="MEMBER">Miembro</option>
            </select>
            <button type="button" disabled={busy} onClick={() => removeMember(member)} className="btn btn-danger btn-sm">Eliminar</button>
          </div>
        </li>)}
      </ul>}
    </div>
  </section>;
}
