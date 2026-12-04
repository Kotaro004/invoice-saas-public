"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type OrganizationOption = {
  organizationId: string;
  role: "ADMIN" | "MEMBER";
  organization: { name: string };
};

export function OrganizationSwitcher({
  organizations,
  activeOrganizationId,
}: {
  organizations: OrganizationOption[];
  activeOrganizationId: string;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(activeOrganizationId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function changeOrganization(organizationId: string) {
    if (!organizationId || organizationId === selectedId || busy) return;
    const previousId = selectedId;
    setSelectedId(organizationId);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/organizations/active", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ organizationId }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "No se pudo cambiar de organización.");
      router.refresh();
    } catch (cause) {
      setSelectedId(previousId);
      setError(cause instanceof Error ? cause.message : "No se pudo cambiar de organización.");
    } finally {
      setBusy(false);
    }
  }

  if (organizations.length < 2) {
    const current = organizations[0];
    return current ? <span className="truncate text-xs text-zinc-400" title={current.organization.name}>{current.organization.name}</span> : null;
  }

  return <div className="flex w-full min-w-0 flex-col gap-1">
    <label htmlFor="active-organization" className="sr-only">Organización activa</label>
    <select
      id="active-organization"
      aria-label="Cambiar organización activa"
      value={selectedId}
      disabled={busy}
      onChange={event => changeOrganization(event.target.value)}
      className="field min-h-10 w-full max-w-full py-1.5 text-sm disabled:opacity-60"
    >
      {organizations.map(item => <option key={item.organizationId} value={item.organizationId}>{item.organization.name} · {item.role === "ADMIN" ? "Admin" : "Miembro"}</option>)}
    </select>
    {error && <span role="alert" className="text-xs text-red-300">{error}</span>}
  </div>;
}
