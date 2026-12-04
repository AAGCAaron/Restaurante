# AGENTS.md — Los Pollos Hermanos (Proyecto Final DevOps 2026)

> **Propósito:** Este documento es el contrato técnico y operativo para todo agente de IA y desarrollador que trabaje en este workspace. Define la arquitectura aprobada, los invariantes no negociables, los límites de propiedad entre repositorios y roles, las especificaciones de cada microservicio, los estándares de CI/CD, GitOps y observabilidad, y los criterios obligatorios de verificación antes de dar una tarea por terminada.

---

## 1. Contexto, fuente de verdad y estado actual del workspace

Este workspace agrupa **dos repositorios independientes** bajo `Proyecto/` para implementar el **Proyecto 1 (Cafetería en línea)** adaptado como restaurante de pollo en línea (**Los Pollos Hermanos**):

- `Proyecto/pollos-app/` — Código fuente de los microservicios, pruebas, `Containerfile`s, scripts de carga (`k6`) y pipelines de **Tekton** (CI).
- `Proyecto/pollos-gitops/` — Manifiestos declarativos de Kubernetes, Helm values, Kustomize, Sealed Secrets, dashboards y reglas de monitoreo leídos por **Argo CD** (CD).

### Jerarquía de fuentes de verdad
Ante cualquier duda o conflicto entre archivos, respeta estrictamente este orden de precedencia:
1. **`Proyecto/pollos-app/docs/PROPUESTA.md` (v3)** — Fuente de verdad técnica y de decisiones tomadas.
2. **`Proyecto/pollos-app/docs/ESTRUCTURA_PROYECTO.md`** — Estructura de carpetas y justificación de la separación en dos repositorios.
3. **Este archivo (`AGENTS.md`)** — Reglas operativas y contratos derivados de ambos documentos.
4. **Manifiestos y plantillas existentes en disco** — Varios archivos actuales son **plantillas base copiadas de clase sin adaptar todavía** (ver advertencia abajo).

