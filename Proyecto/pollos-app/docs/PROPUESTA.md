# Propuesta técnica: Los Pollos Hermanos 🍗

**Proyecto final DevOps 2026 · Proyecto 1 (Cafetería en línea), presentado como restaurante de pollo en línea**

> Versión 3. Mantiene el concepto original (Medusa + servicios propios en Node.js), cubre todos los requisitos del enunciado y de la rúbrica y deja **todas las decisiones tomadas**. La sección 1 resume las decisiones y la sección 16 es la matriz de cumplimiento. Lo único por llenar son los nombres de los integrantes y el usuario de Docker Hub.

---

## 1. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Proyecto | **Proyecto 1: Cafetería en línea**, presentado como restaurante (el enunciado no tiene giro "Restaurante"; el 1 es el que coincide en microservicios, BD, métrica y distintivo). Se le avisa al profesor en el checkpoint de la semana 1 |
| Base de datos | **PostgreSQL 16** (asignada al Proyecto 1; Medusa solo funciona con PostgreSQL) |
| Logs y trazas | **Grafana Alloy → Loki** y **Tempo**, consulta en **Grafana** (asignado al Proyecto 1) |
| Métrica de negocio | **Pedidos por minuto** (`restaurante_pedidos_total`) |
| Alerta de negocio | **0 pedidos en 10 min en horario de servicio** |
| Horario de servicio | **Todos los días de 12:00 a 22:00 (hora CDMX, UTC−6)**, que en UTC es de 18:00 a 04:00 |
| Menú y pedidos | **`svc-tienda` (Medusa) es el servicio de menú y pedidos.** `svc-cocina` es el tercer backend y lleva el seguimiento del pedido. Si el profesor pide separarlos, se aplica el plan B de la sección 3 |
| Lenguaje | **Node.js 22 LTS + TypeScript** en los 4 servicios (justificación en la sección 2) |
| Clúster | **Opción B: clúster de clase (Kubernetes v1.28)**, con 2 workers de **8 GB de RAM** como mínimo. Si no se puede llegar a esa RAM, pasamos a la opción A con VMs más grandes |
| Versiones | Fijadas en la sección 9, verificadas contra Kubernetes 1.28 |
| Build de imágenes | **Kaniko `v1.23.2`** (no necesita contenedores privilegiados) |
| Túnel para webhooks | **smee.io + `gosmee`** dentro del clúster (URL fija, gratis, no requiere abrir puertos) |
| Secretos | **Sealed Secrets** (también da punto extra) |
| Puntos extra | App-of-apps, Sealed Secrets y Tekton Dashboard desde el inicio; HPA con prueba de carga en la semana 4 |
| Roles | Integrante A: Desarrollo/CI · Integrante B: Plataforma/CD · Integrante C: SRE/Observabilidad (sección 15) |

**Si en el checkpoint resulta que nos tocó otro proyecto:** con el 3 o el 5 (PostgreSQL) se conserva la arquitectura y solo se cambian el giro, el servicio distintivo y el stack de observabilidad. Con el 2, 4 o 6 (MariaDB o MongoDB), Medusa queda descartado y hay que replantear todo.

---

## 2. Idea y justificación

Usamos **Medusa.js v2** como motor de la tienda (menú, carrito, checkout y pedidos) para no reinventar el e-commerce. Alrededor van **servicios chicos en Node.js** propios del restaurante, cada uno con su imagen y comunicados por HTTP. Así dedicamos el tiempo a la parte DevOps.

### Por qué Node.js y no Python

El enunciado sugiere Python y permite otro lenguaje si se justifica en la presentación:

- **Un solo lenguaje en todo el sistema.** Medusa y el storefront ya son Node.js. Mezclar Python implicaría dos toolchains, dos SDK de OpenTelemetry y dos formas de hacer pruebas.
- **Medusa trae un flujo de compra completo y probado:** carrito, checkout, pedidos y panel de administración. El requisito "catálogo → carrito → pedido" queda cubierto sin escribirlo nosotros.
- **La observabilidad en Node está madura:** `prom-client`, `@opentelemetry/auto-instrumentations-node` e inyección de `trace_id` en pino y winston.
- **Alternativa evaluada: Saleor (Python/Django).** La descartamos porque es GraphQL-first y más pesada de operar.
- **Lo que nos cuesta:** la imagen de Medusa pesa cerca de 1 GB y los builds son lentos. Lo mitigamos con caché de capas (sección 10).

### Por qué no varias instancias de Medusa

Correr el mismo código con distinta configuración y la misma BD es un **monolito repartido**. No daría una imagen propia por servicio ni una traza que cruce servicios distintos, y cada instancia consume cientos de MB de RAM.

---

## 3. Microservicios

| Servicio | Tecnología | Papel en el enunciado | Responsabilidad | Réplicas |
|---|---|---|---|---|
| `frontend` | Next.js (Medusa Next.js Starter adaptado) | frontend | Menú, carrito, checkout y página **"¿Dónde está mi pedido?"** | **2** |
| `svc-tienda` | Medusa 2.23.1, modo `server` | **menú + pedidos** | Catálogo de platillos, carrito, checkout, pedidos y admin | **2** |
| `svc-tienda-worker` | La misma imagen, modo `worker` | (no cuenta para los 4) | Subscribers (`order.placed`) y jobs programados | 1 |
| `svc-cocina` | Node.js + Fastify | seguimiento del pedido | Comandas `recibido → preparando → listo → entregado`; `GET /comandas/:orderId` para el cliente | 2 |
| `svc-lealtad` | Node.js + Fastify | **distintivo** | Puntos por compra; `GET /puntos/:customerId` | 1 |

En total son **4 microservicios (frontend + 3 backend)**, cada uno con imagen, Deployment y Service propios. El requisito de "frontend y al menos un backend con 2 réplicas o más" lo cumplen `frontend`, `svc-tienda` y `svc-cocina`.

