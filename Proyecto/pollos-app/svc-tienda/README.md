# svc-tienda

Medusa `2.23.1` de Los Pollos Hermanos: catálogo, carrito, checkout, pedidos,
panel de administración y el subscriber que avisa a `svc-cocina` y
`svc-lealtad` cuando se coloca un pedido.

La **misma imagen** corre en dos modos (`MEDUSA_WORKER_MODE`):

| Deployment | Modo | Réplicas | Qué hace |
|---|---|---|---|
| `svc-tienda` | `server` | 2 | Atiende HTTP y expone `/metrics` |
| `svc-tienda-worker` | `worker` | 1 | Ejecuta subscribers y jobs programados |

## Correr en local

```bash
docker compose -f ../compose.dev.yaml up -d     # PostgreSQL y Redis
npm install

# .env (el repo ignora .env*, así que se crea a mano)
cat > .env <<'EOF'
DATABASE_URL=postgres://medusa:medusa@localhost:5432/pollos
DATABASE_SCHEMA=medusa
REDIS_URL=redis://localhost:6379
STORE_CORS=http://localhost:8000
ADMIN_CORS=http://localhost:5173,http://localhost:9000
AUTH_CORS=http://localhost:5173,http://localhost:9000
JWT_SECRET=dev-jwt
COOKIE_SECRET=dev-cookie
COCINA_URL=http://localhost:3001
LEALTAD_URL=http://localhost:3002
OTEL_SERVICE_NAME=svc-tienda
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
EOF

npx medusa db:migrate --execute-all-links   # tablas + tablas de enlace
npm run seed                 # 24 platillos; imprime la Publishable API Key
npm run dev                  # http://localhost:9000  ·  admin en /app
```

```bash
npm test                                             # Vitest (código custom)
node ../loadtest/contrato/verificar.mjs svc-tienda   # verificador del contrato
```

## Endpoints propios

| Método | Ruta | Para qué |
|---|---|---|
| `GET` | `/health` | Liveness: solo el proceso |
| `GET` | `/health?ready=1` | Readiness: proceso + PostgreSQL + Redis |
| `GET` | `/metrics` | Prometheus, incluida `restaurante_pedidos_total` |

El resto es la API estándar de Medusa (`/store/*`, `/admin/*`), que necesita la
cabecera `x-publishable-api-key`.

## Variables de entorno

| Variable | Origen en el clúster |
|---|---|
| `DATABASE_URL`, `JWT_SECRET`, `COOKIE_SECRET` | Secret `svc-tienda-secretos` |
| `DATABASE_SCHEMA`, `REDIS_URL`, `STORE_CORS`, `ADMIN_CORS`, `AUTH_CORS`, `MEDUSA_WORKER_MODE`, `COCINA_URL`, `LEALTAD_URL`, `OTEL_*` | ConfigMap `svc-tienda-config` |

## Decisiones y trampas encontradas

- **`databaseSchema` sí se respeta, pero el rol necesita `CREATE` sobre la
  base.** Las tablas de enlace de Medusa (`region_payment_provider`,
  `product_sales_channel`, …) se crean en un paso aparte que ejecuta
  `CREATE SCHEMA IF NOT EXISTS` antes del `CREATE TABLE`. Sin
  `GRANT CREATE ON DATABASE pollos TO medusa`, ese paso falla, **Medusa
  igual imprime "Created following links tables"** y el error solo aparece en
  el log de PostgreSQL. El síntoma posterior es
  `relation "medusa.region_payment_provider" does not exist` al sembrar.
- **`medusa db:migrate` no basta con un esquema propio**: hay que dejar que
  sincronice los enlaces (`--execute-all-links`, o `medusa db:sync-links
  --execute-all` por separado). El Job `medusa-migrate` del clúster debe
  usarlo.
- **El seed es idempotente** y, además, vuelve a comprobar que la Publishable
  API Key tenga un sales channel ligado. Sin ese enlace, toda la tienda
  responde `Publishable key needs to have a sales channel configured`.
- **Los platillos usan `manage_inventory: false`**: un restaurante no lleva
  stock por pieza y, con inventario activado, el checkout falla si no se
  crean niveles de stock.
- **El access log de Medusa se apaga con `LOG_LEVEL=info`** (lo fija el
  `Containerfile`). En producción lo escribe morgan directamente a stdout, sin
  pasar por winston: sale sin `service`, sin `msg` y sin `trace_id`, y rompe el
  contrato de logs. Lo que registraba ya está en las métricas HTTP y en las
  trazas de Tempo, donde además sí se correlaciona.
- **`normalizar-logs.cjs` se precarga con `--require`** para que el logger de
  Medusa emita `service`, `msg` y `trace_id` desde la primera línea: la CLI
  escribe antes de cargar `instrumentation.ts`.
- **La etiqueta `route` de las métricas se normaliza a mano**
  (`src/lib/ruta.ts`). Express no expone el patrón de ruta en un middleware
  global, y usar la URL real metería un `cart_01J…` distinto por petición en
  Prometheus.
- **`restaurante_pedidos_total` se lee de la base con caché de 15 s.** No es
  un contador en memoria: hay 2 réplicas, el worker no expone `/metrics` y el
  valor se perdería en cada redespliegue.
- **El subscriber nunca lanza.** Reintenta 3 veces con backoff (200 ms,
  400 ms) y timeout de 2 s; ante un 4xx no reintenta, porque el problema es el
  payload y reintentar solo retrasa la cola. Si agota los intentos, deja un
  log de error con su `trace_id`.
