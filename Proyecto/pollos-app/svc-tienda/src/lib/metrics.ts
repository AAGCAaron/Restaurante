// Métricas Prometheus de svc-tienda (contrato del Rol C, AGENTS.md §10).
import { Registry, collectDefaultMetrics, Counter, Histogram } from "prom-client"
import { SERVICIO } from "./logger"

export const registry = new Registry()
collectDefaultMetrics({ register: registry })

export const peticiones = new Counter({
  name: "http_requests_total",
  help: "Peticiones HTTP atendidas",
  labelNames: ["service", "method", "route", "status"],
  registers: [registry],
})

export const duracion = new Histogram({
  name: "http_request_duration_seconds",
  help: "Duración de las peticiones HTTP",
  labelNames: ["service", "method", "route", "status"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [registry],
})

export function observarPeticion(args: {
  method: string
  route: string
  status: number
  segundos: number
}) {
  const etiquetas = {
    service: SERVICIO,
    method: args.method,
    route: args.route,
    status: String(args.status),
  }
  peticiones.inc(etiquetas)
  duracion.observe(etiquetas, args.segundos)
}

// ── Métrica de negocio ──────────────────────────────────────────────────────
// restaurante_pedidos_total se lee de la base, no de un contador en memoria:
// con 2 réplicas cada pod vería solo sus propios pedidos, el worker no expone
// /metrics y el valor se perdería en cada redespliegue (AGENTS.md §6.1).
const TTL_MS = 15_000

export const pedidosTotales = new Counter({
  name: "restaurante_pedidos_total",
  help: "Pedidos acumulados en la tienda",
  labelNames: ["service"],
  registers: [registry],
})

export function registrarLectorDePedidos(contar: () => Promise<number>) {
  let ultima = 0
  let valor = 0

  // El Counter de prom-client solo sabe incrementar; aquí se reemplaza su
  // collect() para publicar el total acumulado tal cual lo tiene la base.
  // El tipo de Counter no declara collect() (sí el de Gauge), pero la clase
  // base lo invoca igual en cada scrape: el contrato pide que la métrica sea
  // un counter, así que se mantiene el tipo y se fuerza la asignación.
  ;(pedidosTotales as unknown as { collect: () => Promise<void> }).collect = async function (
    this: typeof pedidosTotales,
  ) {
    const ahora = Date.now()
    if (ahora - ultima > TTL_MS) {
      try {
        valor = await contar()
        ultima = ahora
      } catch {
        // Si la consulta falla se conserva el último valor: el scrape no debe
        // romperse por esto.
      }
    }
    this.reset()
    this.inc({ service: SERVICIO }, valor)
  }
}
