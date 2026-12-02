# 03 · Logs y trazas

## Flujo

```text
Pod (stdout JSON) ──► Alloy ──► Loki ──┐
                                       ├──► Grafana: log de error → trace_id → traza (y de regreso)
SDK OTel ──OTLP──► Alloy ──► Tempo ────┘
                               └── metrics-generator ──remote write──► Prometheus
```

## Grafana Alloy (`values/alloy.yaml`)

Corre como **DaemonSet**: un pod por nodo, que lee solo los logs de los pods de su nodo.

### Pipeline de logs

1. `discovery.kubernetes` descubre los pods, filtrado por el nodo actual (`HOSTNAME` = `spec.nodeName`).
2. `discovery.relabel` asigna `namespace` y `service`. `service` sale de la etiqueta `app.kubernetes.io/name`; si falta, de `app`, y si tampoco existe, del nombre del contenedor.
3. `loki.source.kubernetes` lee los logs por la API de Kubernetes (no necesita montar `/var/log` del host).
4. `loki.process`:
   - `stage.json` extrae `level`.
   - `stage.template` normaliza el nivel: pino emite números (`30`, `50`) y Medusa emite texto. Ambos se convierten a `trace`, `debug`, `info`, `warn`, `error` o `fatal`.
   - `stage.labels` lo convierte en etiqueta.
   - `stage.label_keep` deja **solo** `namespace`, `service` y `level`.
5. `loki.write` envía a `http://loki.monitoring.svc:3100`.

`trace_id` y `span_id` **nunca** son etiquetas de Loki (regla de cardinalidad de AGENTS.md §10). Se quedan dentro del cuerpo JSON, de donde Grafana los extrae.

### Pipeline de trazas

`otelcol.receiver.otlp` (gRPC `4317`, HTTP `4318`) → `otelcol.processor.batch` → `otelcol.exporter.otlp` hacia `tempo.monitoring.svc:4317`.

Los servicios apuntan a `http://alloy.monitoring:4318` con `OTEL_EXPORTER_OTLP_ENDPOINT`, inyectado desde su ConfigMap.

### Trampa: Helm procesa la config de Alloy

El chart de Alloy pasa la configuración por la función `tpl` de Helm. Cualquier `{{ }}` propio de Alloy (como la plantilla que normaliza `level`) debe ir envuelto en un raw string de Helm:

```text
template = {{` "{{ $l := ToLower .Value }}..." `}}
```

Sin esto, `helm template` falla con `function "ToLower" not defined`.

## Loki (`values/loki.yaml`)

- Modo **SingleBinary** sobre filesystem, PVC de 10 Gi.
- Esquema `tsdb` v13 desde 2024-01-01 (tomado de la VM de clase).
- Retención de 7 días (`168h`), aplicada por el compactor.
- Desactivados: gateway, caches, MinIO, canary y tests. Las réplicas de read/write/backend en 0.

## Tempo (`values/tempo.yaml`)

- Monolítico, PVC de 5 Gi, retención de 72 h.
- Receptores OTLP gRPC y HTTP.
- **metrics-generator** con los procesadores `service-graphs` y `span-metrics`. Escribe en Prometheus por remote write (`/api/v1/write`), lo que alimenta el mapa de servicios de Grafana.

## Correlación en Grafana

Configurada en `additionalDataSources` de `values/kube-prometheus-stack.yaml`:

| Dirección | Mecanismo | Configuración |
|---|---|---|
| Loki → Tempo | Derived field | Regex `"trace_id":"(\w+)"` sobre el cuerpo del log; abre la traza en el datasource `tempo` |
| Tempo → Loki | `tracesToLogsV2` | Mapea `service.name` (atributo OTel) a la etiqueta `service` de Loki |
| Tempo → Prometheus | `serviceMap` y `nodeGraph` | Usa las métricas del metrics-generator |

Los datasources tienen uids fijos (`prometheus`, `loki`, `tempo`) para que los dashboards los referencien sin depender del nombre.

## Lo que se espera de cada servicio

| Requisito | Detalle |
|---|---|
| Logs | JSON en stdout con `level`, `service`, `msg`, `trace_id`, `span_id` |
| `level` | Texto (`"error"`) o número de pino (`50`): Alloy normaliza ambos |
| Trazas | `OTEL_EXPORTER_OTLP_ENDPOINT=http://alloy.monitoring:4318` y `OTEL_SERVICE_NAME=<servicio>` |
| Etiqueta del pod | `app.kubernetes.io/name: <servicio>`, para que `service` en Loki coincida con `service.name` en Tempo |
