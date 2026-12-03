import { defineConfig } from "vitest/config"

// Solo pruebas unitarias del código custom: las de integración de Medusa
// necesitan base de datos y no caben en el paso "test" del pipeline.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
})