> **ADVERTENCIA SOBRE EL ESTADO ACTUAL DEL REPOSITORIO (actualizado 2026-12-02):**
> - **Dos repos en GitHub:** este repo (`AAGCAaron/Restaurante`) contiene `Proyecto/pollos-app/`. Los manifiestos viven en **[`AAGCAaron/pollos-gitops`](https://github.com/AAGCAaron/pollos-gitops)**, que se clona localmente en `Proyecto/pollos-gitops/` (ignorado por el `.gitignore` de este repo). Ver la **Sección 13**.
> - `pollos-gitops` **ya está adaptado** (Plataforma/CD + Observabilidad): App-of-Apps, sync-waves, tienda, monitoreo y Sealed Secrets. Se borraron las plantillas viejas (`apps/argocd-application.yaml`, `monitoring/base-referencia/`, `tienda/postgres/01-statefulset-postgres.yaml`).
> - **Sigue sin adaptar:** `Proyecto/pollos-app/tekton/*.yaml` (`task-git-clone.yaml`, `task-build-push.yaml`, `pipeline-build-deploy.yaml`, `pipelinerun-demo.yaml`) son plantillas base con nombres genéricos (`build-and-deploy`, `app`, etc.).
> - **Todavía no existe código** en `pollos-app/frontend/`, `svc-tienda/`, `svc-cocina/` ni `svc-lealtad/`.
>
> **Regla para agentes:** No asumas que las plantillas de `tekton/` ya cumplen con la arquitectura final, ni las despliegues sin adaptarlas primero a los nombres, namespaces, versiones fijadas y especificaciones de `PROPUESTA.md`.

---

## 2. Invariantes arquitectónicos (Reglas no negociables)

Todo código, manifiesto YAML o pipeline generado o editado **debe** cumplir estas reglas sin excepción:

1. **Separación estricta CI / CD (`Tekton construye, Argo CD despliega`):**
   - `pollos-app/` **solo** contiene código fuente, tests, `Containerfile`s, `k6`, `docs/` y definiciones de Tekton.
   - `pollos-gitops/` **solo** contiene estado deseado para Kubernetes/Argo CD.
   - Tekton **nunca** hace commit a `pollos-app/` (evita bucles infinitos de webhooks); solo actualiza tags en `pollos-gitops/`.
2. **Prohibido `kubectl apply` manual tras el arranque inicial:**
   - El último `kubectl apply` manual en la cadena de despliegue de la aplicación y monitoreo es `apps/root.yaml` (patrón App-of-Apps).
   - Todo cambio posterior de configuración, réplicas, caos (`CHAOS_ERROR_RATE`, `CRASH_ON_START`) o tags debe entrar vía `git commit` + `git push` a `pollos-gitops/` (o mediante Tekton desde `pollos-app/`).
3. **Inmutabilidad de imágenes:**
   - **Prohibido** usar `:latest` en Deployments, Jobs o Pipelines.
   - Todas las imágenes propias se etiquetan y referencian siempre con el SHA del commit (`docker.io/<dockerhub-user>/pollos-<servicio>:<SHA>`).
4. **Cero secretos en texto plano en Git:**
   - **Prohibido** commitear archivos `.env`, contraseñas de BD, `JWT_SECRET`, `COOKIE_SECRET`, tokens de GitHub, `config.json` de Docker Hub o `botToken` de Telegram.
   - En Git solo se permiten `.env.example` (sin credenciales reales) y recursos cifrados **`SealedSecret`** en `pollos-gitops/sealed-secrets/`.
5. **Sin configuración hardcodeada en código ni en tiempo de build:**
   - Nunca hardcodear `OTEL_EXPORTER_OTLP_ENDPOINT`, URLs entre servicios (`COCINA_URL`, `LEALTAD_URL`, `MEDUSA_BACKEND_URL`), `DATABASE_URL` ni orígenes CORS.
   - Todo parámetro de entorno o endpoint debe inyectarse desde **ConfigMaps** o **Sealed Secrets**.
   - En Next.js (`frontend`), **prohibido** depender de variables `NEXT_PUBLIC_*` que se congelan durante `kaniko build` o hacer llamadas al backend durante `next build`.
6. **Stack unificado en Node.js 22 LTS + TypeScript:**
   - Los 4 microservicios (`frontend`, `svc-tienda`, `svc-cocina`, `svc-lealtad`) usan **Node.js 22 LTS** y **TypeScript**, con `Containerfile` multi-stage basado en `node:22-alpine` ejecutando bajo **usuario no root**.
   - Medusa está fijado exactamente en **`2.23.1`** en `package.json` (**sin `^` ni `~`**).
7. **Degradación elegante (resiliencia del checkout):**
   - Si `svc-cocina` o `svc-lealtad` están caídos o lentos, `svc-tienda` (`frontend` → `svc-tienda` → `postgres`) **debe seguir vendiendo**. El subscriber asíncrono nunca puede tumbar o revertir un pedido confirmado.
8. **Versiones fijadas contra Kubernetes v1.28:**
   - No actualizar componentes de plataforma a versiones cuya matriz oficial haya eliminado soporte para Kubernetes **1.28** (ver Sección 8).

---

## 3. Topología del workspace y mapa de carpetas

```text
Proyecto/
├── pollos-app/                                  # Repositorio 1: Código fuente + CI
│   ├── frontend/                                # Next.js (Medusa Next.js Starter adaptado)
│   │   ├── public/images/menu/                  # Imágenes locales y ligeras del menú (sin dependencia de internet)
│   │   ├── instrumentation.ts                   # OpenTelemetry (@vercel/otel)
│   │   ├── tests/                               # Pruebas Vitest
│   │   └── Containerfile                        # Multi-stage node:22-alpine, next output: "standalone", non-root
│   ├── svc-tienda/                              # Medusa.js 2.23.1 (modos server y worker)
│   │   ├── instrumentation.ts                   # registerOtel (http, query, workflows, db) + winston trace_id
│   │   ├── src/api/metrics/route.ts             # Endpoint /metrics (prom-client + restaurante_pedidos_total)
│   │   ├── src/api/middlewares.ts               # Métricas HTTP usando patrón de ruta (baja cardinalidad)
│   │   ├── src/subscribers/order-placed.ts      # Fan-out asíncrono hacia svc-cocina y svc-lealtad
│   │   ├── src/scripts/seed.ts                  # Seed idempotente (MXN, 4 categorías, 24 platillos, API key)
│   │   ├── tests/                               # Pruebas Vitest
│   │   └── Containerfile                        # Multi-stage node:22-alpine, non-root
│   ├── svc-cocina/                              # Microservicio Fastify: seguimiento/comandas
│   │   ├── src/                                 # Endpoints /comandas, /health, /metrics + chaos flags
│   │   ├── otel.js                              # @opentelemetry/sdk-node + auto-instrumentations-node
│   │   ├── tests/                               # Pruebas Vitest
│   │   └── Containerfile
│   ├── svc-lealtad/                             # Microservicio Fastify: servicio distintivo de puntos
│   │   ├── src/                                 # Endpoints /puntos, /health, /metrics + CRASH_ON_START
│   │   ├── otel.js                              # @opentelemetry/sdk-node + auto-instrumentations-node
│   │   ├── tests/                               # Pruebas Vitest
│   │   └── Containerfile
│   ├── tekton/                                  # Tasks, Pipeline build-servicio, Triggers CEL, EventListener, gosmee
│   ├── loadtest/                                # pedido.js (k6 para CronJob, datos reales y prueba HPA)
│   ├── compose.dev.yaml                         # Entorno local (solo PostgreSQL + Redis)
│   ├── .env.example                             # Plantilla de variables locales (sin secretos reales)
│   ├── README.md                                # Guía reproducible, diagrama, versiones y tiempos medidos
│   └── docs/
│       ├── PROPUESTA.md                         # Propuesta técnica v3 (fuente de verdad)
│       ├── ESTRUCTURA_PROYECTO.md               # Organización de repositorios y carpetas
│       ├── proyecto-final-devops-2026.html      # Enunciado y rúbrica (referencia)
│       ├── arquitectura.png                     # Diagrama de arquitectura (por generar/mantener)
│       ├── presentacion.pdf                     # Presentación final
│       └── evidencias/                          # Capturas: Argo Synced/Healthy, PipelineRun, targets UP, Telegram
│
└── pollos-gitops/                               # Repositorio 2 (AAGCAaron/pollos-gitops, clonado aquí): Manifiestos Kubernetes + CD
    ├── apps/                                    # root.yaml (App-of-Apps) + una Application por componente
    ├── infra/
    │   └── nfs/                                 # StorageClass nfs-client y provisioner
    ├── tienda/                                  # Namespace: tienda
    │   ├── postgres/                            # StatefulSet + PVC 5Gi + initdb ConfigMap (3 esquemas/usuarios)
    │   ├── redis/                               # Deployment Redis 7.4 (sin PVC)
    │   ├── svc-tienda/                          # Deployment (server + worker), Service, ConfigMap, kustomization.yaml
    │   ├── svc-cocina/                          # Deployment, Service, ConfigMap, kustomization.yaml
    │   ├── svc-lealtad/                         # Deployment, Service, ConfigMap, kustomization.yaml
    │   ├── frontend/                            # Deployment (sin replicas fijas), Service, HPA, ConfigMap, kustomization.yaml
    │   ├── jobs/                                # Jobs idempotentes: medusa-migrate, medusa-seed, k6 (CronJob + Job)
    │   └── ingress.yaml                         # Reglas Ingress nip.io (tienda y admin)
    ├── monitoring/                              # Namespace: monitoring
    │   ├── servicemonitors/                     # Un ServiceMonitor por microservicio (4)
    │   ├── scrapeconfig-nfs.yaml                # ScrapeConfig para node_exporter 1.8 en VM NFS externa
    │   ├── prometheusrules/                     # Las 6 reglas de alerta obligatorias
    │   ├── alertmanagerconfig/                  # Receptor Telegram + rutas
    │   ├── dashboards/                          # 3 JSON ConfigMaps (grafana_dashboard: "1"): infra, app, negocio
    │   └── values/                              # Helm values: kube-prometheus-stack, loki, tempo, alloy
    ├── sealed-secrets/                          # SealedSecrets para tienda, tekton-pipelines y monitoring
    └── README.md
```

---

## 4. Gobernanza de equipo, propiedad de carpetas y flujo Git

### Matriz de propiedad por integrante (`ESTRUCTURA_PROYECTO.md` §4 + adaptación operativa)
Cuando trabajes bajo un integrante asignado o una solicitud acotada a un frente, **no modifiques carpetas de otro integrante** salvo instrucción explícita:

| Integrante | Alcance / Frente | Carpetas bajo su propiedad | Responsabilidad principal y demo |
|---|---|---|---|
| **Integrante 1** | **Solo A (Backend Medusa + CI)** | `pollos-app/svc-tienda/`, `pollos-app/compose.dev.yaml`, `pollos-app/tekton/` | • Scaffold de Medusa `2.23.1` + `compose.dev.yaml` (Postgres y Redis locales para los 3).<br>• `seed.ts` (24 platillos, región `MXN`, envío y pago manual).<br>• Subscriber `order.placed` (llamadas a `svc-cocina`/`svc-lealtad` con timeout y reintentos).<br>• `/metrics` (`restaurante_pedidos_total`), `/health`, OTel (`instrumentation.ts`) y logs JSON.<br>• `Containerfile`, pruebas Vitest y pipeline de Tekton (adaptando `tekton-argocd/`, Kaniko, Triggers CEL y `gosmee`).<br>• **En la demo:** presenta **Demo 1** (commit en vivo → Tekton → despliegue). |
| **Integrante 2** | **Solo A (Frontend completo)** | `pollos-app/frontend/` | • Adapta el Medusa Next.js Starter con la marca **Los Pollos Hermanos** e imágenes locales en `public/images/menu/`.<br>• Flujo completo: menú → carrito → checkout → página `/pedido/:id` (consulta a `svc-cocina`).<br>• Ajustes para K8s: `force-dynamic`, variables en runtime (`MEDUSA_BACKEND_URL`, `MEDUSA_PUBLISHABLE_KEY`), `/api/health`, `/api/metrics` y `@vercel/otel`.<br>• `Containerfile` (`output: "standalone"`) y pruebas (`lint` + `vitest`).<br>• **En la demo:** presenta el **problema, la marca y el recorrido de la tienda**. |
| **Integrante 3** | **A ligero (Fastify) + adaptaciones de B y C** | `pollos-app/svc-cocina/`, `pollos-app/svc-lealtad/`, `pollos-app/loadtest/` y **todo `pollos-gitops/`** | • **De A:** `svc-cocina` y `svc-lealtad` (2 microservicios chicos en Fastify casi idénticos: `/health`, `/metrics`, SQL idempotente, OTel + `pino` `trace_id`, `CHAOS_ERROR_RATE`, `CRASH_ON_START`, `Containerfile` y pruebas).<br>• **De B (reutilizando `d:\DevOps` / VMs):** Clúster, NFS (`11-storageclass-nfs-csi`), Postgres StatefulSet (`12-statefulset`), Redis, Ingress `nip.io`, Sealed Secrets, Argo CD (app-of-apps + sync-waves) y HPA.<br>• **De C (reutilizando `d:\DevOps` / VMs):** `kube-prometheus-stack`, `ServiceMonitor`s, 3 dashboards, 6 alertas + bot de Telegram, Alloy + Loki + Tempo (desde `monitoreo-Limpio`) y script `k6`.<br>• **En la demo:** presenta **Demo 2** (resiliencia BD/Argo CD) y **Demo 3** (falla 5xx → Grafana → Loki → Tempo → Telegram), o se reparten Demo 2 y Demo 3 entre 2 personas para hablar todos igual. |

> **Regla de acotamiento para agentes:** Cualquiera que sea la asignación vigente del usuario, **el agente debe limitar sus ediciones estrictamente al servicio, carpeta o integrante pedido**. (Para la rúbrica del pitch en `PROPUESTA.md` §15, los frentes siguen cubriendo los 3 roles conceptuales: Desarrollo/CI, Plataforma/CD y SRE/Observabilidad).

### Convenciones de Git y ramas de trabajo
- La rama `main` está protegida conceptualmente: trabajar en ramas `feat/<servicio>-<cambio>` o `fix/<servicio>-<cambio>` y abrir Pull Request hacia `main`.
- **Ramas iniciales disponibles en el repositorio:**
  - `feat/frontend-setup` — Storefront Next.js (`pollos-app/frontend/`)
  - `feat/svc-tienda-setup` — Medusa.js `2.23.1` (`pollos-app/svc-tienda/`)
  - `feat/svc-cocina-setup` — Microservicio Fastify de comandas (`pollos-app/svc-cocina/`)
  - `feat/svc-lealtad-setup` — Microservicio Fastify de puntos (`pollos-app/svc-lealtad/`)
  - `feat/tekton-setup` — Pipelines y triggers CI (`pollos-app/tekton/`)
  - ~~`feat/gitops-setup`~~ y ~~`feat/monitoring-setup`~~ — **ya fusionadas** (PR #1, #2, #3). Los cambios a manifiestos ahora se hacen con rama + PR en el repo `pollos-gitops`.
- Nunca romper nombres de servicios Kubernetes, puertos o rutas HTTP acordadas sin actualizar explícitamente tanto el productor como el consumidor en ambos repositorios bajo coordinación.
- Mensajes de commit automáticos de Tekton hacia `pollos-gitops`: `ci(<servicio>): <SHA>`.

---

## 5. Arquitectura de microservicios y contratos

### Resumen de servicios y réplicas

| Servicio | Stack | Rol en enunciado | Réplicas | Notas clave |
|---|---|---|---|---|
| `frontend` | Next.js (Medusa Starter adaptado) | Frontend | **2** (HPA 2–5) | Menú, carrito, checkout y página **"¿Dónde está mi pedido?"** (`/pedido/:id`) |
| `svc-tienda` | Medusa `2.23.1` (`MEDUSA_WORKER_MODE=server`) | **Menú + pedidos** | **2** | Catálogo, carrito, checkout, pedidos, admin y `/metrics` |
| `svc-tienda-worker` | Misma imagen (`MEDUSA_WORKER_MODE=worker`) | (auxiliar, no cuenta entre los 4) | **1** | Ejecuta subscribers (`order.placed`) y jobs programados |
| `svc-cocina` | Node.js 22 + Fastify | Seguimiento del pedido | **2** | Ciclo `recibido → preparando → listo → entregado` |
| `svc-lealtad` | Node.js 22 + Fastify | **Servicio distintivo** | **1** | Puntos por compra (`1 punto / $10 MXN`, floor). Se usa para prueba `self-heal` de Argo CD |

> **Plan B de narrativa (no requiere cambios de código):** Si el profesor exige separar "menú" y "pedidos", `svc-tienda` se presenta como **menú + checkout** y `svc-cocina` como el servicio de **pedidos** del restaurante (dueño del ciclo de vida de la orden).

### Flujo de datos de un pedido (Síncrono vs Asíncrono)

```text
[Síncrono - Checkout]
Cliente ─► Ingress ─► frontend ─► svc-tienda (server) ─► PostgreSQL (esquema medusa)
                                        │
                              evento "order.placed" (Redis)
                                        ▼
[Asíncrono - Fan-out]         svc-tienda-worker (subscriber)
                                ├──► POST svc-cocina  /comandas ─► PostgreSQL (esquema cocina)
                                └──► POST svc-lealtad /puntos   ─► PostgreSQL (esquema lealtad)

[Síncrono - Tracking]
Cliente ─► frontend /pedido/:id ─► svc-cocina GET /comandas/:orderId ─► PostgreSQL (esquema cocina)
```

### Contrato transversal obligatorio (Aplica a los 4 servicios)

| Aspecto | Backends (`svc-tienda`, `svc-cocina`, `svc-lealtad`) | `frontend` (Next.js) |
|---|---|---|
| **Liveness Probe** | `GET /health` → **Solo verifica el proceso**. **Prohibido** consultar BD o Redis aquí (evita reinicios en cascada si cae Postgres). | `GET /api/health` |
| **Readiness Probe** | `GET /health?ready=1` → Verifica proceso + conexión PostgreSQL (+ Redis en `svc-tienda`). | `GET /api/health` |
| **Métricas Prometheus** | `GET /metrics` (`prom-client`): `http_requests_total{service,method,route,status}`, histograma `http_request_duration_seconds` y métricas de negocio. | `GET /api/metrics` (métricas por defecto de Node; req/s y 5xx HTTP del frontend vienen del Ingress controller). |
| **ServiceMonitor** | 1 por servicio en `monitoring/servicemonitors/`. | 1 dedicado en `monitoring/servicemonitors/`. |
| **Logs JSON (`stdout`)** | Campos obligatorios: `level`, `service`, `msg`, `trace_id`, `span_id`. | Igual (logger `pino` en servidor). |
| **OpenTelemetry → OTLP** | `OTEL_EXPORTER_OTLP_ENDPOINT` y `OTEL_SERVICE_NAME` desde ConfigMap (apuntando a `http://alloy.monitoring:4318`). | `instrumentation.ts` con `@vercel/otel`. |
| **Pruebas automatizadas** | Vitest (`npm test` ejecutado en Tekton). | ESLint/lint + Vitest. |
| **Containerfile** | Multi-stage, base `node:22-alpine`, usuario no root. | Multi-stage, base `node:22-alpine`, `output: "standalone"`, usuario no root. |

---

## 6. Especificación detallada por servicio

### 6.1 `svc-tienda` (Medusa.js `2.23.1`)
- **Dos modos con la misma imagen:**
  - Deployment `svc-tienda`: `MEDUSA_WORKER_MODE=server` (2 réplicas).
  - Deployment `svc-tienda-worker`: `MEDUSA_WORKER_MODE=worker` (1 réplica).
- **Métricas (`/metrics` y middleware):**
  - Endpoint custom en `src/api/metrics/route.ts`.
  - Middleware global en `src/api/middlewares.ts`. **Regla crítica de cardinalidad:** la etiqueta `route` debe registrar siempre el **patrón de ruta** (p. ej. `/store/carts/:id`), **nunca** la URL concreta con UUIDs/IDs.
  - Métrica oficial de negocio `restaurante_pedidos_total` (Counter): su función `collect()` debe consultar el total acumulado de pedidos en PostgreSQL con **caché en memoria de 15 segundos**. No incrementar contadores en memoria ni dentro del `worker` (el worker no expone `/metrics` y los contadores en memoria se pierden en cada redeploy).
- **Trazas y Logs (`trace_id`):**
  - `instrumentation.ts` usa `registerOtel` habilitando instrumentaciones `http`, `query`, `workflows` y `db` (indispensable para ver spans de PostgreSQL en Tempo).
  - Agregar `@opentelemetry/instrumentation-winston` para inyectar `trace_id` en los logs JSON nativos de Medusa (`NODE_ENV=production`).
  - **Respaldo obligatorio:** Todo código custom (subscriber `order-placed.ts`, rutas `/metrics` y middlewares) debe usar un logger **`pino` propio** con inyección de contexto OTel (`trace_id`, `span_id`), garantizando el flujo "log de error → traza" aunque el logger interno de Medusa falle al correlacionar.
- **Subscriber `src/subscribers/order-placed.ts`:**
  - Escucha `order.placed` vía Redis.
  - Envía `POST` a `${COCINA_URL}/comandas` y `${LEALTAD_URL}/puntos` enviando `orderId`, `customerId`, `total` y detalle de platillos.
  - **Resiliencia obligatoria:** timeout de **2 segundos** por petición y **3 reintentos con backoff exponencial**. Si falla tras los reintentos, registra un log `level: "error"` con su `trace_id` y termina sin lanzar excepción no controlada.
  - *(Semana 4)* Propagar `traceparent` dentro del payload del evento o metadata para enlazar la traza asíncrona del worker mediante *span link*.
- **Seed idempotente (`src/scripts/seed.ts`):**
  - Si ya existen productos en la BD, finaliza sin duplicar datos.
  - Debe dejar funcional el flujo completo sin intervención manual en Admin:
    - Región **México (`MXN`)**, Sales Channel y **Publishable API Key** (impresa en stdout del Job para copiarla una vez al ConfigMap del frontend).
    - Stock location y fulfillment manual con 2 opciones: `"Para llevar"` (`$0`) y `"A domicilio"` (`$35`).
    - Proveedor de pago `pp_system_default` (pago manual).
    - **4 categorías** y **24 platillos** exactos (6 por categoría), todos con `manage_inventory: false`:
      - *Entradas:* Alitas Hermanos (6 pz), Papas a la francesa, Aros de cebolla, Ensalada de col, Elote asado, Puré con gravy.
      - *Platos fuertes:* Pollo frito clásico (2 pz), Pollo frito picante (2 pz), Cubeta familiar (8 pz), Sándwich de pollo crujiente, Tiras de pollo (5 pz), Combo Hermanos (pollo + 2 guarniciones + bebida).
      - *Bebidas:* Limonada de la casa, Horchata, Agua de jamaica, Refresco 600 ml, Té helado, Café americano.
      - *Postres:* Pay de limón, Brownie con helado, Churros con cajeta, Flan napolitano, Helado de vainilla, Galleta gigante.
- **Variables de entorno:**
  - *Sealed Secret:* `JWT_SECRET`, `COOKIE_SECRET`, `DATABASE_URL` (usuario `medusa`).
  - *ConfigMap:* `STORE_CORS`, `ADMIN_CORS`, `AUTH_CORS`, `REDIS_URL`, `MEDUSA_WORKER_MODE`, `COCINA_URL`, `LEALTAD_URL`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME`.

### 6.2 `svc-cocina` (Node.js 22 + Fastify)
- **Responsabilidad:** Cola de comandas y seguimiento de preparación (`recibido → preparando → listo → entregado`).
- **Base de datos:** Esquema `cocina` en PostgreSQL 16. Crea sus tablas al arranque mediante SQL idempotente (`CREATE TABLE IF NOT EXISTS`).
- **Endpoints:**
  - `POST /comandas` — Registra comanda. **Idempotente** usando `orderId` como llave única (`UNIQUE` / `ON CONFLICT DO NOTHING` o upsert seguro), evitando duplicados ante reintentos del subscriber.
  - `GET /comandas/:orderId` — Consulta el estado actual para la vista del cliente.
  - `GET /health` y `GET /health?ready=1`.
  - `GET /metrics` — Incluye `http_requests_total`, `http_request_duration_seconds`, `cocina_comandas_pendientes` (Gauge) y `cocina_tiempo_preparacion_seconds` (Histogram).
- **Instrumentación y logs:**
  - Carga OTel antes que Fastify mediante `node --import ./otel.js` usando `@opentelemetry/sdk-node` + `@opentelemetry/auto-instrumentations-node` (`http`, `fastify`, `pg`, `pino`).
  - Logger Fastify (`pino`) emite JSON con `trace_id` y `span_id` automáticos.
- **Banderas de Chaos Engineering (para Demo 3):**
  - `CHAOS_ERROR_RATE` (en ConfigMap, valor normal `"0"`, rango `"0"` a `"1"`): cuando es `> 0`, `GET /comandas/:orderId` responde HTTP `500` con esa probabilidad y escribe un log `level: "error"` con su `trace_id`.
  - `CRASH_ON_START` (opcional para Plan B, valor normal `"false"`): provoca fallo fatal al iniciar si es `"true"`.

### 6.3 `svc-lealtad` (Node.js 22 + Fastify)
- **Responsabilidad:** Servicio distintivo de puntos de lealtad por compra.
- **Base de datos:** Esquema `lealtad` en PostgreSQL 16. Tablas creadas con `CREATE TABLE IF NOT EXISTS` al arrancar.
- **Regla de negocio:** Otorga **`Math.floor(total_mxn / 10)`** (1 punto por cada $10 MXN del total del pedido, redondeado hacia abajo).
- **Endpoints:**
  - `POST /puntos` — Suma puntos al cliente. **Idempotente** usando `orderId` como llave única.
  - `GET /puntos/:customerId` — Consulta el saldo de puntos del cliente.
  - `GET /health` y `GET /health?ready=1`.
  - `GET /metrics` — Incluye métricas HTTP estándar y `lealtad_puntos_otorgados_total` (Counter).
- **Instrumentación y caos:**
  - `node --import ./otel.js` idéntico a `svc-cocina`.
  - Soportar `CRASH_ON_START` (`"false"` por defecto) para el Plan B de la Demo 3 (`CrashLoopBackOff` controlado por GitOps que dispara `MicroservicioCaido` y `PodReiniciandose`).

### 6.4 `frontend` (Next.js — Medusa Starter adaptado)
- **Ajustes obligatorios al Medusa Starter:**
  1. **Build desconectado del backend:** Kaniko construye sin backend vivo. Todas las páginas que consultan catálogo/categorías/productos deben declararse con `export const dynamic = "force-dynamic"`, nunca depender de `generateStaticParams` llamando a Medusa en build time.
  2. **Variables en runtime (no `NEXT_PUBLIC_*`):** Leer `MEDUSA_BACKEND_URL`, `MEDUSA_PUBLISHABLE_KEY` y `COCINA_URL` en el lado servidor desde ConfigMap para que una sola imagen funcione en cualquier clúster/entorno.
  3. **Imágenes locales del menú:** Almacenar imágenes ligeras optimizadas en `frontend/public/images/menu/` para cero dependencia de internet durante la demostración.
- **Trazas y propagación:**
  - `instrumentation.ts` con `@vercel/otel`. Los `fetch` ejecutados en Server Components / Route Handlers hacia `svc-tienda` y `svc-cocina` deben propagar cabeceras W3C Trace Context (`traceparent`) para generar la traza completa `frontend → backend → postgres`.
- **Autoescalado (HPA):**
  - El Deployment de `frontend` **NO debe definir el campo `spec.replicas`**, para evitar conflictos de reconciliación entre Argo CD (`selfHeal`) y el HPA (`minReplicas: 2`, `maxReplicas: 5`, métrica CPU `60%`).

---

## 7. Capa de datos y almacenamiento persistente

### PostgreSQL 16 (StatefulSet en `tienda`)
- **Imagen:** PostgreSQL 16.
- **Almacenamiento:** `volumeClaimTemplates` sobre `StorageClass` `nfs-client` (default del clúster), tamaño **5 Gi**.
- **Requisitos críticos para correr sobre NFS:**
  - Variable `PGDATA=/var/lib/postgresql/data/pgdata` (subdirectorio obligatorio para evitar error por directorio `lost+found` o permisos raíz del mount).
  - `securityContext.fsGroup: 999`.
  - Export en el servidor NFS externo configurado con `rw,sync,no_subtree_check,no_root_squash`.
- **Aislamiento multi-esquema (1 servidor, 3 esquemas, 3 usuarios):**
  - Script SQL montado en `/docker-entrypoint-initdb.d/` desde ConfigMap (contraseñas leídas desde Sealed Secret).
  - Usuarios y esquemas dedicados: `medusa`, `cocina` y `lealtad`. Cada usuario tiene permisos **únicamente** sobre su propio esquema.

### Redis 7.4 (Deployment en `tienda`)
- Deployment sin PVC.
- Indispensable como event bus, caché, workflow engine, locking distribuido y sesiones para permitir **2 réplicas** de `svc-tienda`.

### Jobs idempotentes (`pollos-gitops/tienda/jobs/`)
- **Prohibido** correr migraciones o seeds en el `entrypoint`/`CMD` de los pods de `svc-tienda` (condición de carrera con 2 réplicas).
- **`medusa-migrate`:** Ejecuta `npx medusa db:migrate`. Configurado como hook `Sync` de Argo CD (`argocd.argoproj.io/hook: Sync`, `argocd.argoproj.io/hook-delete-policy: BeforeHookCreation`) en sync-wave `0`.
- **`medusa-seed`:** Ejecuta `npx medusa exec ./src/scripts/seed.ts` en sync-wave `2`. Idempotente.

---

## 8. Plataforma, versiones fijadas y dimensionamiento

### Clúster y nodos (Opción B — Kubernetes v1.28)
- **Control Plane (Master):** plano de control.
- **Worker 1:** workloads de `tienda`, `tekton-pipelines`, `argocd`, `ingress-nginx` (mínimo **8 GB RAM, 4 vCPU**).
- **Worker 2:** workloads de `monitoring` y réplicas distribuidas de `tienda` (mínimo **8 GB RAM, 4 vCPU**).
- **VM Servidor NFS (externa):** exports NFS + `node_exporter` **1.8** como servicio `systemd`.
- **Namespaces:** `tienda`, `monitoring`, `tekton-pipelines`, `argocd`, `kube-system` (Sealed Secrets).

### Versiones fijadas (Inmutables para compatibilidad con K8s 1.28)

| Componente | Versión fijada | Notas |
|---|---|---|
| Kubernetes | `v1.28` | Clúster de clase |
| Tekton Pipelines | `v0.62.9` (LTS) | Última rama compatible con K8s 1.28 |
| Tekton Triggers | `v0.29.2` | Emparejado con Pipelines v0.62 |
| Tekton Dashboard | `v0.51.0` | Emparejado con Pipelines v0.62 (primera en ghcr.io; gcr.io da 403) |
| Argo CD | `v2.14.21` | Matriz oficial soporta K8s 1.28–1.31 |
| `kube-prometheus-stack` (Helm) | `72.9.1` (operator `v0.82.2`) | Soporta `telegramConfigs` y `alertmanagerConfigMatcherStrategy` |
| Loki (Helm) | `6.55.0` (Loki `3.6.7`) | Modo `SingleBinary`, PVC 10 Gi, retención 7d |
| Tempo (Helm `tempo`) | `1.24.4` (Tempo `2.9.0`) | Modo monolítico, PVC 5 Gi, retención 72h |
| Grafana Alloy (Helm) | `1.16.0` | DaemonSet en `monitoring` |
| Sealed Secrets (Helm) | `2.22.0` (controller `0.41.2`) | Namespace `kube-system` |
| `ingress-nginx` (Helm, si falta) | `4.11.8` (controller `1.11.8`) | — |
| `nfs-subdir-external-provisioner` | `4.0.18` | StorageClass `nfs-client` (default) |
| `metrics-server` (Helm) | `3.12.2` (`0.7.2`) | Requerido por HPA |
| Kaniko executor | `v1.23.2` | Sin contenedores privilegiados |
| `gosmee` | Fijar tag al instalar | Túnel desde `smee.io` hacia EventListener y Argo CD |
| PostgreSQL / Redis | `16` / `7.4` | — |
| Node.js / Medusa | `22 LTS` / `2.23.1` | Sin `^` en `package.json` |

### Presupuesto de recursos (`requests` / `limits`) — Obligatorio en todo Deployment/StatefulSet/Task

| Contenedor / Carga | `requests` (CPU / RAM) | `limits` (CPU / RAM) |
|---|---|---|
| `svc-tienda` (×2) y `svc-tienda-worker` (×1) | `250m` / `512Mi` | `1` / `1Gi` |
| `frontend` (×2) | `100m` / `256Mi` | `500m` / `512Mi` |
| `svc-cocina` (×2) y `svc-lealtad` (×1) | `50m` / `96Mi` | `250m` / `256Mi` |
| `postgres` | `250m` / `512Mi` | `1` / `1Gi` |
| `redis` | `50m` / `128Mi` | `250m` / `256Mi` |
| Task Kaniko (`build-push`) | `500m` / `1Gi` (medido: pico ~620Mi en `svc-tienda`) | `2` / `3Gi` |

### PVCs obligatorios (`Bound` en `kubectl get pvc -A`)
- `postgres`: **5 Gi**
- `prometheus`: **10 Gi** (retención 7 días)
- `grafana`: **2 Gi**
- `alertmanager`: **1 Gi**
- `loki`: **10 Gi** (retención 7 días)
- `tempo`: **5 Gi** (retención 72 h)

### Dominios Ingress (`nip.io`)
- `pollos.<IP>.nip.io` → `frontend`
- `admin.pollos.<IP>.nip.io` → `svc-tienda` (panel admin Medusa)
- `grafana.pollos.<IP>.nip.io` → Grafana
- `argocd.pollos.<IP>.nip.io` → Argo CD
- `tekton.pollos.<IP>.nip.io` → Tekton Dashboard

---

## 9. Estándares de CI (Tekton) y CD (Argo CD)

### Tekton (`pollos-app/tekton/`)
- **Pipeline único parametrizado `build-servicio`:**
  1. `git-clone`: clona exactamente `revision = $(params.revision)` (SHA).
  2. `test`: ejecuta `npm ci && npm test` dentro de `<servicio>/`.
  3. `build-push`: Kaniko `v1.23.2` sin privilegios con caché en Docker Hub:
     - `--context=dir://$(workspaces.source.path)/<servicio>`
     - `--dockerfile=Containerfile`
     - `--destination=docker.io/<dockerhub-user>/pollos-<servicio>:$(params.revision)`
     - `--cache=true --cache-repo=docker.io/<dockerhub-user>/pollos-cache`
  4. `update-gitops`: clona `pollos-gitops`, cambia sólo el `newTag` de la imagen en `tienda/<servicio>/kustomization.yaml` (con `sed`: `kustomize edit set image` reescribe el archivo y despega los comentarios), hace commit `ci(<servicio>): <SHA>` y push a `main`.
- **Triggers (`pollos-listener`):**
  - Entrada vía `GitHub webhook → smee.io → gosmee (Deployment en tekton-pipelines) → EventListener`.
  - Un `Trigger` por cada uno de los 4 servicios:
    1. Interceptor `github` (valida `github-webhook-secret` y evento `push`).
    2. Interceptor **CEL** filtrando rama `refs/heads/main` y cambios en la carpeta del servicio correspondiente:
       ```cel
       body.ref == 'refs/heads/main' &&
       body.commits.exists(c, (c.added + c.modified + c.removed).exists(f, f.startsWith('<servicio>/')))
       ```
- **Sealed Secrets requeridos en `tekton-pipelines`:** `dockerhub-config`, `github-gitops-token` (fine-grained PAT con escritura **únicamente** en `pollos-gitops`), `github-webhook-secret`.
- **Objetivo de rendimiento (Demo 1):** El build de `frontend` con caché caliente debe tardar **< 2:30 min** (nunca reconstruir Medusa durante la Demo 1).

### Argo CD (`pollos-gitops/apps/`)
- **App-of-Apps:** `apps/root.yaml` gestiona:
  - Tienda: `frontend`, `svc-tienda`, `svc-cocina`, `svc-lealtad`, `postgres`, `redis` (y jobs/ingress).
  - Monitoreo: `monitoring-config` + Applications Helm para `kube-prometheus-stack`, `loki`, `tempo`, `alloy` con versiones fijadas.
- **Política de sincronización en todas las Applications:**
  - `syncPolicy.automated: { prune: true, selfHeal: true }`
  - `syncOptions: [CreateNamespace=true, ServerSideApply=true]` (`ServerSideApply` es obligatorio por el tamaño de los CRDs de `kube-prometheus-stack`).
- **Sync-waves estrictas:**
  - Wave `-2`: Sealed Secrets y ConfigMaps.
  - Wave `-1`: `postgres` y `redis`.
  - Wave `0`: Job `medusa-migrate` (`hook: Sync`, `hook-delete-policy: BeforeHookCreation`).
  - Wave `1`: `svc-tienda` y `svc-tienda-worker`.
  - Wave `2`: Job `medusa-seed`, `svc-cocina`, `svc-lealtad` y `frontend`.
- **Detección rápida de cambios:**
  - Segundo canal de `smee.io` + `gosmee` apuntando a `argocd-server` (`/api/webhook`).
  - Respaldo: `timeout.reconciliation: "60s"` en configuración de Argo CD.
- **Reinicio automático ante cambios de ConfigMap:** Usar `configMapGenerator` de Kustomize en cada servicio para generar sufijo hash (fundamental para que `CHAOS_ERROR_RATE` reinicie pods automáticamente).

---

## 10. Estándares de Observabilidad, Alertamiento y Load Testing

### Métricas de negocio y PromQL oficial
- `restaurante_pedidos_total` (`svc-tienda`, Counter consultado en BD con caché 15 s). Agregación oficial entre 2 réplicas usando `max()`:
  ```promql
  max(rate(restaurante_pedidos_total[5m])) * 60
  ```
- `cocina_comandas_pendientes` (`svc-cocina`, Gauge).
- `cocina_tiempo_preparacion_seconds` (`svc-cocina`, Histogram — p95 de preparación).
- `lealtad_puntos_otorgados_total` (`svc-lealtad`, Counter).

### Scraping (`monitoring/`)
- 4 `ServiceMonitor` (uno por servicio, incluyendo `frontend`).
- 1 `ScrapeConfig` apuntando al `node_exporter` 1.8 de la VM externa del servidor NFS.

### Las 6 reglas de alerta obligatorias (`PrometheusRule`)
Todas las reglas **deben** incluir las etiquetas `severity`, `namespace` y `service` (o nodo/instancia según aplique).

| Alerta | Expresión base | `for` | Severidad |
|---|---|---|---|
| `MicroservicioCaido` | `up{namespace="tienda"} == 0` **y** `absent(up{namespace="tienda",service="<svc>"})` por cada servicio (evita punto ciego si réplicas = 0) | `1m` | `critical` |
| `PodReiniciandose` | `increase(kube_pod_container_status_restarts_total{namespace="tienda"}[10m]) > 3` | `0m` | `warning` |
| `NodoNotReady` | `kube_node_status_condition{condition="Ready",status="true"} == 0` | `2m` | `critical` |
| `DiscoArriba80` | `1 - node_filesystem_avail_bytes{fstype!~"tmpfs\|overlay"} / node_filesystem_size_bytes > 0.8` (incluye nodos y **servidor NFS**) | `5m` | `warning` |
| `Errores5xxAltos` | `sum by (namespace,service)(rate(http_requests_total{status=~"5.."}[5m])) / sum by (namespace,service)(rate(http_requests_total[5m])) > 0.05` | `5m` | `critical` |
| `SinPedidosEnHorario` | `(max(increase(restaurante_pedidos_total[10m])) or vector(0)) == 0 and on() (hour() >= 18 or hour() < 4)` (12:00–22:00 CDMX = 18:00–04:00 UTC) | `10m` | `warning` |

### Enrutamiento a Telegram (`AlertmanagerConfig`)
- En values de `kube-prometheus-stack`: **`alertmanager.alertmanagerSpec.alertmanagerConfigMatcherStrategy.type: None`** (obligatorio para que alertas sin namespace, como `NodoNotReady`, sí se enruten).
- `telegramConfigs`: `botToken` desde Sealed Secret, `chatID` del grupo, `sendResolved: true`, `parseMode: HTML`.
- Tiempos de ruta: `groupWait: 10s`, `groupInterval: 1m`, `repeatInterval: 1h`.
- Plantilla de mensaje debe imprimir estado (`FIRING`/`RESOLVED`), nombre de alerta, `severity`, `namespace`, `service` y detalle.

### Logs y Trazas (Grafana Alloy → Loki + Tempo)
- **Grafana Alloy** (DaemonSet en `monitoring`):
  - Recolecta logs con `loki.source.kubernetes` + `stage.json`.
  - **Regla de cardinalidad de Loki:** indexar **únicamente** las etiquetas `namespace`, `service` y `level`. **PROHIBIDO** poner `trace_id` o `span_id` como etiqueta de Loki (deben permanecer dentro del cuerpo JSON del log).
  - Recibe OTLP (`otelcol.receiver.otlp` puertos `4317` gRPC y `4318` HTTP) y exporta a Tempo.
- **Correlación bidireccional en datasources de Grafana:**
  - Loki → Tempo: *derived field* con regex `"trace_id":"(\w+)"`.
  - Tempo → Loki: `tracesToLogsV2` filtrando por `service`.
- **3 Dashboards JSON (`monitoring/dashboards/`):** ConfigMaps etiquetados con `grafana_dashboard: "1"` para **infraestructura**, **aplicación** y **negocio**.

### Pruebas de carga y Chaos (`pollos-app/loadtest/pedido.js`)
- Un único script `k6` parametrizado que recorre menú → carrito → pedido (y opcionalmente consulta `/pedido/:id`).
- Se despliega como:
  - **CronJob** cada 2 minutos durante el horario de servicio (18:00–04:00 UTC) para alimentar métricas reales de negocio.
  - **Job manual** durante la Demo 3 y la prueba de estrés del HPA de `frontend`.

---

## 11. Flujo de trabajo obligatorio para agentes de IA

Antes, durante y después de cada tarea, sigue este protocolo de ingeniería:

### Fase 1: Comprensión y acotamiento (Antes de editar)
1. Lee `PROPUESTA.md` y este `AGENTS.md` (y las secciones relevantes del servicio o manifiesto que vas a tocar).
2. Verifica a qué repositorio (`pollos-app` vs `pollos-gitops`) y a qué integrante (`1`, `2` o `3`) pertenece el cambio solicitado. Si el usuario pide algo que cruza límites de propiedad o rompe un contrato entre servicios (p. ej. cambiar puertos, rutas `/health`, `/metrics`, `/comandas`, `/puntos`), indícalo explícitamente antes de modificar terceros archivos.
3. Inspecciona los archivos reales existentes en la carpeta objetivo; recuerda que las plantillas actuales en `pollos-app/tekton/` son referencias base sin adaptar. Lee también la **Sección 13** (estado actual y siguientes pasos).

### Fase 2: Implementación limpia y fiel al contrato
1. **Para código Node.js / TypeScript:**
   - Verifica que `package.json` usa Node 22 compatible y que Medusa (si aplica) está fijado en `2.23.1` sin `^`.
   - Mantén funciones pequeñas, manejo explícito de errores y cero credenciales o URLs hardcodeadas.
   - Asegura logs JSON estructurados con `trace_id` y `span_id`, métricas `prom-client` sin explosión de cardinalidad (`route` parametrizada), `/health` sin tocar BD y `/health?ready=1` tocando BD (+ Redis en `svc-tienda`).
2. **Para `Containerfile`s:**
   - Multi-stage build, `FROM node:22-alpine`, `USER` no-root, sin incluir `.env` ni secretos, optimizado para caché de capas en Kaniko (copiar `package*.json` e instalar dependencias antes de copiar `src/`).
3. **Para manifiestos Kubernetes / Helm values / Tekton:**
   - Verifica `namespace` correcto (`tienda`, `monitoring`, `tekton-pipelines`, `argocd`, `kube-system`).
   - Verifica `resources.requests` y `resources.limits` acordes a la tabla de la Sección 8.
   - Verifica `sync-wave` y `configMapGenerator` en Kustomize.
   - En `frontend` Deployment, confirma que **no** hay `spec.replicas` si existe HPA.
   - Nunca escribas datos sensibles en `Secret` plano; usa `SealedSecret` o documentación de `kubeseal`.

### Fase 3: Verificación obligatoria (Definition of Done)
Ninguna tarea se reporta como completada sin ejecutar las validaciones locales aplicables según lo modificado (y reportar exactamente qué se ejecutó y qué resultado dio):
- **Servicios Node.js (`frontend`, `svc-tienda`, `svc-cocina`, `svc-lealtad`):**
  - Ejecutar tests unitarios/integración (`npm test` / `vitest run`).
  - Ejecutar typecheck (`npx tsc --noEmit`) y linter (`npm run lint`) si existen scripts configurados.
  - Verificar localmente con `compose.dev.yaml` (si aplica) que `/health`, `/health?ready=1`, `/metrics` y logs JSON con `trace_id` responden según contrato.
- **Manifiestos Kubernetes / Kustomize / Tekton:**
  - Validar sintaxis YAML y renderizado Kustomize (`kubectl kustomize <ruta>` o `kustomize build <ruta>`, y `kubectl apply --dry-run=client` cuando haya clúster accesible).
  - Confirmar ausencia de tags `:latest`, ausencia de secretos en texto plano y coincidencia exacta de versiones fijadas.
- **Reglas de Chaos / Demo:**
  - Nunca usar `kubectl scale --replicas=0` para simular caídas (Argo CD `selfHeal` lo revierte). Las fallas de Demo 3 se inyectan exclusivamente por commit GitOps en `CHAOS_ERROR_RATE` o `CRASH_ON_START`.

---

## 12. Referencia rápida de validación para Demos y Rúbrica

Al implementar o revisar componentes, ten presentes las pruebas de aceptación que el profesor y el equipo validarán en vivo:

1. **Persistencia (`postgres-0`):** Realizar un pedido completo → `kubectl delete pod postgres-0 -n tienda` → el pod recreado conserva el pedido en Medusa Admin y `psql`.
2. **CI/CD end-to-end (Demo 1 < 4 min):** Commit en `pollos-app/frontend/` → webhook via `smee.io`/`gosmee` → Tekton `build-servicio` (solo `frontend`, < 2:30 min caché caliente) → push `:<SHA>` a Docker Hub → commit en `pollos-gitops` → Argo CD sincroniza por webhook → cambio visible en `pollos.<IP>.nip.io`.
3. **Self-Heal Argo CD (Demo 2b):** `kubectl scale deploy/svc-lealtad --replicas=5 -n tienda` → Argo CD detecta `OutOfSync` y revierte a `1` réplica.
4. **Observabilidad punta a punta (Demo 3):** Commit con `CHAOS_ERROR_RATE: "0.3"` en `svc-cocina` (+ tráfico `k6`) → subida de 5xx en dashboard de Grafana → búsqueda en Loki `{service="svc-cocina", level="error"}` → salto por `trace_id` a Tempo (`frontend → svc-cocina → postgres`) → alerta `Errores5xxAltos` en Telegram → `git revert` → notificación `RESOLVED` en Telegram.
5. **HPA (Extra):** Carga con `k6` sobre `frontend` escala de 2 hasta máx. 5 réplicas al superar 60% CPU.

### Datos pendientes por completar fuera de las decisiones técnicas
Al trabajar en `README.md`, `tekton/`, `monitoring/alertmanagerconfig/` o `docs/`, tener en cuenta los parámetros aún por rellenar por el equipo:
- Nombres reales de los integrantes **A**, **B** y **C**.
- Usuario real de Docker Hub (`<dockerhub-user>`) e IP pública/local del nodo Ingress para `nip.io`.
- URLs de canales `smee.io` y `chatID` / `botToken` (cifrado en `SealedSecret`) de Telegram.
- Tiempos cronometrados en ensayos (Demo 1 commit→producción y detección en Telegram).

---

## 13. Estado actual y siguientes pasos (actualizado 2026-12-02)

> **Para agentes de IA de cualquier integrante:** lee esta sección antes de empezar. Resume qué ya existe, qué falta, en qué orden y qué contratos ya están fijados en los manifiestos (tu código **debe** respetarlos; si necesitas cambiar uno, coordínalo, no lo cambies sólo de un lado).

### 13.1 Preparar el workspace (una sola vez, por desarrollador)

En PowerShell 5.1 **no existe `&&`**: ejecuta una línea a la vez (o sepáralas con `;`).

```powershell
cd <carpeta>\Restaurante
git checkout main
git pull
cd Proyecto
git clone https://github.com/AAGCAaron/pollos-gitops.git
```

- Si `git pull` se queja de archivos en `Proyecto\pollos-gitops` que "serían sobrescritos": borra esa carpeta vieja (si no tenías cambios propios ahí), repite `git pull` y luego el `clone`.
- Ramas `feat/*` viejas: actualízalas antes de trabajar (`git checkout feat/<rama>` y luego `git merge main`).
- **Dónde va cada cambio:** código, `tekton/`, `loadtest/` y `docs/` → rama + PR en **`Restaurante`**. `apps/`, `infra/`, `tienda/`, `monitoring/`, `sealed-secrets/` → rama + PR en **`pollos-gitops`**.

### 13.2 Qué ya está hecho

| Frente | Estado |
|---|---|
| `pollos-gitops` (Plataforma/CD) | ✅ App-of-Apps (`apps/root.yaml`, `recurse: true`), sync-waves, Postgres 16 (3 esquemas), Redis 7.4, Deployments/Services/ConfigMaps de los 4 servicios, Jobs `medusa-migrate`/`medusa-seed`, HPA, Ingress, Argo CD, Tekton (instalación), gosmee, NFS provisioner, metrics-server, Sealed Secrets controller |
| `pollos-gitops/monitoring` + `pollos-app/loadtest` (Observabilidad) | ✅ kube-prometheus-stack, 4 ServiceMonitors, 6 alertas (con pruebas `promtool`), Telegram (bot + `chatID`), 3 dashboards, Alloy + Loki + Tempo, k6 (`pedido.js` + CronJobs) |
| Validación | ✅ Todo renderiza (`kustomize`, `helm template`, `kubeconform`). **No se ha desplegado**: falta el clúster |
| `pollos-app/frontend`, `svc-tienda`, `svc-cocina`, `svc-lealtad` | ❌ **Sin código todavía** — es el camino crítico del proyecto |
| `pollos-app/tekton/` | ❌ Plantillas de clase sin adaptar |
| Clúster | ⏳ VMs moviéndose a una PC de 16 GB (master + 1 worker, NFS en el master). La rúbrica pide **3 nodos Ready**: pendiente de resolver |
| Herramientas para desarrollar (Observabilidad → Desarrollo) | ✅ `pollos-app/loadtest/contrato/verificar.mjs` y `pollos-app/loadtest/observabilidad-local/` (ver 13.6) |

### 13.3 Siguientes pasos por integrante (en orden de prioridad)

**Integrante 1 — `svc-tienda` + `compose.dev.yaml` + `tekton/` (PRIORIDAD MÁXIMA)**
1. `compose.dev.yaml` con PostgreSQL 16 y Redis 7.4 (lo usan los 3 integrantes para desarrollar).
2. Scaffold de Medusa **`2.23.1` exacto** (sin `^`), Node 22, TypeScript.
3. `seed.ts` idempotente (Sección 6.1), que imprima la Publishable API Key en stdout.
4. `/health`, `/health?ready=1`, `/metrics` (`restaurante_pedidos_total` desde BD con caché 15 s), middleware de métricas con `route` = patrón, OTel (`instrumentation.ts`) y logs JSON con `trace_id`.
5. Subscriber `order-placed.ts` (timeout 2 s, 3 reintentos con backoff, nunca lanza).
6. `Containerfile` + Vitest.
7. Adaptar `tekton/` al pipeline `build-servicio` (Sección 9). El paso `update-gitops` clona y hace push a **`https://github.com/AAGCAaron/pollos-gitops.git`** (PAT fine-grained con escritura **sólo** en ese repo) y cambia el `newTag` de `tienda/<servicio>/kustomization.yaml` con `sed`.

**Integrante 2 — `frontend/`**
1. Medusa Next.js Starter adaptado a Los Pollos Hermanos, imágenes locales en `public/images/menu/`.
2. Flujo menú → carrito → checkout → `/pedido/:id` (consulta `GET ${COCINA_URL}/comandas/:orderId`).
3. `force-dynamic`, variables **sólo en runtime** (nada de `NEXT_PUBLIC_*`), `/api/health`, `/api/metrics`, `@vercel/otel`.
4. `Containerfile` con `output: "standalone"` + lint + Vitest.
- Mientras no exista `svc-tienda`, desarrolla contra un backend Medusa local levantado con el `compose.dev.yaml` del Integrante 1, o con datos simulados.

**Integrante 3 — `svc-cocina/`, `svc-lealtad/` + clúster**
1. `svc-cocina` y `svc-lealtad` en Fastify (Secciones 6.2 y 6.3).
2. Clúster en la PC de 16 GB: NFS en el master, instalar Argo CD, aplicar `apps/root.yaml`.
3. Con el controller arriba: SealedSecrets de `tienda` (`sealed-secrets/generar-secretos-tienda.sh`), `tekton-pipelines` y `monitoring` (`telegram-bot`, `grafana-admin`).
4. Llenar placeholders en `pollos-gitops` (ver 13.5) y verificar targets UP, alertas y mensaje de prueba en Telegram.

### 13.4 Contratos ya fijados en `pollos-gitops` (el código debe cumplirlos)

| | `frontend` | `svc-tienda` (server / worker) | `svc-cocina` | `svc-lealtad` |
|---|---|---|---|---|
| Puerto (`PORT`) | `8000` (escuchar en `0.0.0.0`) | `9000` | `3000` | `3000` |
| Liveness / Readiness | `/api/health` / `/api/health` | `/health` / `/health?ready=1` | `/health` / `/health?ready=1` | `/health` / `/health?ready=1` |
| Métricas | `/api/metrics` | `/metrics` (sólo server) | `/metrics` | `/metrics` |
| Imagen | `docker.io/<user>/pollos-frontend:<SHA>` | `.../pollos-svc-tienda:<SHA>` | `.../pollos-svc-cocina:<SHA>` | `.../pollos-svc-lealtad:<SHA>` |
| ConfigMap (variables) | `MEDUSA_BACKEND_URL`, `MEDUSA_PUBLISHABLE_KEY`, `COCINA_URL`, `BASE_URL`, `HOSTNAME`, `OTEL_*` | `REDIS_URL`, `DATABASE_SCHEMA=medusa`, `STORE_CORS`, `ADMIN_CORS`, `AUTH_CORS`, `COCINA_URL`, `LEALTAD_URL`, `MEDUSA_WORKER_MODE`, `OTEL_*` | `DATABASE_SCHEMA=cocina`, `CHAOS_ERROR_RATE`, `CRASH_ON_START`, `OTEL_*` | `DATABASE_SCHEMA=lealtad`, `CRASH_ON_START`, `OTEL_*` |
| Secret (variables) | — | `DATABASE_URL`, `JWT_SECRET`, `COOKIE_SECRET` | `DATABASE_URL` | `DATABASE_URL` |

- **Usuario del contenedor:** los pods corren con `runAsUser: 1000` → en el `Containerfile` usar `USER node` (UID 1000 en `node:22-alpine`).
- **`svc-cocina` y `svc-lealtad`** corren con `readOnlyRootFilesystem: true`: no escribir en disco.
- **`frontend`:** `WORKDIR /app`; sólo `/app/.next/cache` es escribible (emptyDir).
- **Jobs de Medusa:** el clúster ejecuta `npx medusa db:migrate` y `npx medusa exec ./src/scripts/seed.ts` con la misma imagen de `svc-tienda`; **no** correrlos en el `CMD`.
- `OTEL_EXPORTER_OTLP_ENDPOINT=http://alloy.monitoring:4318` y `OTEL_SERVICE_NAME` (`frontend`, `svc-tienda`, `svc-tienda-worker`, `svc-cocina`, `svc-lealtad`) vienen del manifiesto: no hardcodearlos.
- Recomendación de Observabilidad: no contar `/health` ni `/metrics` en `http_requests_total` (diluyen el % de 5xx de la Demo 3).

### 13.5 Placeholders pendientes en `pollos-gitops`

| Placeholder | Quién / cuándo |
|---|---|
| `REEMPLAZAR_IP_NFS`, `REEMPLAZAR_IP` | Integrante 3, con el clúster (reemplazar primero `_NFS`; decidir en equipo cómo manejar IPs privadas en GitHub) |
| `REEMPLAZAR_DOCKERHUB_USER` | Equipo: usuario de Docker Hub (Integrante 1 lo necesita para Tekton) |
| `REEMPLAZAR_CANAL_ARGOCD` | Al crear el canal 2 de smee.io |
| `REEMPLAZAR_SHA` | Lo escribe Tekton en el primer build |
| `REEMPLAZAR_PUBLISHABLE_KEY` | Se copia del log del Job `medusa-seed` |

### 13.6 Herramientas para que los servicios cumplan el contrato (usar desde el día 1)

1. **Observabilidad local** — `pollos-app/loadtest/observabilidad-local/` ([README](Proyecto/pollos-app/loadtest/observabilidad-local/README.md)): `docker compose up -d` levanta Prometheus, Loki, Tempo, Alloy y Grafana con las mismas versiones y los mismos 3 dashboards del clúster. Corre tu servicio con:
   - Puertos locales: `frontend` 8000, `svc-tienda` 9000, **`svc-cocina` 3001**, **`svc-lealtad` 3002** (en el clúster ambos usan 3000; en local no pueden compartirlo).
   - `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` y `OTEL_SERVICE_NAME=<servicio>`.
   - stdout guardado en `loadtest/observabilidad-local/logs/<servicio>.log` (en PowerShell 5.1 nunca con `>`/`Out-File`/`Tee-Object`: escriben UTF-16).
2. **Verificador de contrato** — `node loadtest/contrato/verificar.mjs <servicio> [--url URL] [--logs archivo.log]` (Node 22, sin dependencias). Revisa sondas, `http_requests_total`/`http_request_duration_seconds` con sus etiquetas, `route` sin IDs, métricas de negocio y logs JSON con `trace_id`/`span_id`. Sale con código 1 si algo falla.

> **Regla para agentes del Integrante 1, 2 y 3 (código):** antes de dar por terminada una tarea que toque `/health`, `/metrics`, logs u OTel, corre el verificador contra el servicio levantado y reporta su salida. Una tarea con `❌` en el verificador **no** está terminada.

Documentación detallada: `Proyecto/pollos-app/docs/` (Observabilidad), `Proyecto/pollos-app/docs/rol-b/` (Plataforma/CD) y el `README.md` de `pollos-gitops`.
