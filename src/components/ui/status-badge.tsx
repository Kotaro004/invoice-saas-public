import { STATUS_LABELS } from "@/lib/format";

const STYLES: Record<string, string> = {
  DRAFT: "border-zinc-400/30 bg-zinc-400/10 text-zinc-200",
  SENT: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  ACCEPTED: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  REJECTED: "border-rose-400/40 bg-rose-400/10 text-rose-200",
  ISSUED: "border-violet-400/50 bg-violet-400/15 text-violet-100",
  PAID: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  CANCELLED: "border-zinc-500/40 bg-zinc-500/10 text-zinc-400 line-through",
  OVERDUE: "border-amber-400/50 bg-amber-400/10 text-amber-200",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STYLES[status] ?? STYLES.DRAFT}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}