**Plan B (solo cambia la narrativa, no el código):** si el profesor exige que menú y pedidos sean servicios separados, presentamos `svc-tienda` como **menú + checkout** y `svc-cocina` como el servicio de **pedidos** del restaurante, dueño del ciclo de vida de la orden.

### Flujo de un pedido

```
Cliente ─► Ingress ─► frontend ─► svc-tienda (server) ─► PostgreSQL (esquema medusa)
                                        │
                               evento "order.placed" (Redis)
                                        ▼
                              svc-tienda-worker (subscriber)
                                ├──► POST svc-cocina  /comandas ─► PostgreSQL (esquema cocina)
                                └──► POST svc-lealtad /puntos   ─► PostgreSQL (esquema lealtad)

Cliente ─► frontend /pedido/:id ─► svc-cocina GET /comandas/:id ─► PostgreSQL
```

- **Si `svc-cocina` o `svc-lealtad` se caen, la tienda sigue vendiendo.** El subscriber usa timeout de 2 s y 3 reintentos con backoff exponencial, registra el error con su `trace_id` y nunca tumba el pedido. Es el argumento central de "por qué microservicios".
- **Idempotencia:** cocina y lealtad usan `orderId` como llave única, así que un reintento no duplica comandas ni puntos.
- **Regla de puntos:** 1 punto por cada $10 MXN del total del pedido, redondeado hacia abajo.

---

## 4. Datos

- **PostgreSQL 16 como StatefulSet** con `volumeClaimTemplates` sobre la StorageClass `nfs-client`, con un PVC de **5 Gi**.
  - Usar `PGDATA=/var/lib/postgresql/data/pgdata` (un subdirectorio) y `securityContext.fsGroup: 999`.
  - El export NFS va con `rw,sync,no_subtree_check,no_root_squash`. Sin esto, Postgres no arranca sobre NFS.
- **Un servidor, tres esquemas, tres usuarios:** `medusa`, `cocina` y `lealtad`. Cada servicio solo tiene permisos sobre su propio esquema. Los crea un script en `docker-entrypoint-initdb.d`, montado desde un ConfigMap; las contraseñas vienen de un Sealed Secret.
- **Redis 7.4** como Deployment sin PVC. Medusa lo usa para el event bus, la caché, el workflow engine, el locking y las sesiones. Es **indispensable para tener 2 réplicas** de `svc-tienda`.
- **Migraciones y seed como Jobs.** No corren al arrancar los pods, porque con 2 réplicas dos migraciones simultáneas se pisan.
  - `medusa-migrate`: corre `npx medusa db:migrate`. Es un hook de Argo CD.
  - `medusa-seed`: corre `npx medusa exec ./src/scripts/seed.ts` y es **idempotente** (si ya hay productos, no hace nada).
- **El seed crea todo lo necesario para que el checkout funcione:**
  - Región **México (MXN)**, sales channel y **publishable API key**.
  - Stock location y fulfillment manual con dos opciones: "Para llevar" ($0) y "A domicilio" ($35).
  - Pago con `pp_system_default` (pago manual, sin pasarela real).
  - 4 categorías y **24 platillos** con `manage_inventory: false`:

| Entradas | Platos fuertes | Bebidas | Postres |
|---|---|---|---|
| Alitas Hermanos (6 pz) | Pollo frito clásico (2 pz) | Limonada de la casa | Pay de limón |
| Papas a la francesa | Pollo frito picante (2 pz) | Horchata | Brownie con helado |
| Aros de cebolla | Cubeta familiar (8 pz) | Agua de jamaica | Churros con cajeta |
| Ensalada de col | Sándwich de pollo crujiente | Refresco 600 ml | Flan napolitano |
| Elote asado | Tiras de pollo (5 pz) | Té helado | Helado de vainilla |
| Puré con gravy | Combo Hermanos (pollo + 2 guarniciones + bebida) | Café americano | Galleta gigante |

- **Prueba obligatoria:** hacer un pedido, borrar `postgres-0` y mostrar que el pedido sigue en el admin de Medusa y con `psql`.

---

## 5. Contrato de cada servicio

| Requisito | Backends | Frontend |
|---|---|---|
| Liveness | `GET /health`: solo verifica el proceso. No toca la BD, para que una caída de la BD no reinicie pods en cascada | `GET /api/health` |
| Readiness | `GET /health?ready=1`: proceso + BD (+ Redis en `svc-tienda`) | `GET /api/health` |
| `GET /metrics` (prom-client) | `http_requests_total{service,method,route,status}`, `http_request_duration_seconds` (histograma) y la métrica de negocio | `/api/metrics` con las métricas por defecto de Node. Las req/s y los 5xx del frontend salen del Ingress controller |
| ServiceMonitor | ✅ | ✅ (el enunciado pide uno por microservicio) |
| Logs JSON en stdout | `level`, `service`, `msg`, `trace_id`, `span_id` | igual (pino en el código de servidor) |
| OpenTelemetry → OTLP | `OTEL_EXPORTER_OTLP_ENDPOINT` y `OTEL_SERVICE_NAME` en ConfigMap | `instrumentation.ts` de Next.js |
| `requests`/`limits` | ✅ (sección 9) | ✅ |
| Pruebas | Vitest; corren en Tekton | lint + Vitest |
| Imagen | `Containerfile` multi-stage, base `node:22-alpine`, usuario no root | igual, con Next `output: "standalone"` |

### `svc-tienda` (Medusa)

