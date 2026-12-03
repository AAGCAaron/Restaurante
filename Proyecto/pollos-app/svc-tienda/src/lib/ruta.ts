// Normaliza la ruta de una petición al patrón que se usa como etiqueta
// "route" en Prometheus.
//
// Regla crítica de cardinalidad (AGENTS.md §6.1): la etiqueta debe ser
// /store/carts/:id, nunca /store/carts/cart_01J2X... Cada id concreto crearía
// una serie nueva y Prometheus terminaría con cientos de miles de series.
//
// Express expone req.route solo dentro del handler final; en un middleware
// global todavía no existe, así que se normaliza el path a mano.

// ids de Medusa (prod_01J..., cart_01J...), UUID y números sueltos.
const SEGMENTO_ID =
  /^(?:[a-z]{2,10}_[0-9A-Za-z]{10,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+|[0-9a-f]{16,})$/i

export function patronDeRuta(path: string): string {
  const limpio = (path.split("?")[0] || "/").replace(/\/+$/, "") || "/"
  const partes = limpio.split("/")

  return (
    partes
      .map((parte, i) => {
        if (!parte || !SEGMENTO_ID.test(parte)) return parte
        // El nombre del parámetro se toma del segmento anterior en singular,
        // para que la etiqueta se lea como la ruta real: /store/carts/:cart.
        const padre = partes[i - 1]
        const nombre = padre ? padre.replace(/s$/, "") : "id"
        return `:${nombre}`
      })
      .join("/") || "/"
  )
}
