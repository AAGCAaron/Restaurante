# svc-cocina

Cola de comandas de Los Pollos Hermanos: recibe los pedidos que publica
`svc-tienda` y lleva su ciclo `recibido → preparando → listo → entregado`.
Node 22 + Fastify, esquema `cocina` en PostgreSQL 16.

## Correr en local

```bash
docker compose -f ../compose.dev.yaml up -d        # PostgreSQL y Redis
npm install

DATABASE_URL=postgres://cocina:cocina@localhost:5432/pollos \
PORT=3001 \
OTEL_SERVICE_NAME=svc-cocina \
npm start
```

El puerto local es **3001** porque en el clúster `svc-cocina` y `svc-lealtad`
usan ambos el 3000 y en una sola máquina no pueden compartirlo.

```bash
npm test                                            # Vitest, sin base de datos
node ../loadtest/contrato/verificar.mjs svc-cocina  # verificador del contrato
```

## Endpoints

| Método | Ruta | Para qué |
|---|---|---|
| `POST` | `/comandas` | Registra la comanda. Lo llama el subscriber `order.placed`. **Idempotente** por `orderId` |
| `GET` | `/comandas/:orderId` | Estado actual. Lo consulta la página "¿dónde está mi pedido?" |
| `PATCH` | `/comandas/:orderId` | Avanza el ciclo (`{"estado":"preparando"}`). No retrocede |
| `GET` | `/health` | Liveness: solo el proceso |
| `GET` | `/health?ready=1` | Readiness: proceso + PostgreSQL |
| `GET` | `/metrics` | Prometheus |

## Variables de entorno

| Variable | Origen en el clúster | Valor normal |
|---|---|---|
| `DATABASE_URL` | Secret `svc-cocina-secretos` | — |
| `DATABASE_SCHEMA` | ConfigMap | `cocina` |
| `PORT` | ConfigMap | `3000` |
| `CHAOS_ERROR_RATE` | ConfigMap | `0` |
| `CRASH_ON_START` | ConfigMap | `false` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | ConfigMap | `http://alloy.monitoring:4318` |
| `OTEL_SERVICE_NAME` | ConfigMap | `svc-cocina` |

## Decisiones que no son obvias

- **`/health` no consulta la base de datos.** Si lo hiciera, una caída de
  PostgreSQL reiniciaría en cascada todos los pods. Esa comprobación vive en
  `?ready=1`, que es la readiness: el pod sale del Service pero no se reinicia.
- **`route` en las métricas es el patrón, nunca la URL.** Fastify expone
  `request.routeOptions.url`, así que la etiqueta queda en `/comandas/:orderId`.
  Usar la URL real crearía una serie de Prometheus por cada pedido.
- **`/health` y `/metrics` no se cuentan** en `http_requests_total`: diluirían
  el porcentaje de 5xx del que depende la Demo 3.
- **`cocina_comandas_pendientes` se lee de la base**, con caché de 15 s, no de
  un contador en memoria: con 2 réplicas cada pod vería solo sus propias
  peticiones y perdería la cuenta en cada redespliegue.
- **El `POST` duplicado responde 200, no error.** El subscriber reintenta hasta
  3 veces: para él, el reintento fue exitoso y no debe registrar un fallo.
- **Chaos**: con `CHAOS_ERROR_RATE=0.3`, el `GET` devuelve 500 el 30 % de las
  veces y escribe un log `level: 50` con su `trace_id`. Es el disparador de la
  Demo 3 (alerta → Grafana → Loki → Tempo → Telegram).