- **`/metrics`:** ruta custom en `src/api/metrics/route.ts`.
- **Métricas HTTP:** middleware global en `src/api/middlewares.ts`. La etiqueta `route` lleva el **patrón** (`/store/carts/:id`), nunca la URL con IDs, para no disparar la cardinalidad.
- **Trazas:** `instrumentation.ts` con `registerOtel` activando `http`, `query`, `workflows` y `db` (así salen los spans de Postgres).
- **Logs con `trace_id`:** se agrega `@opentelemetry/instrumentation-winston`, que inyecta `trace_id` en el logger de Medusa (JSON con `NODE_ENV=production`).
  - **Prueba de aceptación en la semana 2:** un `curl` a `/store/products` debe producir un log JSON con `trace_id`.
  - **Si falla:** nuestro código custom (subscriber, rutas y middleware) escribe con un logger pino propio, que sí lleva `trace_id`. Eso basta para cumplir "de un log de error a su traza".
- **Secret:** `JWT_SECRET`, `COOKIE_SECRET`, `DATABASE_URL`.
- **ConfigMap:** `STORE_CORS`, `ADMIN_CORS`, `AUTH_CORS`, `REDIS_URL`, `MEDUSA_WORKER_MODE` (`server`/`worker`), `COCINA_URL`, `LEALTAD_URL`.

### `svc-cocina` y `svc-lealtad` (Fastify)

- **Trazas:** `@opentelemetry/sdk-node` + `@opentelemetry/auto-instrumentations-node` (http, fastify, pg y pino), cargado con `node --import ./otel.js`.
- **Logs:** el logger de Fastify (pino) recibe `trace_id` y `span_id` automáticamente.
- **Tablas:** se crean con SQL idempotente (`CREATE TABLE IF NOT EXISTS`) al arrancar.
- **Inyección de fallas para la Demo 3:** `CHAOS_ERROR_RATE` (de 0 a 1, en ConfigMap, valor normal `0`).
  - Con un valor mayor que 0, `GET /comandas/:id` responde 500 con esa probabilidad y escribe un log `level=error` con su `trace_id`.
  - Se activa con un commit al repo GitOps, así respeta la regla de que todo cambio entra por Git.

### `frontend` (Next.js)

- **Trazas:** `instrumentation.ts` con `@vercel/otel`. Los `fetch` de servidor hacia Medusa y cocina propagan el contexto: de ahí sale la traza `frontend → backend → BD`.
- **Tres ajustes obligatorios al Medusa Starter:**
  1. **Build sin backend:** `generateStaticParams` consulta el backend durante el build, y en Kaniko no hay backend. Las páginas de producto y categoría se marcan como `dynamic = "force-dynamic"`.
  2. **Configuración en runtime:** las variables `NEXT_PUBLIC_*` se congelan en el build. La URL del backend y la publishable key se leen en el servidor como `MEDUSA_BACKEND_URL` y `MEDUSA_PUBLISHABLE_KEY` (ConfigMap). Así la misma imagen sirve en cualquier entorno.
  3. **Publishable key:** la genera el seed, que la imprime en su log. Se copia una vez al ConfigMap del frontend (no es un secreto) y el paso queda documentado en el README.

---

## 6. Métricas de negocio

| Servicio | Métrica | Tipo | Uso |
|---|---|---|---|
| `svc-tienda` | `restaurante_pedidos_total` | counter | **Pedidos/min** (métrica oficial) y alerta de negocio |
| `svc-cocina` | `cocina_comandas_pendientes` | gauge | Panel de negocio |
| `svc-cocina` | `cocina_tiempo_preparacion_seconds` | histograma | p95 de preparación |
| `svc-lealtad` | `lealtad_puntos_otorgados_total` | counter | Panel de negocio |

**Cómo se calcula `restaurante_pedidos_total`:** el `collect()` de la métrica consulta el **total de pedidos en la BD** (con caché de 15 s). No se cuenta en el subscriber por dos razones: el subscriber vive en el worker, que no expone `/metrics`, y un contador en memoria se reinicia en cada redeploy. Con 2 réplicas ambas reportan el mismo valor, así que se agrega con `max()`:

```promql
max(rate(restaurante_pedidos_total[5m])) * 60
```

**Tráfico para tener "datos reales":** un script de **k6** en `loadtest/` recorre menú → carrito → pedido. Corre como CronJob cada 2 minutos en horario de servicio y como Job manual en la demo. El mismo script se usa en la prueba de carga del HPA.

---

## 7. Alertas (PrometheusRule → Alertmanager → Telegram)

| # | Alerta | Expresión | `for` | Severidad |
|---|---|---|---|---|
| 1 | `MicroservicioCaido` | `up{namespace="tienda"} == 0`, más `absent(up{namespace="tienda",service="<svc>"})` para cada servicio | 1m | critical |
| 2 | `PodReiniciandose` | `increase(kube_pod_container_status_restarts_total{namespace="tienda"}[10m]) > 3` | 0m | warning |
| 3 | `NodoNotReady` | `kube_node_status_condition{condition="Ready",status="true"} == 0` | 2m | critical |
| 4 | `DiscoArriba80` | `1 - node_filesystem_avail_bytes{fstype!~"tmpfs|overlay"} / node_filesystem_size_bytes > 0.8` (nodos **y servidor NFS**) | 5m | warning |
| 5 | `Errores5xxAltos` | `sum by (namespace,service)(rate(http_requests_total{status=~"5.."}[5m])) / sum by (namespace,service)(rate(http_requests_total[5m])) > 0.05` | 5m | critical |
| 6 | `SinPedidosEnHorario` | la expresión de abajo | 10m | warning |

**Alerta de negocio.** `hour()` está en UTC; el horario de 12:00 a 22:00 en CDMX equivale de 18:00 a 04:00 en UTC:

```promql
(max(increase(restaurante_pedidos_total[10m])) or vector(0)) == 0
and on() (hour() >= 18 or hour() < 4)
```

El `or vector(0)` evita que la alerta quede muda si la serie todavía no existe.

