"use client";

import { FormEvent, useMemo, useState } from "react";
import { formatCentsForInput, parseMoneyToCents } from "@/lib/billing/parse-money-input";

type TaxRate = { id: string; name: string; percentage: string; isActive: boolean };
type Product = { id: string; name: string; description: string | null; unitPriceCents: number; taxRateId: string | null; isActive: boolean };
type Props = { organizationId: string; initialProducts: Product[]; initialTaxRates: TaxRate[] };
type Tab = "products" | "taxes";

const money = (cents: number) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(cents / 100);

async function apiError(response: Response, fallback: string) {
  try {
    const body = await response.json() as { error?: string };
    if (body.error === "TAX_RATE_NOT_FOUND") return "El tipo de IVA seleccionado ya no existe.";
    if (body.error === "Tax rate not found.") return "El tipo de IVA seleccionado no existe o no tienes acceso.";
    if (body.error === "Invalid product data.") return "Revisa el nombre, precio y tipo de IVA del producto.";
    if (body.error === "Invalid tax rate data.") return "Revisa el nombre y porcentaje del tipo de IVA.";
    if (body.error === "A tax rate with this name already exists in the organization.") return "Ya existe un tipo de IVA con ese nombre en esta organización.";
    return body.error ?? fallback;
  } catch { return fallback; }
}

