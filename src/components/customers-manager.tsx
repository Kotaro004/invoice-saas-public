"use client";

import { FormEvent, useMemo, useState } from "react";

export type CustomerView = {
  id: string;
  name: string;
  email: string | null;
  createdAt: string;
};

type Props = {
  organizationId: string;
  initialCustomers: CustomerView[];
};

type FormMode = "create" | "edit";

async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json() as { error?: string };
    const messages: Record<string, string> = {
      "Se requiere autenticación.": "Tu sesión ha caducado. Inicia sesión de nuevo.",
      "Falta el encabezado x-organization-id.": "No se ha podido identificar tu organización.",
      "No perteneces a esta organización.": "No tienes acceso a esta organización.",
      "Cliente no encontrado.": "El cliente ya no existe o no tienes acceso a él.",
      "Datos de cliente no válidos.": "Revisa el nombre y el correo electrónico.",
      "El cuerpo JSON no es válido.": "Los datos enviados no son válidos.",
      "No se puede eliminar un cliente asociado a documentos.": "No puedes eliminar un cliente que ya tiene documentos asociados.",
    };
    return body.error ? messages[body.error] ?? fallback : fallback;
  } catch {
    return fallback;
  }
}

export function CustomersManager({ organizationId, initialCustomers }: Props) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<FormMode>("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const visibleCustomers = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("es");
    if (!normalized) return customers;
    return customers.filter((customer) =>
      customer.name.toLocaleLowerCase("es").includes(normalized)
      || customer.email?.toLocaleLowerCase("es").includes(normalized),
    );
  }, [customers, query]);

  async function refreshCustomers(): Promise<boolean> {
    const response = await fetch("/api/customers", {
      headers: { "x-organization-id": organizationId },
      cache: "no-store",
    });
    if (!response.ok) {
      setError(await readError(response, "No se ha podido actualizar la lista de clientes."));
      return false;
    }
    const body = await response.json() as { customers: CustomerView[] };
    setCustomers(body.customers);
    return true;
  }

  function openCreateForm() {
    setFormMode("create");
    setEditingId(null);
    setName("");
    setEmail("");
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  function openEditForm(customer: CustomerView) {
    setFormMode("edit");
    setEditingId(customer.id);
    setName(customer.name);
    setEmail(customer.email ?? "");
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingId(null);
    setName("");
    setEmail("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(formMode === "create" ? "/api/customers" : `/api/customers/${editingId}`, {
        method: formMode === "create" ? "POST" : "PATCH",
        headers: {
          "content-type": "application/json",
          "x-organization-id": organizationId,
        },
        body: JSON.stringify({ name: name.trim(), email: email.trim() }),
      });
      if (!response.ok) {
        setError(await readError(response, "No se han podido guardar los datos del cliente."));
        return;
      }
      const refreshed = await refreshCustomers();
      if (!refreshed) return;
      closeForm();
      setNotice(formMode === "create" ? "Cliente creado correctamente." : "Cliente actualizado correctamente.");
    } catch {
      setError("No se ha podido conectar con el servidor. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  async function removeCustomer(customer: CustomerView) {
    if (!window.confirm(`¿Eliminar a ${customer.name}? Esta acción no se puede deshacer.`)) return;
    setBusyId(customer.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/customers/${customer.id}`, {
        method: "DELETE",
        headers: { "x-organization-id": organizationId },
      });
      if (!response.ok) {
        setError(await readError(response, "No se ha podido eliminar el cliente."));
        return;
      }
      if (await refreshCustomers()) setNotice("Cliente eliminado correctamente.");
    } catch {
      setError("No se ha podido conectar con el servidor. Inténtalo de nuevo.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-labelledby="customers-title">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          
          <h1 id="customers-title" className="text-gradient text-3xl font-semibold tracking-tight sm:text-4xl">Clientes</h1>
          <p className="mt-2 text-sm text-zinc-300">Administra los datos de tus clientes.</p>
        </div>
        <button type="button" onClick={openCreateForm} className="btn btn-primary">
          Añadir cliente
        </button>
      </div>

      {error && <p role="alert" className="mb-5 rounded-xl border border-red-400/50 bg-red-500/10 p-4 text-sm text-red-100">{error}</p>}
      {notice && <p role="status" className="mb-5 rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-4 text-sm text-emerald-100">{notice}</p>}

      {formOpen && (
        <form onSubmit={submit} className="mb-8 grid gap-4 glass rounded-2xl p-5 sm:grid-cols-2 sm:p-6">
          <div className="sm:col-span-2">
            <h2 className="text-lg font-semibold">{formMode === "create" ? "Nuevo cliente" : "Editar cliente"}</h2>
            <p className="mt-1 text-sm text-zinc-300">El nombre es obligatorio. El correo es opcional.</p>
          </div>
          <div>
            <label htmlFor="customer-name" className="mb-2 block text-sm font-medium">Nombre</label>
            <input id="customer-name" name="name" required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className="field" />
          </div>
          <div>
            <label htmlFor="customer-email" className="mb-2 block text-sm font-medium">Correo electrónico</label>
            <input id="customer-email" name="email" type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="field" />
          </div>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button type="submit" disabled={busy} className="btn btn-primary">{busy ? "Guardando…" : "Guardar cliente"}</button>
            <button type="button" onClick={closeForm} disabled={busy} className="btn btn-ghost">Cancelar</button>
          </div>
        </form>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-300">{customers.length} {customers.length === 1 ? "cliente" : "clientes"}</p>
        <label className="w-full sm:max-w-xs">
          <span className="sr-only">Buscar clientes</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre o correo…" className="field" />
        </label>
      </div>

      {visibleCustomers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] px-6 py-14 text-center">
          <h2 className="text-lg font-semibold">{customers.length === 0 ? "Todavía no tienes clientes" : "No hay resultados"}</h2>
          <p className="mt-2 text-sm text-zinc-300">{customers.length === 0 ? "Añade tu primer cliente para empezar a gestionar tu cartera." : "Prueba con otro nombre o dirección de correo."}</p>
          {customers.length === 0 && <button type="button" onClick={openCreateForm} className="mt-5 btn btn-primary btn-sm">Añadir primer cliente</button>}
        </div>
      ) : (
        <div className="overflow-hidden glass rounded-2xl">
          <ul className="divide-y divide-[var(--border)]">
            {visibleCustomers.map((customer) => (
              <li key={customer.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="min-w-0">
                  <p className="truncate font-medium text-white">{customer.name}</p>
                  <p className="mt-1 truncate text-sm text-zinc-300">{customer.email || "Sin correo electrónico"}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => openEditForm(customer)} className="btn btn-ghost btn-sm">Editar</button>
                  <button type="button" onClick={() => removeCustomer(customer)} disabled={busyId === customer.id} className="btn btn-danger btn-sm">{busyId === customer.id ? "Eliminando…" : "Eliminar"}</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
