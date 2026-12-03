// Middleware global de métricas HTTP (AGENTS.md §6.1).
//
// Se excluyen /health y /metrics a propósito: contarlas diluye el porcentaje
// de 5xx del que depende la alerta Errores5xxAltos y la Demo 3.
import { defineMiddlewares } from "@medusajs/framework/http"
import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http"
import { observarPeticion } from "../lib/metrics"
import { patronDeRuta } from "../lib/ruta"

const SONDAS = /^\/(health|metrics)\b/

function metricas(req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) {
  // Según dónde esté montado el middleware, Express reparte la URL entre
  // baseUrl y path: hay que mirar la ruta completa o /health se cuela en las
  // métricas.
  const rutaCompleta = (req.originalUrl || `${req.baseUrl || ""}${req.path || ""}`).split("?")[0]
  if (SONDAS.test(rutaCompleta)) return next()

  const inicio = process.hrtime.bigint()

  res.once("finish", () => {
    const segundos = Number(process.hrtime.bigint() - inicio) / 1e9
    observarPeticion({
      method: req.method,
      route: patronDeRuta(rutaCompleta),
      status: res.statusCode,
      segundos,
    })
  })

  next()
}

export default defineMiddlewares({
  routes: [
    {
      matcher: "/*",
      middlewares: [metricas],
    },
  ],
})
