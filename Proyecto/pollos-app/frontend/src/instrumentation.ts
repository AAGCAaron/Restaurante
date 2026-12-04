// OpenTelemetry y logs del frontend (AGENTS.md §6.4).
//
// @vercel/otel instrumenta el runtime de Next y propaga la cabecera
// traceparent en los fetch de los Server Components: es lo que hace que la
// traza se vea completa como frontend -> svc-tienda -> postgres, en vez de
// tres trazas sueltas.
import { registerOTel } from "@vercel/otel"

export function register() {
  registerOTel({
    serviceName: process.env.OTEL_SERVICE_NAME || "frontend",
  })

  // Import diferido: pino no debe cargarse en el runtime edge del middleware.
  import("./lib/logger").then(({ logger }) => {
    logger.info(
      {
        backend: process.env.MEDUSA_BACKEND_URL,
        cocina: process.env.COCINA_URL,
        tiene_publishable_key: Boolean(process.env.MEDUSA_PUBLISHABLE_KEY),
      },
      "frontend iniciado",
    )
  })
}

// Next llama a este hook ante cualquier error no controlado durante el
// renderizado. Es la puerta de entrada de la Demo 3: el error queda en Loki
// con su trace_id y de ahí se salta a la traza en Tempo.
export async function onRequestError(
  err: unknown,
  request: { path?: string; method?: string },
) {
  const { logger } = await import("./lib/logger")
  logger.error(
    {
      path: request?.path,
      method: request?.method,
      err: err instanceof Error ? err.message : String(err),
    },
    "error al renderizar la petición",
  )
}
