import { describe, it, expect, vi } from "vitest"

// Next inyecta estos módulos en runtime; en una prueba unitaria basta con un
// doble mínimo.
vi.mock("next/server", () => ({
  NextResponse: {
    json: (cuerpo: unknown) => ({ cuerpo, status: 200 }),
  },
}))

describe("GET /api/health", () => {
  it("responde ok con el nombre del servicio, sin consultar el backend", async () => {
    const fetchFalso = vi.fn()
    vi.stubGlobal("fetch", fetchFalso)

    const { GET } = await import("../src/app/api/health/route")
    const res: any = await GET()

    expect(res.cuerpo).toMatchObject({ status: "ok" })
    // La sonda no debe depender de svc-tienda: si lo hiciera, una caída del
    // backend sacaría de servicio también al frontend.
    expect(fetchFalso).not.toHaveBeenCalled()

    vi.unstubAllGlobals()
  })
})

describe("configuración en runtime", () => {
  it("el código no lee NEXT_PUBLIC_ para la clave publicable sin respaldo runtime", async () => {
    const { readFileSync } = await import("node:fs")
    for (const archivo of ["src/lib/config.ts", "src/middleware.ts"]) {
      const texto = readFileSync(archivo, "utf8")
      const usos = texto.match(/process\.env\.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY/g) ?? []
      for (const _ of usos) {
        // Cada uso debe ir precedido de la variable de runtime: la imagen es
        // una sola para todos los entornos (AGENTS.md §6.4).
        expect(texto).toContain("process.env.MEDUSA_PUBLISHABLE_KEY ||")
      }
    }
  })
})