**Configuración que no puede faltar:**
- **`absent()`:** si un Deployment queda en 0 réplicas, su target desaparece en lugar de marcar 0, y `up == 0` nunca se dispara.
- **Disco del servidor NFS:** el NFS vive en una VM fuera del clúster. Se le instala `node_exporter` 1.8 como servicio systemd y se scrapea con un recurso `ScrapeConfig` en `monitoring/`.
- **Etiquetas:** cada regla lleva `severity`, `namespace` y `service`. La plantilla de Telegram las imprime todas, como pide el enunciado.
- **Enrutamiento de alertas de nodo:** en los values de kube-prometheus-stack va `alertmanager.alertmanagerSpec.alertmanagerConfigMatcherStrategy.type: None`. Sin esto, `AlertmanagerConfig` solo enruta alertas de su propio namespace, y las de nodo (que no tienen namespace) nunca llegan.
- **Receptor de Telegram:** `telegramConfigs` en un `AlertmanagerConfig` con:
  - `botToken` desde un Sealed Secret.
  - `chatID` del grupo del equipo.
  - `sendResolved: true` y `parseMode: HTML`.
  - Ruta con `groupWait: 10s`, `groupInterval: 1m` y `repeatInterval: 1h`.
- **Bot:** se crea con @BotFather y se agrega al grupo del equipo. El `chatID` se obtiene con `getUpdates`.

**Formato del mensaje:**
```
🔥 [FIRING] Errores5xxAltos
Severidad: critical
Namespace: tienda
Servicio: svc-cocina
Detalle: 31% de respuestas 5xx en 5 min
```

---

## 8. Logs y trazas (Alloy → Loki, Tempo, Grafana)

- **Grafana Alloy** corre como DaemonSet en `monitoring`.
  - Lee los logs de los pods con `loki.source.kubernetes` y los parsea como JSON con `stage.json`.
  - Etiquetas de Loki: solo `namespace`, `service` y `level`. **`trace_id` no es etiqueta**; se queda en el contenido del log.
  - Alloy también recibe OTLP (`otelcol.receiver.otlp`, puertos 4317 y 4318) y lo reenvía a Tempo. Así hay **un solo agente** y los servicios apuntan a `http://alloy.monitoring:4318`.
- **Loki** en modo SingleBinary con PVC de **10 Gi** y retención de 7 días.
- **Tempo** en modo monolítico con PVC de **5 Gi** y retención de 72 h.
- **Enlaces entre logs y trazas en Grafana:**
  - **Log → traza:** en el datasource de Loki, un *derived field* con regex `"trace_id":"(\w+)"` enlazado al datasource de Tempo.
  - **Traza → logs:** en el datasource de Tempo, `tracesToLogsV2` hacia Loki, filtrando por `service`.
- **Cambiar Tempo por Jaeger solo cambia el exportador de Alloy.** Los servicios no se tocan, porque siempre envían OTLP al mismo endpoint, que está en un ConfigMap.
- **Lo que verifica el profesor:**
  1. **Logs ERROR de un servicio:** `{service="svc-cocina", level="error"}`.
  2. **Traza de un pedido de punta a punta:** `frontend → svc-tienda → postgres` (checkout).
  3. **De un log a su traza:** clic en el `trace_id` del log.
  - **Limitación:** la parte asíncrona (worker → cocina y lealtad) aparece como otra traza, porque el evento cruza Redis. En la semana 4 guardamos el `traceparent` en los datos del evento y la enlazamos como *span link*.
- **Comparación para la presentación**, contra el Proyecto 3 (Fluent Bit → OpenSearch + Jaeger):
  - **Lo que ganamos:** ~1.5 GiB de RAM contra varios GiB, una sola interfaz (Grafana) y correlación log ↔ traza nativa.
  - **Lo que nos costó:** no hay búsqueda full-text indexada (Loki solo indexa etiquetas) y LogQL tiene curva de aprendizaje.

---

## 9. Plataforma

### Clúster (opción B)

- **Nodos:** clúster de clase en Kubernetes **v1.28**: 1 control plane + 2 workers, con al menos **8 GB de RAM y 4 vCPU por worker**. El servidor NFS está en una VM aparte.

| VM / Nodo | Rol en Kubernetes | Qué corre aquí |
|---|---|---|
| **Control Plane (Master)** | Plano de control | `kube-apiserver`, `etcd`, `scheduler`, `controller-manager` |
| **Worker 1** | Cómputo, CI/CD e Ingress | Pods de `tienda`, `tekton-pipelines`, `argocd` e `ingress-nginx` |
| **Worker 2** | Cómputo y observabilidad | Pods de `monitoring` (Prometheus, Grafana, Alertmanager, Alloy, Loki, Tempo) y réplicas de `tienda` |
| **Servidor NFS** *(VM aparte)* | Almacenamiento compartido | Exports NFS para `StorageClass nfs-client` (`rw,sync,no_subtree_check,no_root_squash`) + `node_exporter` |

- **Cómo trabaja el equipo sin depender de VMs personales:**
  - **Desarrollo local:** cada integrante programa y prueba su servicio en su propia máquina usando `compose.dev.yaml` (PostgreSQL + Redis), sin necesitar acceso a las VMs de otro compañero.
  - **Despliegue al clúster:** nadie aplica cambios directo en las VMs ni usa `kubectl apply` manual tras el arranque inicial; todo entra por `git push` a `pollos-app` → Tekton → `pollos-gitops` → Argo CD.
  - **Acceso compartido:** el rol **Plataforma / CD** (B) administra el clúster compartido y publica las URLs de Ingress (`nip.io`) y el `kubeconfig` del clúster del equipo para consulta y pruebas.
