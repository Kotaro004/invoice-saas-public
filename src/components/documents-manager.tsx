"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { formatCentsForInput, parseMoneyToCents } from "@/lib/billing/parse-money-input";
import { Icon } from "@/components/ui/icon";
import { StatusBadge } from "@/components/ui/status-badge";
import { stagger } from "@/components/ui/stagger";

type CustomerOption = { id: string; name: string; email: string | null };
type ProductOption = { id: string; name: string; unitPriceCents: number; taxRateId: string | null; taxPercentage: string };
type TaxOption = { id: string; name: string; percentage: string };
type LineInput = { description: string; quantity: string; unitPriceCents: number; taxPercentage: string; unitPriceInput?: string };
export type DocumentView = {
  id: string; type: "INVOICE" | "QUOTE"; status: string; documentNumber: string | null;
  customerId: string; customerNameSnapshot: string; customerEmailSnapshot: string | null;
  issueDate: string; dueDate: string | null; currency: string; notes: string | null;
  subtotalCents: number; taxTotalCents: number; totalCents: number; createdAt: string;
  lines: LineInput[];
};
type Props = {
  organizationId: string; initialDocuments: DocumentView[]; initialCreateType?: "QUOTE" | "INVOICE";
  customers: CustomerOption[]; products: ProductOption[]; taxRates: TaxOption[];
};
type Filter = "ALL" | "QUOTE" | "INVOICE";
const emptyLine = (): LineInput => ({ description: "", quantity: "1", unitPriceCents: 0, taxPercentage: "21", unitPriceInput: "0,00" });
const dateInput = (value?: string | null) => value ? new Date(value).toISOString().slice(0, 10) : "";
const money = (cents: number, currency = "EUR") => new Intl.NumberFormat("es-ES", { style: "currency", currency }).format(cents / 100);

async function responseError(response: Response, fallback: string) {
  try {
    const body = await response.json() as { error?: string };
    const known: Record<string, string> = {
      "Monthly invoice limit reached for the Free plan.": "Has alcanzado el límite mensual de facturas del plan Free.",
      "Only draft documents can be edited.": "Solo puedes editar documentos en borrador.",
      "Document cannot be issued from its current state.": "El documento no puede emitirse desde su estado actual.",
      "Only sent quotes can be accepted.": "Solo puedes aceptar presupuestos enviados.",
      "The document has no customer email address.": "El cliente no tiene un correo electrónico guardado en este documento.",
      "Only issued documents can be emailed.": "Solo se pueden enviar documentos emitidos.",
    };
    return body.error ? known[body.error] ?? body.error : fallback;
  } catch { return fallback; }
}

