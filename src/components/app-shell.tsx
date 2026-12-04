"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { Icon, LogoMark, type IconName } from "@/components/ui/icon";
import { OrganizationSwitcher } from "@/components/organization-switcher";

type OrganizationOption = {
  organizationId: string;
  role: "ADMIN" | "MEMBER";
  organization: { name: string };
};

type Props = {
  userEmail: string;
  organizations: OrganizationOption[];
  activeOrganizationId: string | null;
  role: "ADMIN" | "MEMBER" | null;
  plan: "FREE" | "PRO";
  children: ReactNode;
};

type NavItem = { href: string; label: string; icon: IconName; exact?: boolean; adminOnly?: boolean };

const MAIN_NAV: NavItem[] = [
  { href: "/dashboard", label: "Resumen", icon: "home", exact: true },
  { href: "/dashboard/documents", label: "Documentos", icon: "file" },
  { href: "/dashboard/customers", label: "Clientes", icon: "users" },
  { href: "/dashboard/catalog", label: "Catálogo", icon: "box" },
];

const SECONDARY_NAV: NavItem[] = [
  { href: "/dashboard/team", label: "Equipo", icon: "users", adminOnly: true },
  { href: "/dashboard/billing", label: "Plan y facturación", icon: "card" },
  { href: "/dashboard/account", label: "Mi cuenta", icon: "user" },
];

