// GET /metrics — formato de exposición de Prometheus.
//
// Lo scrapea el ServiceMonitor del Rol C. Solo el modo server lo expone: el
// worker no sirve HTTP.
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { registry, registrarLectorDePedidos } from "../../lib/metrics"

let lectorListo = false

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  // Se registra en la primera petición porque aquí ya hay contenedor de
  // dependencias: en el arranque del módulo todavía no existe.
  if (!lectorListo) {
    const query = req.scope.resolve("query")
    registrarLectorDePedidos(async () => {
      const { metadata } = await query.graph({
        entity: "order",
        fields: ["id"],
        pagination: { skip: 0, take: 1 },
      })
      return metadata?.count ?? 0
    })
    lectorListo = true
  }

  res.setHeader("Content-Type", registry.contentType)
  res.send(await registry.metrics())
}
