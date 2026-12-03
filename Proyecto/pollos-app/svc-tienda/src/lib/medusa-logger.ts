// Ajusta el logger nativo de Medusa al contrato de logs (AGENTS.md §5).
//
// Medusa loguea con winston y en producción ya emite JSON, pero con dos
// diferencias frente al contrato que comparten los cuatro servicios:
//   - usa "message" donde el contrato pide "msg"
//   - no incluye "service"
//
// Sin esas dos claves, las consultas de Loki de los dashboards y el salto
// "log de error -> traza" no funcionan igual para svc-tienda que para el
// resto. Se normaliza aquí, en el arranque, en vez de pedirle a cada
// consulta de Grafana que contemple dos formatos distintos.
//
// Se toca una propiedad interna del Reporter de Medusa (loggerInstance_)
// porque el framework no expone el logger de winston. Si una actualización lo
// renombrara, esta función no hace nada y los logs vuelven al formato de
// Medusa: no rompe el arranque.
import { logger as reporter } from "@medusajs/framework/logger"
import { trace, context } from "@opentelemetry/api"

export function normalizarLogsDeMedusa(servicio: string) {
  const winstonLogger = (reporter as any)?.loggerInstance_
  if (!winstonLogger?.format) return false

  const original = winstonLogger.format

  // Las claves se agregan ANTES de delegar en el formato original: es
  // format.json() quien serializa la línea, así que mutar el objeto después
  // de llamarlo no cambiaría nada de lo que se imprime.
  winstonLogger.format = {
    transform(info: any, opts: any) {
      if (info && typeof info === "object") {
        info.service = info.service ?? servicio
        if (info.message !== undefined && info.msg === undefined) {
          info.msg = info.message
        }
        // trace_id y span_id se toman del span activo aquí mismo. Depender
        // solo de @opentelemetry/instrumentation-winston no basta: el logger
        // de Medusa se construye al cargar su módulo, antes de que OTel
        // alcance a parchear winston.
        const span = trace.getSpan(context.active())
        if (span) {
          const ctx = span.spanContext()
          info.trace_id = info.trace_id ?? ctx.traceId
          info.span_id = info.span_id ?? ctx.spanId
        }
      }
      return original.transform ? original.transform(info, opts) : info
    },
  }

  return true
}
