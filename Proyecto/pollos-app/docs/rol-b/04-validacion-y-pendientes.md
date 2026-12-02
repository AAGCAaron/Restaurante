# 04 · Validación y pendientes

## Qué se validó (sin clúster)

No hay clúster disponible todavía, así que todo se validó localmente con las
mismas versiones del proyecto.

| Prueba | Herramienta | Resultado |
|---|---|---|
| Render de las kustomizations del Rol B (postgres, redis, svc-tienda, svc-cocina, svc-lealtad, frontend, argocd, argocd-webhook, tekton) | `kubectl kustomize` (kubectl v1.28.15, Kustomize v5.0.4) | ✅ Sin errores |
| Render de las kustomizations del Rol C (`monitoring`, `tienda/jobs/k6`), para descartar choques | `kubectl kustomize` | ✅ 10 y 5 recursos |
| Imágenes `docker.io/<user>/pollos-<servicio>:<SHA>`, también en los Jobs | Inspección del render | ✅ |
| Cada Deployment/Job referencia su ConfigMap con hash; las etiquetas comunes no alteran los `selector` | Inspección del render | ✅ |
| Orden dentro de `svc-tienda`: ConfigMap (-2) → migrate (0) → Deployments (1) → seed (2) | Inspección del render | ✅ |
| Parches de Argo CD (`timeout.reconciliation: 60s`, `server.insecure`) | Inspección del render | ✅ |
| Esquemas de Kubernetes 1.28 + CRDs (Application, ServiceMonitor…), recursos del Rol B | `kubeconform -strict` v0.6.7 | ✅ **43/43 válidos** |
| Recursos del Rol C | `kubeconform -strict` | ✅ 21/21 válidos |
| Instaladores oficiales de Argo CD v2.14.21 y Tekton | `kubeconform -strict` | ✅ 171 válidos, 0 inválidos. Sin esquema disponible: 20 CRDs y 5 `ClusterInterceptor` (son manifiestos oficiales) |
| URLs de las releases de Tekton y tag `ghcr.io/chmouel/gosmee:v0.32.1` | `curl` | ✅ Existen |
| Sintaxis de los scripts | `bash -n` | ✅ |
| Reglas del proyecto | `grep` | ✅ Ningún `:latest`, ningún `kind: Secret` plano, ninguna contraseña; el frontend no tiene `spec.replicas`; todos los contenedores tienen `resources`; versiones iguales a AGENTS.md §8 |

**Lo que no se pudo validar sin clúster:**

- Que los PVC queden `Bound` y los pods `Running`.
- La ejecución real del initdb de Postgres.
- El render de los values de Helm de las 4 charts de plataforma (no se instaló `helm`).
- Las pruebas de las Demos 2a y 2b.
- Que el webhook de smee.io llegue a Argo CD.

Los pasos están en [05-demo2-y-operacion.md](05-demo2-y-operacion.md).

## Decisiones tomadas

| Decisión | Motivo |
|---|---|
| Jobs `medusa-migrate` y `medusa-seed` en `tienda/svc-tienda/` (no en `tienda/jobs/`) | Usan el mismo tag que actualiza Tekton y las waves 0 → 1 → 2 solo ordenan dentro de una misma Application |
| Seed como hook `Sync` (no como Job normal) | Un Job es inmutable: con cada imagen nueva Argo CD no podría actualizarlo. El seed es idempotente |
| Sin regla de salud para Applications en `argocd-cm` | Bloquearía el arranque (Grafana espera un secret de una wave posterior; un Ingress sin IP queda `Progressing`; svc-tienda no sana sin imagen) |
| `secretos-tekton` separado de `secretos` | `tekton-pipelines` lo crea Tekton; un fallo ahí no debe frenar los secretos de la tienda |
| Postgres con imagen Debian | UID 999 = `fsGroup: 999` (en Alpine es 70) |
| Usuarios de BD dueños de su esquema + `search_path` | Aislamiento por servicio (AGENTS.md §7) |
| Tekton instalado por el Rol B | Es plataforma; PROPUESTA §15 asigna el Dashboard al Rol B. Las definiciones de CI siguen siendo del Rol A |
| gosmee fijado en `v0.32.1` (no `:main` como en su ejemplo) | AGENTS.md: "fijar tag al instalar" |
| ingress-nginx opcional fuera de `apps/` | El clúster de clase puede tener ya un controller; dos controllers chocarían |

## Valores por reemplazar