- **Justificación para el pitch:**
  - **Tiempo:** el clúster ya funciona y nos ahorra la semana de instalación.
  - **Riesgo:** está probado durante el curso.
  - **Costo:** no hay VMs nuevas.
  - **Control:** documentamos cada cambio en el README.
  - **Lo que sacrificamos:** las últimas versiones de las herramientas.
- **Cambios que hacemos al clúster** (todos documentados en el README): StorageClass `nfs-client` como default, Ingress controller (si no existe), metrics-server, Sealed Secrets, y aumento de RAM en los workers si hace falta.
- **Namespaces:** `tienda`, `monitoring`, `tekton-pipelines`, `argocd` y `kube-system` (para Sealed Secrets).
- **Ingress con `nip.io`** (IP del nodo con el Ingress controller):
  - `pollos.<IP>.nip.io`: tienda
  - `admin.pollos.<IP>.nip.io`: admin de Medusa
  - `grafana.pollos.<IP>.nip.io`
  - `argocd.pollos.<IP>.nip.io`
  - `tekton.pollos.<IP>.nip.io`: Tekton Dashboard (punto extra)
- **PVC (todos `Bound` en `kubectl get pvc -A`):**

| Componente | Tamaño |
|---|---|
| Postgres | 5 Gi |
| Prometheus | 10 Gi, retención 7 días |
| Grafana | 2 Gi |
| Alertmanager | 1 Gi |
| Loki | 10 Gi |
| Tempo | 5 Gi |

### Versiones fijadas (verificadas contra Kubernetes 1.28)

| Componente | Versión | Por qué es compatible con 1.28 |
|---|---|---|
| Kubernetes | 1.28 | Clúster de clase |
| Tekton Pipelines | **v0.62.9** (LTS) | El README de Tekton exige K8s ≥ 1.28 a partir de v0.61 |
| Tekton Triggers | **v0.29.2** | Compilado contra Pipelines v0.62; exige K8s ≥ 1.28 |
| Tekton Dashboard | **v0.49.0** | De la misma generación que Pipelines v0.62 |
| Argo CD | **v2.14.21** | Su matriz oficial lo prueba en K8s 1.28 a 1.31 |
| kube-prometheus-stack (chart) | **72.9.1** (operator v0.82.2) | `kubeVersion: >=1.19`; soporta `telegramConfigs` y `alertmanagerConfigMatcherStrategy` |
| Loki (chart) | **6.55.0** (Loki 3.6.7) | Modo SingleBinary |
| Tempo (chart `tempo`) | **1.24.4** (Tempo 2.9.0) | Modo monolítico |
| Grafana Alloy (chart) | **1.16.0** | — |
| Sealed Secrets (chart) | **2.22.0** (controller 0.41.2) | `kubeVersion: >=1.16` |
| ingress-nginx (chart, solo si el clúster no tiene Ingress controller) | **4.11.8** (controller 1.11.8) | `kubeVersion: >=1.21` |
| nfs-subdir-external-provisioner (chart) | **4.0.18** | — |
| metrics-server (chart, para el HPA) | **3.12.2** (0.7.2) | — |
| Kaniko executor | **v1.23.2** | Última versión publicada; el proyecto de Google se archivó en 2025, pero la imagen sigue disponible |
| gosmee (cliente de smee.io) | fijar el tag al instalarlo | — |
| PostgreSQL / Redis | **16** / **7.4** | — |
| Node.js | **22 LTS** | — |
| Medusa | **2.23.1** (versión exacta en `package.json`, sin `^`) | — |

**Por qué no las versiones más recientes:** las versiones nuevas de Tekton y Argo CD ya no se prueban contra Kubernetes 1.28. Elegimos las últimas cuyo soporte oficial incluye 1.28 y las fijamos para que la instalación sea reproducible.

### Recursos (`requests` / `limits`)

| Contenedor | requests (CPU / RAM) | limits (CPU / RAM) |
|---|---|---|
| svc-tienda (×2) y worker (×1) | 250m / 512Mi | 1 / 1Gi |
| frontend (×2) | 100m / 256Mi | 500m / 512Mi |
| svc-cocina (×2), svc-lealtad (×1) | 50m / 96Mi | 250m / 256Mi |
| postgres | 250m / 512Mi | 1 / 1Gi |
| redis | 50m / 128Mi | 250m / 256Mi |
| Task de Kaniko (build) | 500m / 1.5Gi | 2 / 3Gi |

Sumando monitoreo (~2 GiB), Loki, Tempo y Alloy (~1.5 GiB) y Argo CD + Tekton (~1.5 GiB), el total de requests ronda **10 a 12 GiB**. Por eso los workers son de 8 GB.

### Orden de instalación (lo que documenta el README)

1. Verificar el clúster: `kubectl get nodes -o wide` debe mostrar 3 nodos Ready.
2. Instalar nfs-subdir-external-provisioner y marcar `nfs-client` como StorageClass default.
3. Instalar el Ingress controller (si falta) y metrics-server.
4. Instalar Sealed Secrets y generar los Sealed Secrets con `kubeseal`.
5. Instalar Argo CD v2.14.21 con `kubectl apply -n argocd -f .../v2.14.21/manifests/install.yaml`.
6. Aplicar `apps/root.yaml`. **Es el último `kubectl apply`:** a partir de aquí Argo CD instala todo lo demás desde Git (tienda, monitoreo, Loki, Tempo, Alloy).
7. Instalar Tekton Pipelines, Triggers y Dashboard con las releases fijadas, y aplicar `tekton/` del repo de la app (o gestionarlo también desde Argo CD).
8. Crear los canales de smee.io, desplegar `gosmee` y registrar los webhooks en GitHub.

---

## 10. CI con Tekton

**Pipeline `build-servicio`** (uno solo, parametrizado por servicio):

