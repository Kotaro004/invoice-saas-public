import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getEffectivePlan, PLAN_LIMITS } from "@/lib/billing/plan-service";
import { getActiveOrganizationMembership } from "@/lib/tenancy/active-organization";
import { formatDate, formatDocumentNumber, formatMoney, TYPE_LABELS } from "@/lib/format";
import { CountUp } from "@/components/ui/count-up";
import { Icon } from "@/components/ui/icon";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { stagger } from "@/components/ui/stagger";

export const metadata = { title: "Resumen" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

const MONTH_FORMAT = new Intl.DateTimeFormat("es-ES", { month: "short", timeZone: "UTC" });

function monthStartUtc(offset: number) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
}

export default async function DashboardPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email) redirect("/");

  const { membership } = await getActiveOrganizationMembership(session.user.id);
  if (!membership) redirect("/");
  const organizationId = membership.organizationId;

  const chartStart = monthStartUtc(-5);
  const monthStart = monthStartUtc(0);
  const nextMonthStart = monthStartUtc(1);

  const [customerCount, invoiceCount, paid, outstanding, pendingQuotes, recentDocuments, chartInvoices, issuedThisMonth, subscription] = await Promise.all([
    prisma.customer.count({ where: { organizationId } }),
    prisma.document.count({ where: { organizationId, type: "INVOICE" } }),
    prisma.document.aggregate({ where: { organizationId, type: "INVOICE", status: "PAID" }, _sum: { totalCents: true } }),
    prisma.document.aggregate({ where: { organizationId, type: "INVOICE", status: "ISSUED" }, _sum: { totalCents: true }, _count: { _all: true } }),
    prisma.document.count({ where: { organizationId, type: "QUOTE", status: "SENT" } }),
    prisma.document.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, type: true, status: true, series: true, year: true, number: true, customerNameSnapshot: true, totalCents: true, currency: true, createdAt: true },
    }),
    prisma.document.findMany({
      where: { organizationId, type: "INVOICE", status: { in: ["ISSUED", "PAID"] }, issueDate: { gte: chartStart } },
      select: { issueDate: true, totalCents: true },
    }),
    prisma.document.count({ where: { organizationId, type: "INVOICE", issuedAt: { gte: monthStart, lt: nextMonthStart } } }),
    prisma.subscription.findUnique({
      where: { organizationId },
      select: { stripeStatus: true, stripePriceId: true, currentPeriodEnd: true, cancelAtPeriodEnd: true },
    }),
  ]);

  const plan = getEffectivePlan(subscription);
  const freeLimit = PLAN_LIMITS.FREE.invoicesPerMonth;

  const buckets = Array.from({ length: 6 }, (_, index) => {
    const start = monthStartUtc(index - 5);
    return { key: `${start.getUTCFullYear()}-${start.getUTCMonth()}`, label: MONTH_FORMAT.format(start).replace(".", ""), totalCents: 0 };
  });
  for (const invoice of chartInvoices) {
    const key = `${invoice.issueDate.getUTCFullYear()}-${invoice.issueDate.getUTCMonth()}`;
    const bucket = buckets.find((item) => item.key === key);
    if (bucket) bucket.totalCents += invoice.totalCents;
  }
  const maxBucket = Math.max(1, ...buckets.map((bucket) => bucket.totalCents));

  const firstName = (session.user.name ?? "").trim().split(/\s+/)[0];
  const meterPercent = Math.min(100, Math.round((issuedThisMonth / freeLimit) * 100));

  const kpis = [
    { label: "Cobrado", value: paid._sum.totalCents ?? 0, kind: "money" as const, hint: "Facturas marcadas como pagadas", icon: "check" as const, accent: "text-emerald-300" },
    { label: "Pendiente de cobro", value: outstanding._sum.totalCents ?? 0, kind: "money" as const, hint: `${outstanding._count._all} ${outstanding._count._all === 1 ? "factura emitida" : "facturas emitidas"} sin cobrar`, icon: "clock" as const, accent: "text-amber-300" },
    { label: "Facturas", value: invoiceCount, kind: "integer" as const, hint: "Borradores y emitidas", icon: "file" as const, accent: "text-violet-300" },
    { label: "Clientes", value: customerCount, kind: "integer" as const, hint: `${pendingQuotes} ${pendingQuotes === 1 ? "presupuesto espera" : "presupuestos esperan"} respuesta`, icon: "users" as const, accent: "text-fuchsia-300" },
  ];

  return (
    <>
      <header className="reveal mb-8 flex flex-wrap items-end justify-between gap-4" style={stagger(0)}>
        <div>
          <h1 className="text-gradient text-3xl font-semibold tracking-tight sm:text-4xl">{firstName ? `Hola, ${firstName}` : "Resumen"}</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Así va la actividad de {membership.organization.name}.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/dashboard/documents?new=QUOTE" className="btn btn-ghost">Nuevo presupuesto</Link>
          <Link href="/dashboard/documents?new=INVOICE" className="btn btn-primary"><Icon name="plus" className="h-4 w-4" /> Nueva factura</Link>
        </div>
      </header>

      <section aria-label="Resumen de actividad" className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
        {kpis.map((kpi, index) => (
          <SpotlightCard key={kpi.label} className="reveal p-4 sm:p-5" style={stagger(index + 1)}>
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm text-[var(--muted)]">{kpi.label}</p>
              <Icon name={kpi.icon} className={`h-5 w-5 shrink-0 ${kpi.accent}`} />
            </div>
            <p className="mt-3 truncate text-2xl font-semibold sm:text-3xl">
              <CountUp value={kpi.value} kind={kpi.kind} />
            </p>
            <p className="mt-1.5 text-xs leading-5 text-[var(--muted)]">{kpi.hint}</p>
          </SpotlightCard>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="glass reveal rounded-2xl p-5 sm:p-6" style={stagger(5)} aria-labelledby="chart-title">
          <div className="mb-5 flex items-end justify-between gap-3">
            <div>
              <h2 id="chart-title" className="text-lg font-semibold">Facturación de los últimos 6 meses</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">Facturas emitidas y cobradas, por fecha de factura.</p>
            </div>
          </div>
          <div className="flex h-44 items-end gap-2 sm:gap-4" role="img" aria-label={`Importe facturado por mes: ${buckets.map((bucket) => `${bucket.label} ${formatMoney(bucket.totalCents)}`).join(", ")}`}>
            {buckets.map((bucket, index) => {
              const height = bucket.totalCents === 0 ? 3 : Math.max(8, Math.round((bucket.totalCents / maxBucket) * 100));
              const current = index === buckets.length - 1;
              return (
                <div key={bucket.key} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-2">
                  <div className="flex flex-1 items-end">
                    <div
                      className={`bar w-full rounded-t-lg ${current ? "bg-gradient-to-t from-violet-600 to-fuchsia-400 shadow-[0_0_24px_-4px_rgba(192,132,252,0.7)]" : "bg-gradient-to-t from-violet-700/60 to-violet-300/70"}`}
                      style={{ ...stagger(index), height: `${height}%` }}
                      title={`${bucket.label}: ${formatMoney(bucket.totalCents)}`}
                    />
                  </div>
                  <span className={`text-center text-xs capitalize ${current ? "text-violet-200" : "text-[var(--muted)]"}`}>{bucket.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="glass reveal rounded-2xl p-5 sm:p-6" style={stagger(6)} aria-labelledby="plan-title">
          <h2 id="plan-title" className="text-lg font-semibold">Tu plan</h2>
          {plan === "PRO" ? (
            <div className="mt-4">
              <p className="text-gradient text-3xl font-semibold">Pro</p>
              <p className="mt-2 text-sm leading-6 text-[var(--muted)]">Facturas ilimitadas. Este mes has emitido {issuedThisMonth}.</p>
            </div>
          ) : (
            <div className="mt-4">
              <div className="flex items-end justify-between">
                <p className="text-sm text-[var(--muted)]">Facturas emitidas este mes</p>
                <p className="font-numeric text-lg font-semibold">{issuedThisMonth}<span className="text-[var(--muted)]"> / {freeLimit}</span></p>
              </div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={freeLimit} aria-valuenow={Math.min(issuedThisMonth, freeLimit)} aria-label="Facturas emitidas este mes">
                <div className="meter-fill h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-400" style={{ width: `${meterPercent}%` }} />
              </div>
              <Link href="/dashboard/billing" className="btn btn-ghost btn-sm mt-5 w-full">
                <Icon name="sparkle" className="h-4 w-4 text-violet-300" /> Ver el plan Pro
              </Link>
            </div>
          )}
        </section>
      </div>

      <section className="glass reveal mt-4 rounded-2xl p-5 sm:p-6" style={stagger(7)} aria-labelledby="recent-activity-title">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="recent-activity-title" className="text-lg font-semibold">Actividad reciente</h2>
          <Link href="/dashboard/documents" className="text-sm font-medium text-violet-300">Ver todos los documentos</Link>
        </div>
        {recentDocuments.length === 0 ? (
          <div className="py-10 text-center">
            <div className="float mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-strong)] bg-violet-400/10 text-violet-200">
              <Icon name="file" className="h-7 w-7" />
            </div>
            <p className="font-medium">Todavía no hay documentos</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--muted)]">Añade un cliente y crea tu primera factura: los totales y el IVA se calculan al momento.</p>
            <Link href="/dashboard/documents?new=INVOICE" className="btn btn-primary mt-5">Crear factura</Link>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {recentDocuments.map((document) => (
              <li key={document.id}>
                <Link href="/dashboard/documents" className="flex items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{formatDocumentNumber(document) ?? `${TYPE_LABELS[document.type]} en borrador`}</p>
                    <p className="mt-0.5 truncate text-xs text-[var(--muted)]">{document.customerNameSnapshot} · {formatDate(document.createdAt)}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <p className="font-numeric text-sm font-semibold">{formatMoney(document.totalCents, document.currency)}</p>
                    <StatusBadge status={document.status} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
