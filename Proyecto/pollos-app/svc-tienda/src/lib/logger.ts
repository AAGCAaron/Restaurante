// Logger propio con pino para todo el código custom (AGENTS.md §6.1).
//
// Medusa loguea con winston y la instrumentación de OTel le inyecta el
// trace_id, pero el contrato exige logs JSON con trace_id y span_id en el
// código nuestro aunque esa correlación fallara: el salto "log de error ->
// traza" es lo que sostiene la Demo 3.
import pino from "pino"
import { trace, context } from "@opentelemetry/api"

export const SERVICIO = process.env.OTEL_SERVICE_NAME || "svc-tienda"

export const logger = pino({
  base: { service: SERVICIO },
  mixin() {
    const span = trace.getSpan(context.active())
    if (!span) return {}
    const { traceId, spanId } = span.spanContext()
    return { trace_id: traceId, span_id: spanId }
  },
})
