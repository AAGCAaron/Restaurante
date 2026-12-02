# 02 · Datos y servicios (namespace `tienda`)

## PostgreSQL 16 — `tienda/postgres/`

| Aspecto | Valor | Por qué |
|---|---|---|
| Tipo | StatefulSet `postgres`, 1 réplica | Identidad y PVC estables (`postgres-0`) |
| Imagen | `postgres:16` (Debian) | En Debian el UID de postgres es 999 = `fsGroup`; en Alpine es 70 |
| Almacenamiento | `volumeClaimTemplates` 5 Gi, `nfs-client`, RWO | AGENTS.md §7 |
| `PGDATA` | `/var/lib/postgresql/data/pgdata` | Subdirectorio: evita el error por `lost+found` y permisos del mount NFS |
| `securityContext.fsGroup` | 999 | Requisito para NFS |
| Service | `postgres` headless, puerto `postgres` 5432 | DNS `postgres.tienda` y `postgres-0.postgres.tienda` |
| Recursos | 250m / 512Mi → 1 / 1Gi | Tabla de AGENTS.md §8 |
| Sondas | `pg_isready` (startup, liveness, readiness) | |
| Base | `pollos` | |

### Tres esquemas, tres usuarios (`initdb/01-esquemas.sh`)

El script corre **una sola vez**, cuando el volumen está vacío. Lee las
contraseñas del Secret `postgres-credenciales` (variables de entorno) y:

1. Revoca a `PUBLIC` el acceso a la base y al esquema `public`.
2. Crea los roles `medusa`, `cocina` y `lealtad` con contraseña.
3. Les da `CONNECT` y `TEMPORARY` sobre la base.
4. Crea los esquemas `medusa`, `cocina` y `lealtad`, cada uno **propiedad** de su usuario.
5. Fija el `search_path` de cada usuario a su propio esquema.

Resultado: cada servicio puede crear y migrar sus tablas en su esquema, pero no
ve ni toca los de los demás.

> Se monta desde el ConfigMap `postgres-initdb` **sin sufijo hash**: cambiar el
> script no debe reiniciar la base (de todos modos solo corre con el volumen vacío).

## Redis 7.4 — `tienda/redis/`

| Aspecto | Valor |
|---|---|
| Tipo | Deployment `redis`, 1 réplica, `strategy: Recreate` |
| Imagen | `redis:7.4-alpine`, usuario 999 |
| Persistencia | **Ninguna** (`--save "" --appendonly no`, `emptyDir`) — AGENTS.md §7 |
| Memoria | `--maxmemory 200mb --maxmemory-policy noeviction` (el event bus y los workflows de Medusa no deben perder llaves) |
| Service | `redis.tienda:6379` (puerto `redis`) |
| Recursos | 50m / 128Mi → 250m / 256Mi |

## Microservicios

| Deployment | Réplicas | Puerto `http` | Liveness | Readiness | Recursos (req → lim) |
|---|---|---|---|---|---|
| `svc-tienda` | 2 | 9000 | `/health` | `/health?ready=1` | 250m/512Mi → 1/1Gi |
| `svc-tienda-worker` | 1 | — | — | — | 250m/512Mi → 1/1Gi |
| `svc-cocina` | 2 | 3000 | `/health` | `/health?ready=1` | 50m/96Mi → 250m/256Mi |
| `svc-lealtad` | 1 | 3000 | `/health` | `/health?ready=1` | 50m/96Mi → 250m/256Mi |
| `frontend` | HPA 2–5 | 8000 | `/api/health` | `/api/health` | 100m/256Mi → 500m/512Mi |

Común a todos:

- **Etiqueta** `app.kubernetes.io/name: <servicio>` en Deployment, Pod y Service
  (contrato con el Rol C: ServiceMonitors y etiqueta `service` de Loki).
- **Imagen lógica** `pollos-<servicio>` que el bloque `images` de
  `kustomization.yaml` convierte en `docker.io/<user>/pollos-<servicio>:<SHA>`.
  Ningún `:latest`.
- **ConfigMap con `configMapGenerator`** y sufijo hash: cambiar un valor
  (por ejemplo `CHAOS_ERROR_RATE`) genera un ConfigMap nuevo y reinicia los pods.
- `RollingUpdate` con `maxUnavailable: 0` y `topologySpreadConstraints` para
  repartir réplicas entre los 2 workers.
- Sonda `startupProbe` en `svc-tienda` y `frontend` (arranque lento de Medusa y Next.js).

### Variables por servicio (ConfigMap)

