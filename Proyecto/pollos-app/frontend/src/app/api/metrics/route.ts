// GET /api/metrics — métricas por defecto de Node para Prometheus.
//
// El contrato no pide http_requests_total aquí: las peticiones y los 5xx del
// frontend los mide el Ingress controller, que ve también lo que nunca llega
// a Next (AGENTS.md §5).
import { NextResponse } from "next/server"
import { Registry, collectDefaultMetrics } from "prom-client"

export const dynamic = "force-dynamic"

// El registro vive en el módulo: en desarrollo Next recarga los módulos y
// volver a registrar las métricas por defecto lanzaría
// "A metric with the name ... has already been registered".
const global_ = globalThis as unknown as { registroPollos?: Registry }

const registry =
  global_.registroPollos ??
  (() => {
    const r = new Registry()
    r.setDefaultLabels({ service: process.env.OTEL_SERVICE_NAME || "frontend" })
    collectDefaultMetrics({ register: r })
    global_.registroPollos = r
    return r
  })()

export async function GET() {
  return new NextResponse(await registry.metrics(), {
    headers: { "content-type": registry.contentType },
  })
}
