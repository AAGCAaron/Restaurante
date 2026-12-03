import { describe, it, expect } from "vitest"
import { CATALOGO, TOTAL_PLATILLOS } from "../src/lib/catalogo"
import { patronDeRuta } from "../src/lib/ruta"

describe("catálogo", () => {
  it("tiene 4 categorías con 6 platillos cada una (24 en total)", () => {
    expect(CATALOGO).toHaveLength(4)
    for (const categoria of CATALOGO) {
      expect(categoria.platillos, `categoría ${categoria.nombre}`).toHaveLength(6)
    }
    expect(TOTAL_PLATILLOS).toBe(24)
  })

  it("no repite handles: Medusa los usa como identificador único", () => {
    const handles = CATALOGO.flatMap((c) => c.platillos.map((p) => p.handle))
    expect(new Set(handles).size).toBe(handles.length)
  })

  it("todos los platillos tienen precio positivo e imagen local", () => {
    for (const p of CATALOGO.flatMap((c) => c.platillos)) {
      expect(p.precio, p.titulo).toBeGreaterThan(0)
      // Imagen local: en la demo no se depende de internet.
      expect(p.imagen, p.titulo).toMatch(/^\/images\/menu\//)
    }
  })
})

describe("patronDeRuta (cardinalidad de Prometheus)", () => {
  it("sustituye los ids de Medusa por el patrón de la ruta", () => {
    expect(patronDeRuta("/store/carts/cart_01J2XABCDEFGHJKMNPQRSTVWX")).toBe("/store/carts/:cart")
    expect(patronDeRuta("/store/products/prod_01J2XABCDEFGHJKMNPQRSTVWX")).toBe("/store/products/:product")
  })

  it("sustituye UUIDs y números", () => {
    expect(patronDeRuta("/admin/orders/550e8400-e29b-41d4-a716-446655440000")).toBe("/admin/orders/:order")
    expect(patronDeRuta("/store/regions/123")).toBe("/store/regions/:region")
  })

  it("deja intactas las rutas sin identificadores", () => {
    expect(patronDeRuta("/store/products")).toBe("/store/products")
    expect(patronDeRuta("/health")).toBe("/health")
    expect(patronDeRuta("/")).toBe("/")
  })

  it("ignora la query string", () => {
    expect(patronDeRuta("/store/products?limit=10")).toBe("/store/products")
  })
})