| Servicio | Variables |
|---|---|
| `svc-tienda` | `NODE_ENV`, `PORT=9000`, `REDIS_URL=redis://redis.tienda:6379`, `DATABASE_SCHEMA=medusa`, `STORE_CORS`, `ADMIN_CORS`, `AUTH_CORS`, `COCINA_URL=http://svc-cocina.tienda:3000`, `LEALTAD_URL=http://svc-lealtad.tienda:3000`, `OTEL_EXPORTER_OTLP_ENDPOINT`. En cada Deployment/Job: `MEDUSA_WORKER_MODE` y `OTEL_SERVICE_NAME` |
| `svc-cocina` | `NODE_ENV`, `PORT=3000`, `DATABASE_SCHEMA=cocina`, `CHAOS_ERROR_RATE=0`, `CRASH_ON_START=false`, `OTEL_*` |
| `svc-lealtad` | `NODE_ENV`, `PORT=3000`, `DATABASE_SCHEMA=lealtad`, `CRASH_ON_START=false`, `OTEL_*` |
| `frontend` | `NODE_ENV`, `PORT=8000`, `HOSTNAME=0.0.0.0`, `MEDUSA_BACKEND_URL=http://svc-tienda.tienda:9000`, `MEDUSA_PUBLISHABLE_KEY`, `COCINA_URL`, `BASE_URL`, `OTEL_*`, `NEXT_TELEMETRY_DISABLED=1` |

`OTEL_EXPORTER_OTLP_ENDPOINT=http://alloy.monitoring:4318` en todos (contrato con el Rol C).
Las credenciales (`DATABASE_URL`, `JWT_SECRET`, `COOKIE_SECRET`) vienen de
Secrets, ver [03-secretos-y-seguridad.md](03-secretos-y-seguridad.md).

### `svc-tienda` y su worker

- Misma imagen; `MEDUSA_WORKER_MODE=server` (2 réplicas) o `worker` (1 réplica).
- El worker ejecuta el subscriber `order.placed` (fan-out a cocina y lealtad).
  No tiene Service ni `/metrics` (AGENTS.md §6.1) ni sondas HTTP, porque en modo
  worker Medusa no sirve la API. Si el Rol A confirma que `/health` responde en
  ese modo, se agrega la `livenessProbe`.
- `OTEL_SERVICE_NAME` distinto (`svc-tienda` / `svc-tienda-worker`) para
  distinguirlos en Tempo.

### Jobs de Medusa (en `tienda/svc-tienda/`)

| Job | Hook | Wave | Comando | Qué hace |
|---|---|---|---|---|
| `medusa-migrate` | `Sync` + `BeforeHookCreation` | 0 | `npx medusa db:migrate` | Migra el esquema `medusa` **antes** de arrancar server y worker |
| `medusa-seed` | `Sync` + `BeforeHookCreation` | 2 | `npx medusa exec ./src/scripts/seed.ts` | Siembra región MXN, envío, pago manual, 4 categorías y 24 platillos. Idempotente. Imprime la Publishable Key |

**Por qué viven en `tienda/svc-tienda/` y no en `tienda/jobs/`:**

1. Tekton actualiza el tag de imagen solo en `tienda/svc-tienda/kustomization.yaml`;
   en otra carpeta los Jobs se quedarían con un SHA viejo.
2. Las waves 0 → 1 → 2 solo ordenan recursos dentro de la misma Application.

Prohibido migrar o sembrar en el arranque de los pods: con 2 réplicas habría
una condición de carrera (AGENTS.md §7).

### `svc-cocina` y `svc-lealtad`

- **Caos solo por Git** (Demo 3): `CHAOS_ERROR_RATE` (cocina, `"0"` a `"1"`) y
  `CRASH_ON_START` (ambos). Nunca `kubectl scale --replicas=0`: Argo CD lo revierte.
- `readOnlyRootFilesystem: true`: no escriben en disco.
- `svc-lealtad` tiene `replicas: 1` fijo: es el Deployment de la prueba de
  self-heal (Demo 2b).

### `frontend` y HPA

- El Deployment **no define `spec.replicas`**: si lo hiciera, Argo CD
  (`selfHeal`) y el HPA se pelearían (AGENTS.md §6.4).
- HPA `autoscaling/v2`: mínimo 2, máximo 5, CPU al 60 %. Sube hasta 2 pods cada
  30 s y baja de 1 en 1 tras 2 min de estabilidad (para que el pico se vea en la demo).
- `.next/cache` montado como `emptyDir` (256 Mi).

## Ingress — `tienda/ingress.yaml`

| Host | Destino |
|---|---|
| `pollos.<IP>.nip.io` | `frontend:8000` (tienda) |
| `admin.pollos.<IP>.nip.io` | `svc-tienda:9000` (Admin de Medusa en `/app`) |

`ingressClassName: nginx` y `proxy-body-size: 10m` (subida de imágenes desde el Admin).
Grafana (`grafana.pollos.<IP>.nip.io`) lo publica el Rol C. Argo CD y Tekton
están en `infra/ingress-plataforma/`.

La `<IP>` debe coincidir en el Ingress, en los CORS de `svc-tienda` y en
`BASE_URL` del frontend.
