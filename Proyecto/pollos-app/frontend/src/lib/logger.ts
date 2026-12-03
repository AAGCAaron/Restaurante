// Logger JSON del frontend (AGENTS.md §5).
//
// Next escribe su banner de arranque en texto plano y no expone un hook de
// "cada petición", así que aquí se registra lo que de verdad importa para
// operar: el arranque, los errores de renderizado y los fallos al hablar con
// otros servicios. Todos con trace_id, que es lo que permite saltar del log a
// la traza en Grafana.
import pino from "pino"
import { trace, context } from "@opentelemetry/api"

export const SERVICIO = process.env.OTEL_SERVICE_NAME || "frontend"

export const logger = pino({
  base: { service: SERVICIO },
  mixin() {
    const span = trace.getSpan(context.active())
    if (!span) return {}
    const { traceId, spanId } = span.spanContext()
    return { trace_id: traceId, span_id: spanId }
  },
})
