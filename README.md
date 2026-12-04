# Los Pollos Hermanos — Proyecto Final DevOps 2026

Restaurante de pollo en línea desplegado en Kubernetes con CI/CD y GitOps:
**Tekton construye, Argo CD despliega**.

El proyecto vive en dos repositorios:

| Repositorio | Contenido |
|---|---|
| **Este repo** (`Restaurante`) | Código de los microservicios en `Proyecto/pollos-app/` (frontend, svc-tienda, svc-cocina, svc-lealtad), pipelines de Tekton, scripts de k6 y documentación |
| [`pollos-gitops`](https://github.com/AAGCAaron/pollos-gitops) | Estado deseado que lee Argo CD: Applications, plataforma, tienda, monitoreo y Sealed Secrets |

## Guía para el profesor

Esta es una ruta corta para revisar el proyecto. Cada enlace lleva directo al documento o a la carpeta.

**Repositorio GitOps:** <https://github.com/AAGCAaron/pollos-gitops>. Ya se entregó también en Classroom; aquí queda el enlace por si acaso.

**Equipo**

| Rol | Integrante |
|---|---|
| A · Desarrollo / CI | Alfonso Zendjeas |
| B · Plataforma / CD | Sanchez David |
| C · SRE / Observabilidad | Gutierrez Aldo |

**Clúster: opción B (clúster de clase).** Reutilizamos las VMs del curso (VirtualBox, Rocky Linux, Kubernetes 1.31.14) y agregamos un tercer nodo clonando el worker 1. También pusimos el NFS en el master, IPs estáticas y ingress-nginx. Todo lo que cambiamos y por qué está en [`pollos-gitops/infra/cluster/README.md`](https://github.com/AAGCAaron/pollos-gitops/blob/main/infra/cluster/README.md), con los scripts que lo hacen. Las versiones de Tekton, Argo CD y kube-prometheus-stack están fijadas para funcionar desde Kubernetes 1.28.

### Rúbrica: cómo verificar cada rubro

| Rubro | Pts | Verificación en vivo | Evidencia y documentación |
|---|---|---|---|
| Clúster | 10 | `kubectl get nodes -o wide` (3 Ready) · `kubectl get sc` (`nfs-client` default) · `kubectl get pods -n ingress-nginx` | [Cambios de la opción B](https://github.com/AAGCAaron/pollos-gitops/blob/main/infra/cluster/README.md) · [`cluster-estado.txt`](Proyecto/pollos-app/docs/evidencias/cluster-estado.txt) |
| Tienda y microservicios | 10 | Menú → carrito → pedido en <http://pollos.192.168.56.101.nip.io> · `kubectl get deploy,svc -n tienda` (frontend, svc-tienda, svc-cocina, svc-lealtad y más) | [Código de los 4 servicios](Proyecto/pollos-app/) · [manifiestos](https://github.com/AAGCAaron/pollos-gitops/tree/main/tienda) |
| BD y persistencia | 10 | `kubectl get pvc -A` (todo Bound) · `kubectl delete pod postgres-0 -n tienda` y el pedido sigue en el Admin | [Demo 2a](Proyecto/pollos-app/docs/equipo/06-como-correr-las-demos.md) · [Postgres StatefulSet](https://github.com/AAGCAaron/pollos-gitops/tree/main/tienda/postgres) |
| CI con Tekton | 10 | Commit en `frontend/` → PipelineRun en el Tekton Dashboard → imagen `:<SHA>` en Docker Hub → commit `ci(frontend): <SHA>` en `pollos-gitops` | [Pipeline](Proyecto/pollos-app/tekton/README.md) · [captura del PipelineRun](Proyecto/pollos-app/docs/evidencias/capturas/02-tekton-pipelinerun.png) · [commits de Tekton](https://github.com/AAGCAaron/pollos-gitops/commits/main) |
| CD con Argo CD | 10 | Applications Synced/Healthy en Argo CD · `kubectl scale deploy/svc-lealtad --replicas=5 -n tienda` y Argo CD lo regresa a 1 | [App-of-Apps](https://github.com/AAGCAaron/pollos-gitops/tree/main/apps) · capturas [1](Proyecto/pollos-app/docs/evidencias/capturas/03-argocd-synced-healthy-1.png) y [2](Proyecto/pollos-app/docs/evidencias/capturas/03-argocd-synced-healthy-2.png) |
| Monitoreo | 10 | Prometheus → Targets (4 ServiceMonitors UP) · 3 dashboards en Grafana con datos de k6 | [Targets UP](Proyecto/pollos-app/docs/evidencias/capturas/01-prometheus-targets-up.png) · dashboards: [infraestructura](Proyecto/pollos-app/docs/evidencias/capturas/05-grafana-infraestructura.png), [aplicación](Proyecto/pollos-app/docs/evidencias/capturas/06-grafana-aplicacion.png), [negocio](Proyecto/pollos-app/docs/evidencias/capturas/07-grafana-negocio.png) |
| Alertamiento | 10 | Commit con `CHAOS_ERROR_RATE: "0.3"` → `Errores5xxAltos` llega a Telegram con severidad, namespace y servicio → `git revert` → RESOLVED | [6 alertas](https://github.com/AAGCAaron/pollos-gitops/tree/main/monitoring/prometheusrules) · [captura de Telegram](Proyecto/pollos-app/docs/evidencias/capturas/04-telegram-firing-resolved.webp) · [métricas y alertas](Proyecto/pollos-app/docs/02-metricas-alertas-dashboards.md) |
| Logs y trazas | 10 | Grafana → Loki `{service="svc-cocina", level="error"}` → clic en `trace_id` → traza en Tempo `frontend → svc-cocina` | [Logs y trazas](Proyecto/pollos-app/docs/03-logs-y-trazas.md) · [Demo 3 medida](Proyecto/pollos-app/docs/evidencias/verificacion-2026-12-04.md) |
| Presentación y venta | 15 | Pitch en vivo | [`presentacion.pdf`](Proyecto/pollos-app/docs/presentacion.pdf) · [propuesta](Proyecto/pollos-app/docs/PROPUESTA.md) |
| Documentación | 5 | README reproducible, diagrama, versiones fijadas y ningún secreto en Git (solo `SealedSecret` y `.env.example`) | [README de `pollos-app`](Proyecto/pollos-app/README.md) · [README de `pollos-gitops`](https://github.com/AAGCAaron/pollos-gitops#readme) · [diagrama](Proyecto/pollos-app/docs/arquitectura.png) |

**Puntos extra**

| Extra | Verificación | Dónde |
|---|---|---|
| App-of-Apps en Argo CD | `root` gestiona las demás Applications | [`apps/root.yaml`](https://github.com/AAGCAaron/pollos-gitops/blob/main/apps/root.yaml) |
| Sealed Secrets | `kubectl get sealedsecrets -A` | [`sealed-secrets/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/sealed-secrets) |
| Tekton Dashboard expuesto | <http://tekton.pollos.192.168.56.101.nip.io> | [Captura del PipelineRun](Proyecto/pollos-app/docs/evidencias/capturas/02-tekton-pipelinerun.png) |
| HPA con prueba de carga | k6 en modo `navegacion` → `kubectl get hpa -n tienda` sube el `frontend` de 2 a 5 réplicas | [Resultado medido](Proyecto/pollos-app/docs/evidencias/verificacion-2026-12-04.md) · [k6](Proyecto/pollos-app/docs/04-pruebas-de-carga-k6.md) |

### 1. Para empezar (5 min)

| Qué | Dónde |
|---|---|
| Resumen del proyecto, arquitectura, versiones, URLs y tiempos medidos | [README de `pollos-app`](Proyecto/pollos-app/README.md) |
| Diagrama de arquitectura | [`arquitectura.png`](Proyecto/pollos-app/docs/arquitectura.png) |
| Presentación | [`presentacion.pdf`](Proyecto/pollos-app/docs/presentacion.pdf) |
| Propuesta técnica y decisiones tomadas | [`PROPUESTA.md`](Proyecto/pollos-app/docs/PROPUESTA.md) |

### 2. Evidencias de que funciona

| Qué | Dónde |
|---|---|
| Verificación del clúster (3 nodos Ready, 24 Applications Synced/Healthy, PVC Bound, demos medidas) | [`verificacion-2026-12-04.md`](Proyecto/pollos-app/docs/evidencias/verificacion-2026-12-04.md) |
| Salida completa de `kubectl` | [`cluster-estado.txt`](Proyecto/pollos-app/docs/evidencias/cluster-estado.txt) |
| Capturas: targets de Prometheus UP, PipelineRun de Tekton, Argo CD, Telegram y los 3 dashboards de Grafana | [`evidencias/capturas/`](Proyecto/pollos-app/docs/evidencias/capturas/) |

### 3. Por rol

| Rol | Código / manifiestos | Documentación |
|---|---|---|
| **A · Desarrollo / CI** | [`frontend`](Proyecto/pollos-app/frontend/), [`svc-tienda`](Proyecto/pollos-app/svc-tienda/), [`svc-cocina`](Proyecto/pollos-app/svc-cocina/), [`svc-lealtad`](Proyecto/pollos-app/svc-lealtad/), [pipeline de Tekton](Proyecto/pollos-app/tekton/) | [README de Tekton](Proyecto/pollos-app/tekton/README.md) |
| **B · Plataforma / CD** | En `pollos-gitops`: [`apps/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/apps) (App-of-Apps), [`tienda/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/tienda), [`infra/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/infra) y [`sealed-secrets/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/sealed-secrets) | [`docs/rol-b/`](Proyecto/pollos-app/docs/rol-b/README.md) |
| **C · SRE / Observabilidad** | En `pollos-gitops`: [`monitoring/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/monitoring) (alertas, dashboards, ServiceMonitors, Telegram). En este repo: [`loadtest/`](Proyecto/pollos-app/loadtest/) (k6) | [`docs/README.md`](Proyecto/pollos-app/docs/README.md) |

### 4. Demos y operación

| Qué | Dónde |
|---|---|
| Paso a paso de las demos (1: CI/CD, 2: persistencia y self-heal, 3: observabilidad, HPA) | [`06-como-correr-las-demos.md`](Proyecto/pollos-app/docs/equipo/06-como-correr-las-demos.md) |
| Manual de usuario: cómo usar cada URL y de dónde salen las contraseñas (ninguna está en Git) | [`01-manual-de-usuario.md`](Proyecto/pollos-app/docs/equipo/01-manual-de-usuario.md) |
| Manual técnico | [`02-manual-tecnico.md`](Proyecto/pollos-app/docs/equipo/02-manual-tecnico.md) |
| Importar y arrancar el clúster desde los `.ova` | [`04-exportar-e-importar-vms.md`](Proyecto/pollos-app/docs/equipo/04-exportar-e-importar-vms.md) |

### 5. Detalles a revisar en el código

- **Separación CI / CD:** Tekton solo escribe en `pollos-gitops` con commits `ci(<servicio>): <SHA>` ([historial](https://github.com/AAGCAaron/pollos-gitops/commits/main)). Después de `apps/root.yaml` no hay `kubectl apply` manual.
- **Imágenes inmutables:** se etiquetan con el SHA del commit, nunca `:latest` (ver los `kustomization.yaml` en [`pollos-gitops/tienda/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/tienda)).
- **Cero secretos en Git:** solo hay `SealedSecret` cifrados en [`sealed-secrets/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/sealed-secrets) y un [`.env.example`](Proyecto/pollos-app/.env.example).
- **Resiliencia:** si `svc-cocina` o `svc-lealtad` se caen, la tienda sigue vendiendo (subscriber [`order-placed.ts`](Proyecto/pollos-app/svc-tienda/src/subscribers/order-placed.ts): timeout de 2 s y 3 reintentos).
- **Contrato técnico completo:** [`AGENTS.md`](AGENTS.md).

## Estructura local recomendada

Clona `pollos-gitops` dentro de `Proyecto/` para tener los dos repos lado a lado
(la carpeta está en `.gitignore` de este repo):

```bash
git clone https://github.com/AAGCAaron/Restaurante.git
cd Restaurante/Proyecto
git clone https://github.com/AAGCAaron/pollos-gitops.git
```

```text
Restaurante/
├── AGENTS.md                 # Contrato técnico del proyecto
└── Proyecto/
    ├── pollos-app/           # Este repo
    │   └── docs/             # PROPUESTA.md, documentación de los roles B y C
    └── pollos-gitops/        # Repo aparte (clonado aquí)
```

## Documentación

- [Guía del equipo](Proyecto/pollos-app/docs/equipo/README.md): mapa de la documentación, manuales de usuario y técnico, acceso remoto y exportar/importar las VMs
- [Propuesta técnica](Proyecto/pollos-app/docs/PROPUESTA.md)
- [Rol B · Plataforma / CD](Proyecto/pollos-app/docs/rol-b/README.md)
- [Rol C · Observabilidad](Proyecto/pollos-app/docs/README.md)