1. **`git-clone`:** clona el commit exacto (`revision = SHA`).
2. **`test`:** `npm ci && npm test` dentro de `<servicio>/`.
3. **`build-push`:** Kaniko v1.23.2 con caché en Docker Hub y tag igual al SHA:
   ```
   --context=dir://$(workspaces.source.path)/<servicio>
   --dockerfile=Containerfile
   --destination=docker.io/<dockerhub-user>/pollos-<servicio>:$(params.revision)
   --cache=true --cache-repo=docker.io/<dockerhub-user>/pollos-cache
   ```
4. **`update-gitops`:** clona `pollos-gitops`, actualiza el tag con `kustomize edit set image` en `tienda/<servicio>/` y hace commit y push con el mensaje `ci(<servicio>): <SHA>`.

**Disparo:**
- **Webhook:** GitHub → smee.io → `gosmee` (Deployment en `tekton-pipelines`) → **EventListener** `pollos-listener`.
- **Un Trigger por servicio:** primero el interceptor `github`, que valida el secreto del webhook y filtra eventos `push`. Después un interceptor **CEL** que solo dispara si cambió la carpeta de ese servicio:
  ```
  body.ref == 'refs/heads/main' &&
  body.commits.exists(c, (c.added + c.modified + c.removed).exists(f, f.startsWith('frontend/')))
  ```

**Secrets** (todos como Sealed Secrets):
- `dockerhub-config`: el `config.json` de Docker Hub.
- `github-gitops-token`: un fine-grained PAT con permiso de escritura **solo** en `pollos-gitops`.
- `github-webhook-secret`: el secreto del webhook.

**Presupuesto de la Demo 1 (4 min):**
- El build del frontend con caché caliente debe quedar **por debajo de 2:30**. Se mide en la semana 3 y el resultado va al README.
- Para lograrlo: las imágenes base se precargan en los workers y en la demo **solo se reconstruye el frontend**, nunca Medusa.

---

## 11. CD con Argo CD

- **App-of-apps** (punto extra): `apps/root.yaml` genera una Application por componente:
  - Tienda: `frontend`, `svc-tienda`, `svc-cocina`, `svc-lealtad`, `postgres`, `redis`.
  - Monitoreo: `monitoring-config`, más las Applications de Helm de kube-prometheus-stack, Loki, Tempo y Alloy con las versiones fijadas de la sección 9.
- **Todas con `syncPolicy.automated: { prune: true, selfHeal: true }`** y `syncOptions: [CreateNamespace=true, ServerSideApply=true]`. `ServerSideApply` hace falta porque los CRDs de kube-prometheus-stack son muy grandes para el apply normal.
- **Orden de arranque con sync-waves:**

| Wave | Recursos |
|---|---|
| `-2` | Sealed Secrets y ConfigMaps |
| `-1` | Postgres y Redis |
| `0` | Job `medusa-migrate` (hook `Sync`, `hook-delete-policy: BeforeHookCreation`) |
| `1` | `svc-tienda` y `svc-tienda-worker` |
| `2` | Job `medusa-seed`, `svc-cocina`, `svc-lealtad` y `frontend` |

- **Detección rápida de cambios:** por defecto Argo CD revisa Git cada 3 minutos, y eso no cabe en la Demo 1. Se agrega un webhook del repo `pollos-gitops` hacia `argocd-server` (`/api/webhook`), con un segundo canal de smee.io. Además se baja `timeout.reconciliation` a `60s` como respaldo.
- **ConfigMaps con `configMapGenerator`** de Kustomize: el sufijo hash hace que un cambio como `CHAOS_ERROR_RATE` reinicie los pods solo.
- **Prueba obligatoria de self-heal:** `kubectl scale deploy/svc-lealtad --replicas=5 -n tienda`, y Argo CD lo regresa a 1.
  - El HPA (punto extra) va en `frontend`. A su Deployment se le quita `replicas` para que Argo CD y el HPA no se peleen. Por eso la prueba de self-heal usa `svc-lealtad`.

---

## 12. Guion técnico de las demos

**Antes de empezar:**
- El CronJob de k6 está activo.
- Pestañas abiertas: tienda, Grafana (3 dashboards), Argo CD, Tekton Dashboard, Loki/Tempo en Explore y el grupo de Telegram.
- Video de respaldo listo.

| Momento | Quién | Acción | Qué se ve |
|---|---|---|---|
| **Min 0, al iniciar el pitch** | C | Commit en `pollos-gitops` con `CHAOS_ERROR_RATE: "0.3"` en `svc-cocina`, más un Job de k6 que consulta `/pedido/:id` | Nada todavía. La alerta de 5xx necesita **5 minutos sostenidos** y la Demo 3 dura 4, así que hay que arrancar la falla con anticipación |
| **Demo 1 (4 min)** | A | Cambiar el banner o la versión del frontend → commit → push | PipelineRun (solo `frontend`) en el Tekton Dashboard → imagen `:<SHA>` en Docker Hub → commit en GitOps → Argo CD sincroniza → el banner nuevo aparece en `pollos.<IP>.nip.io` |
| **Demo 2a** | B | Mostrar un pedido en el admin → `kubectl delete pod postgres-0 -n tienda` | El pod vuelve con el mismo PVC y el pedido sigue ahí |
| **Demo 2b** | B | `kubectl scale deploy/svc-lealtad --replicas=5 -n tienda` | Argo CD lo marca OutOfSync y lo regresa a 1 |
| **Demo 3 (4 min)** | C | Ver abajo | La falla, seguida de punta a punta |
| **Cierre** | C | `git revert` del commit de chaos | Llega **RESOLVED** a Telegram (1 a 5 min, mientras tanto se habla del cierre de venta) |

