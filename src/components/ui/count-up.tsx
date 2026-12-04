"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";

type Props = {
  value: number;
  kind?: "integer" | "money";
  currency?: string;
  duration?: number;
};

/** Animates a number from zero to its value. Honors prefers-reduced-motion. */
export function CountUp({ value, kind = "integer", currency = "EUR", duration = 1000 }: Props) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return (
    <span className="font-numeric" aria-label={kind === "money" ? formatMoney(value, currency) : String(value)}>
      {kind === "money" ? formatMoney(display, currency) : new Intl.NumberFormat("es-ES").format(display)}
    </span>
  );
}