export function DocumentsManager({ organizationId, initialDocuments, initialCreateType, customers, products, taxRates }: Props) {
  const [documents, setDocuments] = useState(initialDocuments);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [sort, setSort] = useState<"NEWEST" | "OLDEST" | "AMOUNT">("NEWEST");
  const [editing, setEditing] = useState<DocumentView | null>(null);
  const [creating, setCreating] = useState(Boolean(initialCreateType));
  const [docType, setDocType] = useState<"QUOTE" | "INVOICE">(initialCreateType ?? "QUOTE");
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const [issueDate, setIssueDate] = useState(dateInput(new Date().toISOString()));
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineInput[]>([emptyLine()]);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const editorOpen = creating || editing !== null;

  // Lock page scroll behind the editor sheet.
  useEffect(() => {
    if (!editorOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [editorOpen]);

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("es");
    return documents.filter((doc) => (filter === "ALL" || doc.type === filter)
      && (!q || [doc.documentNumber, doc.customerNameSnapshot, doc.notes].some((v) => v?.toLocaleLowerCase("es").includes(q))))
      .sort((a, b) => sort === "AMOUNT" ? b.totalCents - a.totalCents : sort === "OLDEST"
        ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt));
  }, [documents, filter, query, sort]);

  const totals = useMemo(() => ({
    quotes: documents.filter((d) => d.type === "QUOTE").length,
    invoices: documents.filter((d) => d.type === "INVOICE").length,
    pending: documents.filter((d) => ["SENT", "ISSUED", "OVERDUE"].includes(d.status)).reduce((n, d) => n + d.totalCents, 0),
  }), [documents]);

  function headers(json = false): HeadersInit {
    return { ...(json ? { "content-type": "application/json" } : {}), "x-organization-id": organizationId };
  }
  async function refresh() {
    const response = await fetch("/api/documents", { headers: headers(), cache: "no-store" });
    if (!response.ok) throw new Error(await responseError(response, "No se han podido cargar los documentos."));
    const body = await response.json() as { documents: DocumentView[] };
    setDocuments(body.documents);
  }
  function resetEditor() {
    setEditing(null); setCreating(false); setCustomerId(customers[0]?.id ?? "");
    setDocType("QUOTE"); setIssueDate(dateInput(new Date().toISOString())); setDueDate(""); setNotes(""); setLines([emptyLine()]);
  }
  function openCreate(type: "QUOTE" | "INVOICE") {
    resetEditor(); setDocType(type); setCreating(true); setError(""); setNotice("");
  }
  function openEdit(doc: DocumentView) {
    if (doc.status !== "DRAFT") return;
    setEditing(doc); setCreating(false); setDocType(doc.type); setCustomerId(doc.customerId);
    setIssueDate(dateInput(doc.issueDate)); setDueDate(dateInput(doc.dueDate)); setNotes(doc.notes ?? "");
    setLines(doc.lines.length ? doc.lines.map((line) => ({ ...line, quantity: String(line.quantity), taxPercentage: String(line.taxPercentage), unitPriceInput: formatCentsForInput(line.unitPriceCents) })) : [emptyLine()]);
    setError(""); setNotice("");
  }
  function addLine() { setLines((current) => [...current, emptyLine()]); }
  function updateLine(index: number, patch: Partial<LineInput>) {
    setLines((current) => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  }
  const linePriceCents = (line: LineInput) => parseMoneyToCents(line.unitPriceInput ?? formatCentsForInput(line.unitPriceCents));
  const estimated = lines.reduce((sum, line) => {
    const subtotal = Math.round(Number(line.quantity || 0) * (linePriceCents(line) ?? 0));
    return sum + subtotal + Math.round(subtotal * Number(line.taxPercentage || 0) / 100);
  }, 0);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    if (!lines.every((line) => linePriceCents(line) !== null)) {
      setError("Introduce un precio válido con un máximo de dos decimales. Puedes usar coma o punto.");
      setBusy(false);
      return;
    }
    try {
      const payload = { ...(creating ? { type: docType } : {}), customerId, issueDate: new Date(issueDate + "T00:00:00.000Z").toISOString(),
        dueDate: dueDate ? new Date(dueDate + "T00:00:00.000Z").toISOString() : null, currency: "EUR", notes: notes.trim() || null,
        lines: lines.map((line) => ({ description: line.description.trim(), quantity: line.quantity, unitPriceCents: linePriceCents(line)!, taxPercentage: line.taxPercentage })) };
      const response = await fetch(creating ? "/api/documents" : `/api/documents/${editing?.id}`, {
        method: creating ? "POST" : "PATCH", headers: headers(true), body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(await responseError(response, "No se ha podido guardar el documento."));
      await refresh(); resetEditor(); setNotice(creating ? "Documento creado como borrador." : "Borrador actualizado correctamente.");
    } catch (e) { setError(e instanceof Error ? e.message : "Error al guardar el documento."); }
    finally { setBusy(false); }
  }

  async function act(doc: DocumentView, action: string, method = "POST") {
    setBusyId(doc.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/documents/${doc.id}/${action}`, { method, headers: headers() });
      if (!response.ok) throw new Error(await responseError(response, "No se ha podido completar la operación."));
      if (action === "pdf") {
        const blob = await response.blob(); const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${doc.documentNumber ?? doc.id}.pdf`;
        anchor.click(); URL.revokeObjectURL(url);
      } else if (action === "email") setNotice("Documento añadido a la cola de envío.");
      else setNotice("Operación completada correctamente.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Error al completar la operación."); }
    finally { setBusyId(null); }
  }

  async function removeDraft(doc: DocumentView) {
    if (!window.confirm("¿Eliminar este borrador? Esta acción no se puede deshacer.")) return;
    setBusyId(doc.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/documents/${doc.id}`, { method: "DELETE", headers: headers() });
      if (!response.ok) throw new Error(await responseError(response, "No se ha podido eliminar el borrador."));
      await refresh(); setNotice("Borrador eliminado.");
    } catch (e) { setError(e instanceof Error ? e.message : "Error al eliminar."); }
    finally { setBusyId(null); }
  }

  const lineTotal = (line: LineInput) => Math.round(Number(line.quantity || 0) * (linePriceCents(line) ?? 0) * (1 + Number(line.taxPercentage || 0) / 100));
  const filters: Array<{ value: Filter; label: string }> = [{ value: "ALL", label: "Todos" }, { value: "QUOTE", label: "Presupuestos" }, { value: "INVOICE", label: "Facturas" }];

  return <section aria-labelledby="documents-title">
    <div className="reveal mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8" style={stagger(0)}>
      <div>
        <h1 id="documents-title" className="text-gradient text-3xl font-semibold tracking-tight sm:text-4xl">Documentos</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Presupuestos y facturas de tu organización.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => openCreate("QUOTE")} className="btn btn-ghost">Nuevo presupuesto</button>
        <button type="button" onClick={() => openCreate("INVOICE")} className="btn btn-primary"><Icon name="plus" className="h-4 w-4" /> Nueva factura</button>
      </div>
    </div>

    {error && <p role="alert" className="toast-in mb-5 rounded-xl border border-red-400/50 bg-red-500/10 p-4 text-sm text-red-100">{error}</p>}
    {notice && <p role="status" className="toast-in mb-5 rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-4 text-sm text-emerald-100">{notice}</p>}

    <div className="mb-5 grid grid-cols-3 gap-3">
      <div className="glass reveal rounded-2xl p-3.5 sm:p-4" style={stagger(1)}><p className="text-xs text-[var(--muted)] sm:text-sm">Presupuestos</p><p className="font-numeric mt-1.5 text-xl font-semibold sm:text-2xl">{totals.quotes}</p></div>
      <div className="glass reveal rounded-2xl p-3.5 sm:p-4" style={stagger(2)}><p className="text-xs text-[var(--muted)] sm:text-sm">Facturas</p><p className="font-numeric mt-1.5 text-xl font-semibold sm:text-2xl">{totals.invoices}</p></div>
      <div className="glass reveal rounded-2xl p-3.5 sm:p-4" style={stagger(3)}><p className="text-xs text-[var(--muted)] sm:text-sm">Pendiente</p><p className="font-numeric mt-1.5 truncate text-xl font-semibold sm:text-2xl">{money(totals.pending)}</p></div>
    </div>

    <div className="reveal mb-4 flex flex-col gap-3 sm:flex-row" style={stagger(4)}>
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar por número, cliente o concepto" aria-label="Buscar documentos" className="field min-w-0 flex-1" />
      <div className="flex gap-3">
        <div className="flex flex-1 gap-1 rounded-xl border border-[var(--border)] bg-black/25 p-1 sm:flex-none" role="group" aria-label="Filtrar por tipo">
          {filters.map(item => <button key={item.value} type="button" onClick={() => setFilter(item.value)} aria-pressed={filter === item.value} className={`min-h-10 flex-1 rounded-lg px-3 text-sm font-medium transition-colors ${filter === item.value ? "bg-violet-400/25 text-white shadow-[inset_0_0_0_1px_rgba(167,139,250,0.45)]" : "text-zinc-300"}`}>{item.label}</button>)}
        </div>
        <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} aria-label="Ordenar documentos" className="field w-auto min-w-0 flex-none">
          <option value="NEWEST">Recientes</option><option value="OLDEST">Antiguos</option><option value="AMOUNT">Importe</option>
        </select>
      </div>
    </div>

    <div className="glass reveal overflow-hidden rounded-2xl" style={stagger(5)}>
      {visible.length === 0 ? <div className="px-6 py-14 text-center">
        <div className="float mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-strong)] bg-violet-400/10 text-violet-200"><Icon name="file" className="h-7 w-7" /></div>
        <p className="font-medium">{documents.length === 0 ? "Aún no hay documentos" : "Ningún documento coincide"}</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--muted)]">{documents.length === 0 ? "Crea tu primera factura o presupuesto: elige un cliente, añade conceptos y guárdalo como borrador." : "Prueba con otra búsqueda o cambia el filtro."}</p>
        {documents.length === 0 && <button type="button" onClick={() => openCreate("INVOICE")} className="btn btn-primary mt-5">Crear factura</button>}
      </div> :
      <div className="divide-y divide-[var(--border)]">{visible.map(doc => <article key={doc.id} className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{doc.documentNumber ?? (doc.type === "QUOTE" ? "Presupuesto" : "Factura") + " · Borrador"}</span><StatusBadge status={doc.status} /></div>
            <p className="mt-1 truncate text-sm text-[var(--muted)]">{doc.customerNameSnapshot} · {new Date(doc.issueDate).toLocaleDateString("es-ES")}</p>
          </div>
          <strong className="font-numeric shrink-0 text-base">{money(doc.totalCents, doc.currency)}</strong>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {doc.status === "DRAFT" && <>
            <button type="button" onClick={() => act(doc, "issue")} disabled={busyId === doc.id} className="btn btn-primary btn-sm">{busyId === doc.id ? <span className="spinner" /> : <Icon name="check" className="h-4 w-4" />}Emitir</button>
            <button type="button" onClick={() => openEdit(doc)} className="btn btn-ghost btn-sm">Editar</button>
            <button type="button" onClick={() => removeDraft(doc)} disabled={busyId === doc.id} className="btn btn-danger btn-sm">Eliminar</button>
          </>}
          {doc.type === "QUOTE" && doc.status === "SENT" && <>
            <button type="button" onClick={() => act(doc, "accept")} disabled={busyId === doc.id} className="btn btn-primary btn-sm">Aceptar</button>
            <button type="button" onClick={() => act(doc, "reject")} disabled={busyId === doc.id} className="btn btn-danger btn-sm">Rechazar</button>
          </>}
          {doc.type === "QUOTE" && doc.status === "ACCEPTED" && <button type="button" onClick={() => act(doc, "convert-to-invoice")} disabled={busyId === doc.id} className="btn btn-primary btn-sm">Convertir en factura</button>}
          {doc.type === "INVOICE" && doc.status === "ISSUED" && <>
            <button type="button" onClick={() => act(doc, "pay")} disabled={busyId === doc.id} className="btn btn-primary btn-sm"><Icon name="check" className="h-4 w-4" />Marcar pagada</button>
            <button type="button" onClick={() => act(doc, "cancel")} disabled={busyId === doc.id} className="btn btn-danger btn-sm">Anular</button>
          </>}
          {doc.documentNumber && ["SENT", "ISSUED", "PAID"].includes(doc.status) && <>
            <button type="button" onClick={() => act(doc, "pdf", "GET")} disabled={busyId === doc.id} className="btn btn-ghost btn-sm"><Icon name="download" className="h-4 w-4" />PDF</button>
            <button type="button" onClick={() => act(doc, "email")} disabled={busyId === doc.id} className="btn btn-ghost btn-sm"><Icon name="mail" className="h-4 w-4" />Enviar email</button>
          </>}
        </div>
      </article>)}</div>}
    </div>

    {editorOpen && <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="editor-title">
      <button type="button" aria-label="Cerrar editor" onClick={resetEditor} className="fade-in absolute inset-0 bg-black/70 backdrop-blur-sm [-webkit-backdrop-filter:blur(4px)]" />
      <form onSubmit={save} className="sheet-up relative flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[var(--border-strong)] bg-[#0f0d18] shadow-2xl sm:max-h-[90dvh] sm:max-w-3xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <div>
            <h2 id="editor-title" className="text-xl font-semibold">{creating ? (docType === "QUOTE" ? "Nuevo presupuesto" : "Nueva factura") : "Editar borrador"}</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Los importes se recalculan y validan en el servidor al guardar.</p>
          </div>
          <button type="button" onClick={resetEditor} aria-label="Cerrar" className="btn btn-ghost btn-sm px-2.5"><Icon name="x" className="h-4 w-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {creating && <label className="text-sm font-medium">Tipo<select value={docType} onChange={e => setDocType(e.target.value as "QUOTE" | "INVOICE")} className="field mt-1.5"><option value="QUOTE">Presupuesto</option><option value="INVOICE">Factura</option></select></label>}
            <label className="text-sm font-medium">Cliente<select required value={customerId} onChange={e => setCustomerId(e.target.value)} className="field mt-1.5"><option value="">Selecciona un cliente</option>{customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="text-sm font-medium">Fecha de emisión<input required type="date" value={issueDate} onChange={e => setIssueDate(e.target.value)} className="field mt-1.5" /></label>
            <label className="text-sm font-medium">Vencimiento<input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="field mt-1.5" /></label>
          </div>

          <div className="mb-3 mt-7 flex items-center justify-between"><h3 className="font-semibold">Conceptos</h3><button type="button" onClick={addLine} className="btn btn-ghost btn-sm"><Icon name="plus" className="h-4 w-4" />Añadir línea</button></div>
          <div className="space-y-3">{lines.map((line, index) => <div key={index} className="rounded-2xl border border-[var(--border)] bg-black/25 p-3.5">
            <div className="mb-3 flex items-center gap-2">
              <select aria-label="Añadir desde el catálogo" value="" onChange={e => { const p = products.find(item => item.id === e.target.value); if (p) updateLine(index, { description: p.name, unitPriceCents: p.unitPriceCents, unitPriceInput: formatCentsForInput(p.unitPriceCents), taxPercentage: p.taxPercentage }); }} className="field min-h-10 flex-1 py-1.5 text-sm"><option value="">Rellenar desde el catálogo</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <button type="button" disabled={lines.length === 1} onClick={() => setLines(v => v.filter((_, i) => i !== index))} aria-label={`Eliminar línea ${index + 1}`} className="btn btn-danger btn-sm px-2.5"><Icon name="trash" className="h-4 w-4" /></button>
            </div>
            <label className="block text-xs font-medium text-[var(--muted)]">Descripción<input required maxLength={500} value={line.description} onChange={e => updateLine(index, { description: e.target.value })} className="field mt-1 text-white" /></label>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <label className="block text-xs font-medium text-[var(--muted)]">Cantidad<input required inputMode="decimal" value={line.quantity} onChange={e => updateLine(index, { quantity: e.target.value })} className="field mt-1 px-2.5 text-white" /></label>
              <label className="block text-xs font-medium text-[var(--muted)]">Precio (€)<input required type="text" inputMode="decimal" autoComplete="off" placeholder="0,00" value={line.unitPriceInput ?? formatCentsForInput(line.unitPriceCents)} onChange={e => updateLine(index, { unitPriceInput: e.target.value })} className="field font-numeric mt-1 px-2.5 text-white" /></label>
              <label className="block text-xs font-medium text-[var(--muted)]">IVA<select value={line.taxPercentage} onChange={e => updateLine(index, { taxPercentage: e.target.value })} className="field mt-1 px-2.5 pr-7 text-white"><option value="0">0 %</option>{taxRates.map(t => <option key={t.id} value={t.percentage}>{t.name} · {t.percentage}%</option>)}{!taxRates.some(t => t.percentage === "21") && <option value="21">21 %</option>}</select></label>
            </div>
            <p className="mt-3 flex justify-between text-sm"><span className="text-[var(--muted)]">Total de la línea</span><span className="font-numeric font-semibold">{money(lineTotal(line))}</span></p>
          </div>)}</div>

          <label className="mt-6 block text-sm font-medium">Notas y condiciones<textarea maxLength={5000} rows={3} value={notes} onChange={e => setNotes(e.target.value)} className="field mt-1.5" /></label>

          <div className="mt-6 rounded-2xl border border-[var(--border)] bg-black/20 p-4">
            <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">Vista previa</h3><span className="text-xs text-[var(--muted)]">Importes estimados · EUR</span></div>
            <div className="mb-3 flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{customers.find(c => c.id === customerId)?.name ?? "Selecciona un cliente"}</span><span className="text-[var(--muted)]">{issueDate ? new Date(issueDate + "T00:00:00.000Z").toLocaleDateString("es-ES") : "Sin fecha"}</span></div>
            <div className="space-y-2">{lines.map((line, index) => <div key={index} className="flex justify-between gap-4 border-b border-[var(--border)] pb-2 text-sm"><span className="min-w-0 truncate text-zinc-300">{line.description || "Concepto sin descripción"} × {line.quantity}</span><span className="font-numeric shrink-0">{money(lineTotal(line))}</span></div>)}</div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-[var(--border)] bg-[#0f0d18] px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
          <div><p className="text-xs text-[var(--muted)]">Total estimado con impuestos</p><p className="text-gradient font-numeric text-2xl font-semibold">{money(estimated)}</p></div>
          <button type="submit" disabled={busy || !customerId || !lines.every(l => l.description.trim() && Number(l.quantity) > 0)} className="btn btn-primary">{busy ? <><span className="spinner" />Guardando…</> : "Guardar borrador"}</button>
        </div>
      </form>
    </div>}
  </section>;
}