**Recorrido de la Demo 3:**
1. Dashboard de aplicación en Grafana: suben los 5xx de `svc-cocina`.
2. Loki: `{service="svc-cocina",level="error"}`.
3. Clic en el `trace_id` del log → Tempo muestra `frontend → svc-cocina → postgres` con el span en error.
4. Telegram ya tiene la alerta: `Errores5xxAltos [critical] ns=tienda service=svc-cocina`.

**Plan B para la Demo 3 ("apagar un servicio"):** un commit con `CRASH_ON_START: "true"` deja a `svc-lealtad` en CrashLoop, lo que dispara `MicroservicioCaido` y `PodReiniciandose`. **No** usar `kubectl scale --replicas=0`: Argo CD lo revierte en segundos y la alerta nunca llega.

**Números para el cierre de venta** (se miden en el ensayo y se anotan aquí):
- Tiempo de commit a producción: ___ min
- Tiempo de detección (de la falla a Telegram): ___ min
- Disponibilidad: 2 réplicas, self-heal, y la tienda sigue vendiendo aunque se caigan cocina o lealtad.
- Con más presupuesto: BD gestionada o con réplica, entorno de staging, pasarela de pago real y un clúster en la nube con autoescalado de nodos.

---

## 13. Puntos extra (máximo 10)

| Extra | Decisión | Cuándo |
|---|---|---|
| App-of-apps | ✅ | Semana 3 |
| Sealed Secrets | ✅ (además resuelve "ningún secreto en Git") | Semana 2 |
| Tekton Dashboard expuesto | ✅ | Semana 3 |
| HPA con prueba de carga | ✅ En `frontend`: CPU objetivo 60%, de 2 a 5 réplicas; la carga la genera k6 | Semana 4 |
| Staging + producción | ❌ Fuera de alcance; se menciona como mejora con más presupuesto | — |

---

## 14. Estructura de repos

```
pollos-app/
├── frontend/                     # Next.js: código, Containerfile, tests/
├── svc-tienda/                   # Medusa: instrumentation.ts, src/api/metrics, src/api/middlewares.ts,
│                                 #   src/subscribers/order-placed.ts, src/scripts/seed.ts, Containerfile, tests/
├── svc-cocina/                   # Fastify: src/, otel.js, Containerfile, tests/
├── svc-lealtad/                  # Fastify: src/, otel.js, Containerfile, tests/
├── tekton/                       # Tasks, Pipeline, TriggerBindings, TriggerTemplate, Triggers, EventListener, gosmee
├── loadtest/                     # pedido.js (k6)
├── docs/
│   ├── PROPUESTA.md
│   ├── arquitectura.png
│   ├── evidencias/               # Argo Synced/Healthy, PipelineRun, targets UP, Telegram (firing y resolved)
│   └── presentacion.pdf
├── compose.dev.yaml              # solo desarrollo local (Postgres + Redis)
├── .env.example                  # .env está en .gitignore
└── README.md                     # diagrama, versiones, instalación paso a paso, tiempos medidos

pollos-gitops/
├── apps/                         # root.yaml + una Application por componente
├── tienda/
│   ├── postgres/  redis/
│   ├── svc-tienda/  svc-cocina/  svc-lealtad/  frontend/     # kustomization.yaml con images (tag = SHA)
│   ├── jobs/                     # medusa-migrate, medusa-seed, k6
│   └── ingress.yaml
├── monitoring/
│   ├── servicemonitors/  prometheusrules/  alertmanagerconfig/  scrapeconfig-nfs.yaml
│   ├── dashboards/               # infraestructura.json, aplicacion.json, negocio.json (ConfigMaps con grafana_dashboard: "1")
│   └── values/                   # kube-prometheus-stack, loki, tempo, alloy
├── sealed-secrets/
└── README.md
```

---

## 15. Roles y plan de 5 semanas

| Rol | Integrante | Es dueño de | Presenta |
|---|---|---|---|
| Desarrollo / CI | **A: `<nombre>`** | Los 4 servicios, OTel, Containerfiles, pruebas, seed, Tekton | El problema y la marca (2 min) + Demo 1 |
| Plataforma / CD | **B: `<nombre>`** | Clúster, NFS, Ingress, Postgres/Redis, Sealed Secrets, Argo CD, repo GitOps | La plataforma (4 min) + Demo 2 |
| SRE / Observabilidad | **C: `<nombre>`** | kube-prometheus-stack, ServiceMonitors, dashboards, alertas, bot de Telegram, Alloy/Loki/Tempo, k6 | Demo 3 + cierre de venta |

Si el equipo es de 2 integrantes, el enunciado indica que uno absorbe además el rol de Plataforma/CD. En ese caso, A toma Plataforma/CD.

| Semana | A · Desarrollo/CI | B · Plataforma/CD | C · SRE/Observabilidad |
|---|---|---|---|
| **1 · Propuesta** | Scaffold de Medusa 2.23.1 con Postgres y Redis locales; esqueleto de cocina y lealtad | Revisar el clúster (3 nodos Ready, RAM de los workers), instalar NFS y StorageClass, crear los repos | Bot de Telegram, diagrama de arquitectura, README con las versiones |
| **2 · App y datos** | Seed (24 platillos y checkout funcional), subscriber, `/health`, `/metrics`, logs JSON, Containerfiles; prueba de `trace_id` en Medusa | Postgres StatefulSet + PVC, Redis, Sealed Secrets, manifiestos de los 4 servicios, tienda accesible por Ingress | kube-prometheus-stack con PVC (se adelanta para medir desde temprano) |
| **3 · CI/CD** | Pipeline, Triggers con CEL, gosmee y webhook; medir el tiempo de la Demo 1 | Argo CD, app-of-apps, sync-waves, webhook a Argo CD, Tekton Dashboard | ServiceMonitors con targets UP y el `ScrapeConfig` del NFS |
| **4 · Observabilidad** | OTel en los 4 servicios, `CHAOS_ERROR_RATE`, `CRASH_ON_START`, span link del worker | HPA y metrics-server | 6 alertas en Telegram, 3 dashboards, Alloy/Loki/Tempo con PVC, enlaces log ↔ traza, k6 |
| **5 · Ensayo** | Dos ensayos completos cronometrados, video de respaldo (máx. 5 min), capturas en `docs/evidencias/`, PDF de la presentación, README final | | |

