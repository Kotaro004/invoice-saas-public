import type { CSSProperties } from "react";

/** Sets the --i custom property used by .reveal/.bar to stagger entrance animations. */
export function stagger(index: number): CSSProperties {
  return { "--i": index } as CSSProperties;
}
