import { defineConfig } from "vitest/config";
import { transformWithEsbuild } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [{
    name: "tsx-transform-for-pdf-tests",
    enforce: "pre",
    async transform(code, id) {
      if (id.endsWith(".tsx")) {
        return transformWithEsbuild(code, id, { loader: "tsx", jsx: "automatic", jsxImportSource: "react" });
      }
      return null;
    },
  }],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node", include: ["tests/**/*.test.ts"], fileParallelism: false, testTimeout: 15_000, hookTimeout: 15_000 },
});