Antes del primer ensayo, cada integrante explica su frente a los otros dos: en la presentación cualquiera puede ser cuestionado sobre cualquier parte.

### Convenciones de equipo y guía para `AGENTS.md`

Para que los **3 desarrolladores** y sus **agentes de IA** trabajen en sintonía sin pisarse archivos ni romper contratos:

- **Propiedad estricta por carpetas:**
  - **A (Desarrollo / CI):** `pollos-app/` (`frontend/`, `svc-tienda/`, `svc-cocina/`, `svc-lealtad/`, `tekton/`).
  - **B (Plataforma / CD):** `pollos-gitops/apps/`, `pollos-gitops/tienda/`, `pollos-gitops/sealed-secrets/`.
  - **C (SRE / Observabilidad):** `pollos-gitops/monitoring/` y `pollos-app/loadtest/`.
  - No modificar carpetas fuera del rol asignado sin coordinar, ni cambiar nombres de servicios/puertos acordados.
- **Git y secretos:** `main` protegida; trabajar en ramas `feat/<servicio>-<cambio>` o `fix/<servicio>-<cambio>`. **Prohibido** subir `.env`, tokens o contraseñas a Git (solo `.env.example` y **Sealed Secrets**). Imágenes siempre con tag `:<SHA>` (nunca `:latest`).
- **Assets del frontend:** imágenes del menú locales y ligeras en `frontend/public/images/menu/` para que la tienda no dependa de internet durante la demo.
- **Reglas para agentes de IA:** leer esta propuesta y `AGENTS.md` antes de editar; hacer cambios acotados al servicio pedido; correr pruebas/lint (`vitest`) o validación YAML después de editar; nunca hardcodear `OTEL_EXPORTER_OTLP_ENDPOINT` ni secretos.

---

## 16. Matriz de cumplimiento (rúbrica)

| Rubro | Pts | Cómo lo demostramos | Sección |
|---|---|---|---|
| Clúster | 10 | `kubectl get nodes -o wide` con 3 nodos Ready; Ingress y NFS funcionando; cambios de la opción B documentados | 9 |
| Tienda y microservicios | 10 | Menú → carrito → pedido (el seed incluye región, envío y pago manual); `kubectl get deploy,svc -n tienda` muestra 4+ servicios | 3, 4 |
| BD y persistencia | 10 | `kubectl get pvc -A` todo en Bound; se borra `postgres-0` y el pedido sigue | 4, 12 |
| CI con Tekton | 10 | Commit → PipelineRun exitoso → imagen `:<SHA>` en Docker Hub → tag actualizado en GitOps | 10 |
| CD con Argo CD | 10 | Applications en Synced/Healthy; el scale manual se revierte solo | 11, 12 |
| Monitoreo | 10 | Un ServiceMonitor por servicio (incluido el frontend) con targets UP; 3 dashboards en JSON con datos de k6 | 5, 6 |
| Alertamiento | 10 | 6 reglas; la falla por chaos llega a Telegram con severidad, namespace y servicio, y después llega RESOLVED | 7, 12 |
| Logs y trazas | 10 | Loki filtra ERROR por servicio; traza del checkout de punta a punta; del log a la traza por `trace_id` | 8 |
| Presentación y venta | 15 | Pitch, justificación de Node.js y de la opción B, comparación con el stack del Proyecto 3, todos hablan | 2, 8, 9, 12, 15 |
| Documentación | 5 | README reproducible (orden de instalación), diagrama, versiones fijadas, Sealed Secrets y `.env.example` | 9, 14 |
| **Extra** | +10 | App-of-apps, Sealed Secrets, Tekton Dashboard, HPA con k6 | 13 |

---

## 17. Riesgos y mitigación

| Riesgo | Mitigación |
|---|---|
| El profesor no acepta "restaurante" o nos tocó otro proyecto | Se aclara en el checkpoint de la semana 1, antes de escribir código (sección 1) |
| El profesor exige menú y pedidos como servicios separados | Plan B de narrativa (sección 3) |
| Los workers no llegan a 8 GB | Pedir más RAM para las VMs; si no se puede, opción A |
| El build de Medusa o Next es lento o se queda sin memoria en Kaniko | Caché de capas, límite de 3 Gi en la Task, en la Demo 1 solo se construye el frontend |
| El starter de Next no compila sin backend | Páginas dinámicas y configuración en runtime (sección 5) |
| Postgres no arranca sobre NFS | `PGDATA` en un subdirectorio, `fsGroup: 999`, `no_root_squash` |
| El logger de Medusa no incluye `trace_id` | Logger pino propio en el código custom (sección 5) |
| La alerta de 5xx tarda más que la Demo 3 | Se inyecta la falla al inicio de la presentación (sección 12) |
| smee.io falla el día de la presentación | Se puede lanzar el PipelineRun desde el Tekton Dashboard, y hay video de respaldo |
| Falla la red el día de la presentación | Video de respaldo y capturas en `docs/evidencias/` |

---

## 18. Datos por llenar (no son decisiones)

- [ ] Nombres de los integrantes A, B y C.
- [ ] Usuario de Docker Hub (`<dockerhub-user>`) e IP del Ingress para `nip.io`.
- [ ] Tiempos medidos en el ensayo (sección 12).
- [ ] Confirmación verbal del profesor en el checkpoint de la semana 1 (sección 1).
