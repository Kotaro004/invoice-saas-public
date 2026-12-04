import type { ReactNode } from "react";
import { stagger } from "@/components/ui/stagger";

type Props = {
  title: string;
  description?: string;
  actions?: ReactNode;
};

export function PageHeader({ title, description, actions }: Props) {
  return (
    <header className="reveal mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8" style={stagger(0)}>
      <div className="min-w-0">
        <h1 className="text-gradient text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </header>
  );
}