| Marcador | Archivos | Quién / cuándo |
|---|---|---|
| `REEMPLAZAR_ORG` | `apps/**/*.yaml` (Rol B y Rol C) | Al crear el repo `pollos-gitops` |
| `REEMPLAZAR_IP` | `tienda/ingress.yaml`, CORS de `tienda/svc-tienda/kustomization.yaml`, `BASE_URL` del frontend, `infra/ingress-plataforma/*` y values de Grafana (Rol C) | Rol B, con el clúster |
| `REEMPLAZAR_IP_NFS` | `apps/plataforma/nfs-provisioner.yaml` y `monitoring/scrapeconfig-nfs.yaml` (Rol C) | Rol B, con la VM NFS |
| `REEMPLAZAR_DOCKERHUB_USER` | `tienda/*/kustomization.yaml` | Equipo (usuario de Docker Hub) |
| `REEMPLAZAR_SHA` | `tienda/*/kustomization.yaml` | Lo escribe Tekton en el primer build de cada servicio |
| `REEMPLAZAR_PUBLISHABLE_KEY` | `tienda/frontend/kustomization.yaml` y `tienda/jobs/k6/kustomization.yaml` (Rol C) | La imprime el Job `medusa-seed` |
| `REEMPLAZAR_CANAL_ARGOCD` | `infra/argocd-webhook/kustomization.yaml` | Rol B: canal 2 de smee.io |
| `REEMPLAZAR_RED_NODOS` | `infra/nfs/README.md` (comando del export) | Rol B, en la VM NFS |

## Contratos con los otros roles

### Lo que pidió el Rol C (PR #1) — estado

| Pedido | Estado |
|---|---|
| Repo `pollos-gitops` con `apps/`, `monitoring/` y `tienda/` en la raíz | ⏳ Las rutas ya están listas; falta crear el repo |
| `apps/root.yaml` con `directory.recurse: true` | ✅ |
| Services con el nombre del servicio, `app.kubernetes.io/name` y puerto `http`; Pods con la misma etiqueta | ✅ |
| Contenedor del frontend llamado `frontend` | ✅ |
| `OTEL_EXPORTER_OTLP_ENDPOINT=http://alloy.monitoring:4318` y `OTEL_SERVICE_NAME=<servicio>` | ✅ |
| Controller de Sealed Secrets; Application de `sealed-secrets/` con `monitoring/` (wave -2) | ✅ |
| node_exporter 1.8 en la VM NFS (puerto 9100) | ✅ Guía en `infra/nfs/README.md`; ⏳ falta ejecutarla |
| IP del Ingress e IP de la VM NFS | ⏳ Con el clúster |

**Aviso al Rol C:** los dashboards usan `nginx_ingress_controller_*`. Si se usa
`infra/opcional/ingress-nginx.yaml`, su ServiceMonitor ya viene activado; si el
clúster ya tenía un Ingress controller, hay que crearle un ServiceMonitor.

### Lo que necesita el Rol A (imágenes y CI)

| Requisito | Detalle |
|---|---|
| Usuario no root | **UID 1000** (`USER node` en `node:22-alpine`). Los Deployments usan `runAsNonRoot` + `runAsUser: 1000` |
| Puerto | Escuchar en `$PORT`: frontend 8000, svc-tienda 9000, svc-cocina y svc-lealtad 3000 |
| Sondas | `/health` (solo proceso), `/health?ready=1` (BD, más Redis en svc-tienda); frontend `/api/health` |
| Métricas | `/metrics` en backends, `/api/metrics` en frontend |
| Disco | `svc-cocina` y `svc-lealtad` corren con `readOnlyRootFilesystem` |
| Frontend | Salida `standalone` en `/app`; `.next/cache` se monta como volumen |
| Medusa: esquema | Usar `DATABASE_SCHEMA` (`medusa`) como `databaseSchema` en `medusa-config`: el usuario `medusa` **no tiene permisos en `public`** |
| Medusa: Jobs | La imagen debe ejecutar `npx medusa db:migrate` y `npx medusa exec ./src/scripts/seed.ts` desde su `WORKDIR` |
| Medusa: worker | Confirmar si `/health` responde en modo worker (para agregarle `livenessProbe`) |
| Seed | Región México con país `mx` y moneda MXN; imprimir la Publishable Key |
| Tekton `update-gitops` | `kustomize edit set image pollos-<servicio>=docker.io/<user>/pollos-<servicio>:<SHA>` en `tienda/<servicio>/kustomization.yaml`; commit `ci(<servicio>): <SHA>` |
| Secrets de Tekton | `dockerhub-config`, `github-gitops-token`, `github-webhook-secret` en `sealed-secrets/tekton-pipelines/` (comandos en `sealed-secrets/README.md`) |

## Riesgos conocidos

- **Clúster de clase.** El Rol C reportó VMs con Kubernetes 1.31, un solo worker
  y `/var` de 960 MB. Las versiones fijadas asumen 1.28 y 2 workers de 8 GB.
  Si el clúster es 1.31, Argo CD v2.14 lo sigue soportando, pero hay que revisar
  Tekton v0.62 y los recursos totales (~10–12 GiB de requests).
- **StorageClass default duplicada.** Si queda `nfs-csi` como default junto a
  `nfs-client`, los PVC pueden caer en la clase equivocada.
- **Contraseñas fijadas en el initdb.** Regenerar los secretos después del
  primer arranque rompe la conexión a Postgres (el script lo impide salvo `--force`).
- **Llave de Sealed Secrets.** Si se pierde al reinstalar el clúster, hay que
  regenerar y volver a cifrar todos los secretos.
