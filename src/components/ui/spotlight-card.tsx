"use client";

import { useCallback, type HTMLAttributes, type PointerEvent } from "react";

/** Card whose hover glow follows the pointer (see .glow-card in globals.css). */
export function SpotlightCard({ className = "", onPointerMove, ...props }: HTMLAttributes<HTMLDivElement>) {
  const handleMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
      onPointerMove?.(event);
    },
    [onPointerMove],
  );
  return <div {...props} onPointerMove={handleMove} className={`glow-card ${className}`} />;
}
