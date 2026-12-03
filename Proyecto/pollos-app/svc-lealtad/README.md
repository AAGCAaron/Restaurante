# svc-lealtad

Servicio distintivo del proyecto: otorga puntos de lealtad por cada compra
(**1 punto por cada $10 MXN**, redondeado hacia abajo). Node 22 + Fastify,
esquema `lealtad` en PostgreSQL 16.

Es también el servicio que se usa en la Demo 2 para la prueba de `selfHeal` de
Argo CD y, con `CRASH_ON_START`, en el Plan B de la Demo 3.

## Correr en local

```bash
docker compose -f ../compose.dev.yaml up -d        # PostgreSQL y Redis
npm install

DATABASE_URL=postgres://lealtad:lealtad@localhost:5432/pollos \
PORT=3002 \
OTEL_SERVICE_NAME=svc-lealtad \
npm start
```

El puerto local es **3002** porque en el clúster `svc-cocina` y `svc-lealtad`
usan ambos el 3000 y en una sola máquina no pueden compartirlo.

```bash
npm test                                             # Vitest, sin base de datos
node ../loadtest/contrato/verificar.mjs svc-lealtad  # verificador del contrato
```

## Endpoints

| Método | Ruta | Para qué |
|---|---|---|
| `POST` | `/puntos` | Suma puntos al cliente. Lo llama el subscriber `order.placed`. **Idempotente** por `orderId` |
| `GET` | `/puntos/:customerId` | Saldo acumulado y número de pedidos |
| `GET` | `/health` | Liveness: solo el proceso |
| `GET` | `/health?ready=1` | Readiness: proceso + PostgreSQL |
| `GET` | `/metrics` | Prometheus |

## Variables de entorno

| Variable | Origen en el clúster | Valor normal |
|---|---|---|
| `DATABASE_URL` | Secret `svc-lealtad-secretos` | — |
| `DATABASE_SCHEMA` | ConfigMap | `lealtad` |
| `PORT` | ConfigMap | `3000` |
| `CRASH_ON_START` | ConfigMap | `false` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | ConfigMap | `http://alloy.monitoring:4318` |
| `OTEL_SERVICE_NAME` | ConfigMap | `svc-lealtad` |

## Decisiones que no son obvias

- **Se guarda el movimiento, no el saldo.** La tabla registra un renglón por
  pedido con `order_id UNIQUE`, y el saldo se calcula sumando. Guardar un saldo
  acumulado haría que un reintento del subscriber lo duplicara en silencio.
- **El contador de Prometheus solo sube cuando de verdad se insertó.** Si
  subiera también en el camino del duplicado, `lealtad_puntos_otorgados_total`
  contaría de más en cada reintento.
- **`/health` no consulta la base de datos**: esa comprobación vive en
  `?ready=1`. Si la liveness tocara PostgreSQL, una caída de la base
  reiniciaría en cascada todos los pods.
- **`route` en las métricas es el patrón** (`/puntos/:customerId`), nunca el
  cliente real: sería una serie de Prometheus por cliente.
- **El contador se inicializa en cero al arrancar** para que el panel de
  negocio muestre `0` en vez de quedarse vacío hasta el primer pedido.
