import { defineConfig } from "vitest/config"
import path from "node:path"

// Solo pruebas unitarias del código propio: el paso "test" del pipeline de
// Tekton corre sin backend ni navegador.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    alias: {
      "@lib": path.resolve(__dirname, "src/lib"),
      "@modules": path.resolve(__dirname, "src/modules"),
    },
  },
})
