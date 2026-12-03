// Precarga para `medusa start`: deja el logger de Medusa con "service" y
// "msg" desde la PRIMERA línea.
//
// instrumentation.ts ya hace esto, pero la CLI de Medusa escribe su primera
// línea ("Creating server") antes de cargar la aplicación. Precargando este
// archivo con --require, el formato queda normalizado desde el arranque y
// todas las líneas cumplen el contrato de logs (AGENTS.md §5).
//
// Si una actualización de Medusa cambiara la estructura interna del Reporter,
// este archivo no hace nada y los logs vuelven al formato nativo: nunca
// impide que el servicio arranque.
try {
  const { logger: reporter } = require("@medusajs/framework/logger")
  const { trace, context } = require("@opentelemetry/api")
  const winstonLogger = reporter && reporter.loggerInstance_

  if (winstonLogger && winstonLogger.format) {
    const servicio = process.env.OTEL_SERVICE_NAME || "svc-tienda"
    const original = winstonLogger.format

    winstonLogger.format = {
      transform(info, opts) {
        if (info && typeof info === "object") {
          info.service = info.service || servicio
          if (info.message !== undefined && info.msg === undefined) {
            info.msg = info.message
          }
          const span = trace.getSpan(context.active())
          if (span) {
            const ctx = span.spanContext()
            info.trace_id = info.trace_id || ctx.traceId
            info.span_id = info.span_id || ctx.spanId
          }
        }
        return original.transform ? original.transform(info, opts) : info
      },
    }
  }
} catch {
  // Sin logger disponible todavía: instrumentation.ts hace el mismo ajuste.
}
