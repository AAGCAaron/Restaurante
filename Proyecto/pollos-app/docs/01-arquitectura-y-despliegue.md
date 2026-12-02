# 01 · Arquitectura y despliegue

## Componentes

| Componente | Qué hace | Chart / imagen | Namespace |
|---|---|---|---|
| Prometheus | Recolecta métricas de los 4 servicios, de los nodos y de la VM NFS; evalúa las alertas | `kube-prometheus-stack` 72.9.1 (operator v0.82.2) | `monitoring` |
| Alertmanager | Agrupa las alertas y las manda a Telegram | incluido en kube-prometheus-stack | `monitoring` |
| Grafana | Dashboards y exploración de logs y trazas | incluido en kube-prometheus-stack | `monitoring` |
| kube-state-metrics / node-exporter | Estado de pods y nodos / CPU, memoria y disco de cada nodo | incluidos en kube-prometheus-stack | `monitoring` |
| Loki | Almacena logs | `loki` 6.55.0 (Loki 3.6.7), modo SingleBinary | `monitoring` |
| Tempo | Almacena trazas y genera métricas de service graph | `tempo` 1.24.4 (Tempo 2.9.0), monolítico | `monitoring` |
| Grafana Alloy | DaemonSet: lee logs de los pods y recibe trazas OTLP | `alloy` 1.16.0 (Alloy v1.22.0) | `monitoring` |
| k6 | Genera tráfico sintético | `grafana/k6:0.54.0` | `tienda` |

Todas las versiones están fijadas y son compatibles con Kubernetes 1.28. Ninguna imagen usa `:latest`.

## Applications de Argo CD (`pollos-gitops/apps/monitoring/`)

| Application | Fuente | Sync-wave | Notas |
|---|---|---|---|
| `kube-prometheus-stack` | Chart Helm + `$values` del repo | `-3` | Crea los CRDs. `ignoreDifferences` sobre el `caBundle` de los webhooks; etiqueta PodSecurity `privileged` en el namespace |
| `loki` | Chart Helm + `$values` | `-3` | |
| `tempo` | Chart Helm + `$values` | `-3` | |
| `alloy` | Chart Helm + `$values` | `-2` | Necesita a Loki y a Tempo como destino |
| `monitoring-config` | Kustomize `monitoring/` | `-1` | Usa los CRDs; trae `SkipDryRunOnMissingResource` y reintentos |
| `loadtest-k6` | Kustomize `tienda/jobs/k6` | `3` | Después de que la tienda esté arriba (wave 2) |

Las Applications Helm son **multi-source**: una fuente es el chart del repo oficial de Helm y la otra es este repo (`ref: values`), de donde se toma `monitoring/values/<chart>.yaml`. Así el chart no se copia al repo y los values sí quedan versionados.

Política común a todas (AGENTS.md §9):

```yaml
syncPolicy:
  automated: { prune: true, selfHeal: true }
  syncOptions: [CreateNamespace=true, ServerSideApply=true]
```

`ServerSideApply` es obligatorio: los CRDs de kube-prometheus-stack exceden el límite de tamaño de la anotación `last-applied-configuration`.

> Las Applications están en la subcarpeta `apps/monitoring/`. El `apps/root.yaml` del Rol B lee `apps/` con `directory.recurse: true`, así que las incluye (verificado en el PR #2).

## Decisiones de diseño

| Decisión | Motivo |
|---|---|
| `fullnameOverride: kube-prometheus-stack` | Nombres de Service estables (`kube-prometheus-stack-prometheus`), que usan Tempo y los README |
| Selectores `*SelectorNilUsesHelmValues: false` | Prometheus toma **todos** los ServiceMonitors/PrometheusRules del clúster, no solo los que traen la etiqueta del release |
| etcd, controller-manager, scheduler y kube-proxy desactivados | En kubeadm no exponen métricas fuera del nodo y sus alertas por defecto dispararían en falso |
| `alertmanagerConfigMatcherStrategy.type: None` | Sin esto, el operator le agrega `namespace="monitoring"` a la ruta y `NodoNotReady` (sin namespace de la app) nunca llegaría a Telegram |
| Prometheus con `enableRemoteWriteReceiver` y exemplars | Tempo escribe ahí las métricas de service graph y span metrics |
| Loki SingleBinary sobre filesystem | Un solo pod con PVC: suficiente para el volumen del proyecto, sin MinIO ni caches |
| Alloy en vez de Promtail | Un solo agente para logs y trazas; Promtail está deprecado |
| Dashboards como ConfigMaps sin sufijo hash | El sidecar de Grafana los recarga solo y los nombres quedan estables |
| ConfigMaps de k6 **con** sufijo hash | Un cambio en el script actualiza los CronJobs automáticamente |

## PVCs (todos sobre `nfs-client`)

| PVC | Tamaño | Retención |
|---|---|---|
| Prometheus | 10 Gi | 7 días |
| Alertmanager | 1 Gi | — |
| Grafana | 2 Gi | — |
| Loki | 10 Gi | 7 días (`168h`, borra el compactor) |
| Tempo | 5 Gi | 72 h |

## Recursos (`requests` → `limits`)

| Contenedor | CPU | Memoria |
|---|---|---|
| Prometheus | 250m → 1 | 1Gi → 2Gi |
| Alertmanager | 25m → 200m | 64Mi → 256Mi |
| Grafana | 50m → 500m | 192Mi → 512Mi |
| kube-state-metrics | 50m → 200m | 128Mi → 256Mi |
| Prometheus Operator | 20m → 200m | 64Mi → 256Mi |
| node-exporter (por nodo) | 20m → 200m | 32Mi → 128Mi |
| Loki | 100m → 1 | 256Mi → 1Gi |
| Tempo | 100m → 1 | 256Mi → 1Gi |
| Alloy (por nodo) | 50m → 500m | 128Mi → 512Mi |
| k6 (cada Job) | 100m → 500m | 128Mi → 256Mi |

El stack completo pide alrededor de **3.5 GiB** de memoria en el pico. Está pensado para el Worker 2 de 8 GB que define la propuesta.

## Ingress

Grafana queda en `grafana.pollos.<IP>.nip.io` (placeholder `REEMPLAZAR_IP` en `values/kube-prometheus-stack.yaml`). Usuario y contraseña salen del Secret `grafana-admin`, que se crea desde un SealedSecret (ver [05-validacion-y-pendientes.md](05-validacion-y-pendientes.md)).
