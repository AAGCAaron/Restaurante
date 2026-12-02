// Logger JSON con trace_id y span_id (contrato transversal, AGENTS.md §5).
//
// Alloy toma "level" y "service" como etiquetas de Loki y normaliza los
// niveles numéricos de pino, así que aquí se dejan tal cual. El par
// trace_id/span_id es lo que permite saltar de un log de error a su traza en
// Tempo: sin él, la Demo 3 no se puede contar.
import { trace, context } from "@opentelemetry/api";

export const SERVICIO = process.env.OTEL_SERVICE_NAME || "svc-lealtad";

export const opcionesLogger = {
  base: { service: SERVICIO },
  // Fastify llama a este mixin en cada log: toma el span activo, si lo hay.
  mixin() {
    const span = trace.getSpan(context.active());
    if (!span) return {};
    const { traceId, spanId } = span.spanContext();
    return { trace_id: traceId, span_id: spanId };
  },
  // Las sondas y el scrape ensucian el log sin aportar nada.
  serializers: {
    req: (req) => ({ method: req.method, url: req.url }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
};
