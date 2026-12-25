import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  publicDir: false,
  resolve: {
    alias: {
      "/firmware/controller.mjs": fileURLToPath(new URL("./public/firmware/controller.mjs", import.meta.url)),
      "@flyground/editor": fileURLToPath(new URL("./packages/editor/src", import.meta.url)),
      "@flyground/video": fileURLToPath(new URL("./packages/video/src", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: { include: ["tests/unit/**/*.test.ts"], testTimeout: 15000 },
});
