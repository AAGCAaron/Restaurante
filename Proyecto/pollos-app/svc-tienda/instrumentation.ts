// OpenTelemetry de svc-tienda (AGENTS.md §6.1).
//
// registerOtel instrumenta http, query, workflows y db: sin "db" no aparecen
// los spans de PostgreSQL en Tempo, que son los que explican dónde se fue el
// tiempo de un checkout lento.
import { registerOtel } from "@medusajs/medusa"
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http"
import { WinstonInstrumentation } from "@opentelemetry/instrumentation-winston"
import { normalizarLogsDeMedusa } from "./src/lib/medusa-logger"

const endpoint = (
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT || "http://localhost:4318"
).replace(/\/+$/, "")

// Se parchea al cargar el módulo, no dentro de register(): para cuando
// Medusa llama a register() ya escribió sus primeras líneas, y cuanto antes
// se normalice el formato, menos quedan fuera del contrato.
normalizarLogsDeMedusa(process.env.OTEL_SERVICE_NAME || "svc-tienda")

export function register() {
  registerOtel({
    serviceName: process.env.OTEL_SERVICE_NAME || "svc-tienda",
    exporter: new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }),
    instrument: {
      http: true,
      workflows: true,
      query: true,
      db: true,
    },
    // Medusa loguea con winston: esta instrumentación le inyecta trace_id y
    // span_id a cada línea, que es lo que permite saltar del log a la traza.
    instrumentations: [new WinstonInstrumentation()],
  })
}