export function CatalogManager({ organizationId, initialProducts, initialTaxRates }: Props) {
  const [tab, setTab] = useState<Tab>("products");
  const [products, setProducts] = useState(initialProducts);
  const [taxRates, setTaxRates] = useState(initialTaxRates);
  const [productId, setProductId] = useState<string | null>(null);
  const [taxId, setTaxId] = useState<string | null>(null);
  const [productName, setProductName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("0,00");
  const [productTaxId, setProductTaxId] = useState("");
  const [productIsActive, setProductIsActive] = useState(true);
  const [taxName, setTaxName] = useState("");
  const [percentage, setPercentage] = useState("21");
  const [taxIsActive, setTaxIsActive] = useState(true);
  const [showInactive, setShowInactive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const visibleProducts = useMemo(() => products.filter(p => showInactive || p.isActive), [products, showInactive]);
  const visibleTaxes = useMemo(() => taxRates.filter(t => showInactive || t.isActive), [taxRates, showInactive]);

  function requestHeaders(json = false): HeadersInit {
    return { "x-organization-id": organizationId, ...(json ? { "content-type": "application/json" } : {}) };
  }

  async function refresh() {
    const [p, t] = await Promise.all([
      fetch("/api/products", { headers: requestHeaders(), cache: "no-store" }),
      fetch("/api/tax-rates", { headers: requestHeaders(), cache: "no-store" }),
    ]);
    if (!p.ok || !t.ok) throw new Error("No se ha podido actualizar el catálogo.");
    const [pb, tb] = await Promise.all([p.json(), t.json()]) as [
      { products: Product[] }, { taxRates: TaxRate[] }
    ];
    setProducts(pb.products);
    setTaxRates(tb.taxRates);
  }

  function resetProduct() {
    setProductId(null); setProductName(""); setDescription(""); setPrice("0,00"); setProductTaxId(""); setProductIsActive(true);
  }
  function resetTax() {
    setTaxId(null); setTaxName(""); setPercentage("21"); setTaxIsActive(true);
  }
  function editProduct(p: Product) {
    setProductId(p.id); setProductName(p.name); setDescription(p.description ?? "");
    setPrice(formatCentsForInput(p.unitPriceCents)); setProductTaxId(p.taxRateId ?? ""); setProductIsActive(p.isActive);
    setError(""); setNotice("");
  }
  function editTax(t: TaxRate) {
    setTaxId(t.id); setTaxName(t.name); setPercentage(t.percentage); setTaxIsActive(t.isActive);
    setError(""); setNotice("");
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const priceCents = parseMoneyToCents(price);
    if (priceCents === null) {
      setError("Introduce un precio válido entre 0 y 1.000.000 €."); setBusy(false); return;
    }
    try {
      const response = await fetch(productId ? `/api/products/${productId}` : "/api/products", {
        method: productId ? "PATCH" : "POST", headers: requestHeaders(true),
        body: JSON.stringify({ name: productName.trim(), description: description.trim() || undefined,
          unitPriceCents: priceCents, taxRateId: productTaxId || null, isActive: productIsActive }),
      });
      if (!response.ok) throw new Error(await apiError(response, "No se ha podido guardar el producto."));
      await refresh(); resetProduct(); setNotice(productId ? "Producto actualizado." : "Producto creado.");
    } catch (e) { setError(e instanceof Error ? e.message : "Error al guardar el producto."); }
    finally { setBusy(false); }
  }

  async function submitTax(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(taxId ? `/api/tax-rates/${taxId}` : "/api/tax-rates", {
        method: taxId ? "PATCH" : "POST", headers: requestHeaders(true),
        body: JSON.stringify({ name: taxName.trim(), percentage: percentage.replace(",", "."), isActive: taxIsActive }),
      });
      if (!response.ok) throw new Error(await apiError(response, "No se ha podido guardar el tipo de IVA."));
      await refresh(); resetTax(); setNotice(taxId ? "Tipo de IVA actualizado." : "Tipo de IVA creado.");
    } catch (e) { setError(e instanceof Error ? e.message : "Error al guardar el tipo de IVA."); }
    finally { setBusy(false); }
  }

  async function toggleActive(kind: Tab, id: string, active: boolean) {
    setBusyId(id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/${kind === "products" ? "products" : "tax-rates"}/${id}`, {
        method: "PATCH", headers: requestHeaders(true),
        body: JSON.stringify(kind === "products"
          ? { name: products.find(p => p.id === id)?.name, description: products.find(p => p.id === id)?.description ?? undefined,
              unitPriceCents: products.find(p => p.id === id)?.unitPriceCents, taxRateId: products.find(p => p.id === id)?.taxRateId, isActive: active }
          : { name: taxRates.find(t => t.id === id)?.name, percentage: taxRates.find(t => t.id === id)?.percentage, isActive: active }),
      });
      if (!response.ok) throw new Error(await apiError(response, "No se ha podido actualizar el estado."));
      await refresh(); setNotice(active ? "Elemento reactivado." : "Elemento archivado.");
    } catch (e) { setError(e instanceof Error ? e.message : "Error al actualizar el estado."); }
    finally { setBusyId(null); }
  }

  return <section aria-labelledby="catalog-title">
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div><h1 id="catalog-title" className="text-gradient text-3xl font-semibold tracking-tight sm:text-4xl">Catálogo</h1><p className="mt-2 text-sm text-zinc-300">Gestiona productos, servicios y tipos de IVA para tus documentos.</p></div>
      <label className="flex min-h-10 items-center gap-2 text-sm text-zinc-300"><input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} /> Mostrar archivados</label>
    </div>
    {error && <p role="alert" className="mb-5 rounded-xl border border-red-400/50 bg-red-500/10 p-4 text-sm text-red-100">{error}</p>}
    {notice && <p role="status" className="mb-5 rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-4 text-sm text-emerald-100">{notice}</p>}
    <div className="mb-6 flex gap-2 border-b border-[var(--border)]">
      <button type="button" aria-pressed={tab === "products"} onClick={() => { setTab("products"); setError(""); }} className={`border-b-2 px-4 py-3 text-sm font-semibold ${tab === "products" ? "border-violet-300 text-white" : "border-transparent text-[var(--muted)]"}`}>Productos y servicios ({products.filter(p => p.isActive).length})</button>
      <button type="button" aria-pressed={tab === "taxes"} onClick={() => { setTab("taxes"); setError(""); }} className={`border-b-2 px-4 py-3 text-sm font-semibold ${tab === "taxes" ? "border-violet-300 text-white" : "border-transparent text-[var(--muted)]"}`}>Tipos de IVA ({taxRates.filter(t => t.isActive).length})</button>
    </div>
    {tab === "products" ? <>
      <form onSubmit={submitProduct} className="mb-8 grid gap-4 glass rounded-2xl p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-4"><h2 className="text-lg font-semibold">{productId ? "Editar producto o servicio" : "Añadir producto o servicio"}</h2><p className="mt-1 text-sm text-[var(--muted)]">Los precios se guardan en céntimos. Puedes usar coma o punto decimal.</p></div>
        <label className="text-sm">Nombre<input required maxLength={160} value={productName} onChange={e => setProductName(e.target.value)} className="field mt-2" /></label>
        <label className="text-sm">Precio unitario (€)<input required type="text" inputMode="decimal" autoComplete="off" placeholder="0,00" value={price} onChange={e => setPrice(e.target.value)}  className="field mt-2 tabular-nums" /></label>
        <label className="text-sm">Tipo de IVA<select value={productTaxId} onChange={e => setProductTaxId(e.target.value)} className="field mt-2"><option value="">Sin tipo asignado</option>{taxRates.filter(t => t.isActive || t.id === productTaxId).map(t => <option key={t.id} value={t.id}>{t.name} · {t.percentage}%{t.isActive ? "" : " · Archivado"}</option>)}</select></label>
        <label className="text-sm">Descripción<input maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} className="field mt-2" /></label>
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4"><button disabled={busy} className="btn btn-primary">{busy ? "Guardando…" : productId ? "Guardar cambios" : "Crear producto"}</button>{productId && <button type="button" onClick={resetProduct} disabled={busy} className="btn btn-ghost">Cancelar edición</button>}</div>
      </form>
      <div className="overflow-hidden glass rounded-2xl">
        {visibleProducts.length === 0 ? <div className="p-10 text-center"><p className="font-medium">No hay productos en el catálogo</p><p className="mt-1 text-sm text-[var(--muted)]">Añade productos o servicios para reutilizarlos en presupuestos y facturas.</p></div> :
          <ul className="divide-y divide-[var(--border)]">{visibleProducts.map(p => <li key={p.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{p.name}</p>{!p.isActive && <span className="rounded-full border border-zinc-500/40 px-2 py-0.5 text-xs text-[var(--muted)]">Archivado</span>}</div><p className="mt-1 text-sm text-[var(--muted)]">{p.description || "Sin descripción"} · {money(p.unitPriceCents)}</p></div><div className="flex gap-2"><button type="button" onClick={() => editProduct(p)} className="btn btn-ghost btn-sm">Editar</button><button type="button" disabled={busyId === p.id} onClick={() => toggleActive("products", p.id, !p.isActive)} className="btn btn-ghost btn-sm">{p.isActive ? "Archivar" : "Reactivar"}</button></div></li>)}</ul>}
      </div>
    </> : <>
      <form onSubmit={submitTax} className="mb-8 grid gap-4 glass rounded-2xl p-5 sm:grid-cols-[1fr_180px_auto] sm:items-end">
        <div className="sm:col-span-3"><h2 className="text-lg font-semibold">{taxId ? "Editar tipo de IVA" : "Añadir tipo de IVA"}</h2><p className="mt-1 text-sm text-[var(--muted)]">Configura el nombre y el porcentaje. Revisa siempre su aplicación fiscal.</p></div>
        <label className="text-sm">Nombre<input required maxLength={80} value={taxName} onChange={e => setTaxName(e.target.value)} placeholder="IVA general" className="field mt-2" /></label>
        <label className="text-sm">Porcentaje (%)<input required type="number" min="0" max="100" step="0.0001" value={percentage} onChange={e => setPercentage(e.target.value)} className="field mt-2" /></label>
        <div className="flex gap-2"><button disabled={busy} className="btn btn-primary">{busy ? "Guardando…" : taxId ? "Guardar" : "Crear"}</button>{taxId && <button type="button" onClick={resetTax} disabled={busy} className="btn btn-ghost">Cancelar</button>}</div>
      </form>
      <div className="overflow-hidden glass rounded-2xl">
        {visibleTaxes.length === 0 ? <div className="p-10 text-center"><p className="font-medium">No hay tipos de IVA</p><p className="mt-1 text-sm text-[var(--muted)]">Añade los tipos que necesites para clasificar tus productos.</p></div> :
          <ul className="divide-y divide-[var(--border)]">{visibleTaxes.map(t => <li key={t.id} className="flex items-center justify-between gap-3 p-4 sm:px-5"><div><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{t.name}</p>{!t.isActive && <span className="rounded-full border border-zinc-500/40 px-2 py-0.5 text-xs text-[var(--muted)]">Archivado</span>}</div><p className="mt-1 text-sm tabular-nums text-[var(--muted)]">{t.percentage}%</p></div><div className="flex gap-2"><button type="button" onClick={() => editTax(t)} className="btn btn-ghost btn-sm">Editar</button><button type="button" disabled={busyId === t.id} onClick={() => toggleActive("taxes", t.id, !t.isActive)} className="btn btn-ghost btn-sm">{t.isActive ? "Archivar" : "Reactivar"}</button></div></li>)}</ul>}
      </div>
    </>}
  </section>;
}