function isActive(pathname: string, item: NavItem) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AppShell({ userEmail, organizations, activeOrganizationId, role, plan, children }: Props) {
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const secondary = SECONDARY_NAV.filter((item) => !item.adminOnly || role === "ADMIN");
  const activeOrganization = organizations.find((item) => item.organizationId === activeOrganizationId);
  const moreActive = secondary.some((item) => isActive(pathname, item));

  // Close the sheet after navigating.
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  // Lock page scroll while the sheet is open (iOS also needs the overlay to swallow touches).
  useEffect(() => {
    if (!moreOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [moreOpen]);

  async function signOut() {
    setSigningOut(true);
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error("sign-out-failed");
      window.location.assign("/");
    } catch {
      setSigningOut(false);
    }
  }

  const planBadge = (
    <span
      className={`shrink-0 rounded-full border px-2 py-0.5 text-[0.7rem] font-semibold ${
        plan === "PRO" ? "border-violet-300/60 bg-violet-400/20 text-violet-100" : "border-zinc-400/30 text-zinc-300"
      }`}
    >
      {plan === "PRO" ? "Pro" : "Free"}
    </span>
  );

  const sidebarLink = (item: NavItem) => {
    const active = isActive(pathname, item);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
          active ? "bg-violet-400/15 text-white" : "text-zinc-300 hover:bg-white/5 hover:text-white"
        }`}
      >
        {active && <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-full bg-violet-300 shadow-[0_0_14px_rgba(167,139,250,0.9)]" />}
        <Icon name={item.icon} className={`h-5 w-5 ${active ? "text-violet-200" : ""}`} />
        {item.label}
      </Link>
    );
  };

  return (
    <div className="min-h-dvh lg:pl-72">
      {/* Desktop sidebar */}
      <aside className="glass fixed inset-y-0 left-0 z-40 hidden w-72 flex-col border-y-0 border-l-0 p-5 lg:flex">
        <Link href="/dashboard" className="mb-7 flex items-center gap-3 rounded-xl px-1 py-1">
          <LogoMark />
          <span className="text-lg font-semibold tracking-tight">Invoice SaaS</span>
        </Link>

        <Link href="/dashboard/documents?new=INVOICE" className="btn btn-primary mb-5">
          <Icon name="plus" className="h-4 w-4" /> Nueva factura
        </Link>

        <nav aria-label="Navegación principal" className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {MAIN_NAV.map(sidebarLink)}
          <hr className="hairline my-3" />
          {secondary.map(sidebarLink)}
        </nav>

        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-[var(--border)] bg-black/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-medium" title={activeOrganization?.organization.name}>{activeOrganization?.organization.name ?? "Sin organización"}</p>
              {planBadge}
            </div>
            <p className="mt-1 truncate text-xs text-[var(--muted)]" title={userEmail}>{userEmail}</p>
            {activeOrganizationId && organizations.length > 1 && (
              <div className="mt-3">
                <OrganizationSwitcher organizations={organizations} activeOrganizationId={activeOrganizationId} />
              </div>
            )}
          </div>
          <button type="button" onClick={signOut} disabled={signingOut} className="btn btn-ghost btn-sm w-full">
            <Icon name="logout" className="h-4 w-4" /> {signingOut ? "Saliendo…" : "Cerrar sesión"}
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="glass safe-top sticky top-0 z-30 border-x-0 border-t-0 lg:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5">
            <LogoMark className="h-8 w-8 shrink-0" />
            <span className="truncate font-semibold tracking-tight">{activeOrganization?.organization.name ?? "Invoice SaaS"}</span>
          </Link>
          {planBadge}
        </div>
      </header>

      <main className="px-4 pb-32 pt-6 sm:px-8 lg:pb-14 lg:pt-10">
        <div className="mx-auto max-w-6xl">
          <div role="note" className="mb-6 flex items-start gap-2.5 rounded-xl border border-amber-300/30 bg-amber-300/[0.07] px-4 py-2.5 text-xs leading-5 text-amber-100 sm:text-sm">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
            <span><strong className="font-semibold">Proyecto de demostración.</strong> No cumple Verifactu ni está pensado para uso fiscal real.</span>
          </div>
          {children}
        </div>
      </main>

      {/* Mobile tab bar */}
      <nav aria-label="Navegación principal" className="glass safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-x-0 border-b-0 px-2 pt-1.5 lg:hidden">
        {MAIN_NAV.slice(0, 3).map((item) => {
          const active = isActive(pathname, item);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[0.7rem] font-medium ${active ? "text-violet-200" : "text-zinc-400"}`}
            >
              <Icon name={item.icon} className={`h-[1.4rem] w-[1.4rem] ${active ? "drop-shadow-[0_0_8px_rgba(167,139,250,0.9)]" : ""}`} />
              {item.label}
            </Link>
          );
        })}
        <Link
          href="/dashboard/catalog"
          aria-current={isActive(pathname, MAIN_NAV[3]) ? "page" : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[0.7rem] font-medium ${isActive(pathname, MAIN_NAV[3]) ? "text-violet-200" : "text-zinc-400"}`}
        >
          <Icon name="box" className="h-[1.4rem] w-[1.4rem]" />
          Catálogo
        </Link>
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[0.7rem] font-medium ${moreActive ? "text-violet-200" : "text-zinc-400"}`}
        >
          <Icon name="dots" className="h-[1.4rem] w-[1.4rem]" />
          Más
        </button>
      </nav>

      {/* Mobile "Más" sheet */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Más opciones">
          <button type="button" aria-label="Cerrar" className="fade-in absolute inset-0 bg-black/60 [-webkit-backdrop-filter:blur(4px)] backdrop-blur-sm" onClick={() => setMoreOpen(false)} />
          <div className="sheet-up glass safe-bottom absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl border-b-0 bg-[#100e18] p-5">
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-white/20" />
            <div className="mb-4 rounded-xl border border-[var(--border)] bg-black/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium">{activeOrganization?.organization.name ?? "Sin organización"}</p>
                {planBadge}
              </div>
              <p className="mt-1 truncate text-xs text-[var(--muted)]">{userEmail}</p>
              {activeOrganizationId && organizations.length > 1 && (
                <div className="mt-3">
                  <OrganizationSwitcher organizations={organizations} activeOrganizationId={activeOrganizationId} />
                </div>
              )}
            </div>
            <nav className="flex flex-col gap-1">
              {secondary.map((item) => {
                const active = isActive(pathname, item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-base font-medium ${active ? "bg-violet-400/15 text-white" : "text-zinc-200"}`}
                  >
                    <Icon name={item.icon} className="h-5 w-5 text-violet-200" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <button type="button" onClick={signOut} disabled={signingOut} className="btn btn-ghost mt-4 w-full">
              <Icon name="logout" className="h-4 w-4" /> {signingOut ? "Saliendo…" : "Cerrar sesión"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
