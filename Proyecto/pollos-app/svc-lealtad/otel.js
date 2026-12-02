// OpenTelemetry: se carga ANTES que Fastify con `node --import ./otel.js`
// (AGENTS.md §6.2). Si se cargara después, las instrumentaciones no alcanzan a
// parchear http/pg y no habría trazas ni trace_id en los logs.
import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";

const servicio = process.env.OTEL_SERVICE_NAME || "svc-lealtad";

// En el clúster apunta a http://alloy.monitoring:4318 (viene del ConfigMap);
// en local, al Alloy de loadtest/observabilidad-local.
const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || "http://localhost:4318";

const sdk = new NodeSDK({
  resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: servicio }),
  traceExporter: new OTLPTraceExporter({ url: `${endpoint.replace(/\/+$/, "")}/v1/traces` }),
  instrumentations: [
    getNodeAutoInstrumentations({
      // Ruido puro: cada lectura de archivo sería un span.
      "@opentelemetry/instrumentation-fs": { enabled: false },
      // Las sondas y el scrape de Prometheus no aportan trazas y sí inflan Tempo.
      "@opentelemetry/instrumentation-http": {
        ignoreIncomingRequestHook: (req) => /^\/(health|metrics)/.test(req.url || ""),
      },
    }),
  ],
});

sdk.start();

// Sin esto, las trazas en vuelo se pierden cuando Kubernetes manda SIGTERM.
for (const senal of ["SIGTERM", "SIGINT"]) {
  process.on(senal, () => {
    sdk.shutdown().finally(() => process.exit(0));
  });
}
