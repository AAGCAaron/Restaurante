# Documentación: Rol C (SRE / Observabilidad)

Documentación de lo que se construyó para el **Rol C** del proyecto Los Pollos Hermanos: métricas, alertas a Telegram, dashboards, logs, trazas y pruebas de carga con k6.

| Estado | Detalle |
|---|---|
| Git | En `main`: PR #1 (Rol C), PR #2 (Rol B) y PR #3 (fix del controller de Sealed Secrets) |
| Alcance | Solo manifiestos. **No se ha desplegado** en ningún clúster |
| Validación | Local, sin clúster (ver [05-validacion-y-pendientes.md](05-validacion-y-pendientes.md)) |
| Última actualización | 2026-12-02 |

## Índice

| Documento | Contenido |
|---|---|
| [01-arquitectura-y-despliegue.md](01-arquitectura-y-despliegue.md) | Visión general, archivos creados, Applications de Argo CD, sync-waves, versiones, recursos y PVCs |
| [02-metricas-alertas-dashboards.md](02-metricas-alertas-dashboards.md) | ServiceMonitors, ScrapeConfig del NFS, las 6 alertas, Telegram y los 3 dashboards |
| [03-logs-y-trazas.md](03-logs-y-trazas.md) | Alloy, Loki, Tempo y la correlación log ↔ traza en Grafana |
| [04-pruebas-de-carga-k6.md](04-pruebas-de-carga-k6.md) | Script `pedido.js`, sus 3 modos y los CronJobs |
| [05-validacion-y-pendientes.md](05-validacion-y-pendientes.md) | Qué se validó y cómo, errores encontrados, placeholders y contratos con los otros roles |
| [06-demo3-y-operacion.md](06-demo3-y-operacion.md) | Guion de la Demo 3, verificación en el clúster y solución de problemas |
| [../loadtest/observabilidad-local/](../loadtest/observabilidad-local/README.md) | Stack de observabilidad local para desarrollar (mismos dashboards que el clúster) |
| [../loadtest/README.md](../loadtest/README.md#verificador-de-contrato) | Verificador del contrato de observabilidad para el Rol A |

## Resumen en 30 segundos

```text
Pods de tienda ──/metrics──────────► Prometheus ──► Alertmanager ──► Telegram
      │                                  ▲
      │ stdout JSON                      └── node_exporter (nodos + VM NFS)
      ▼
   Alloy (DaemonSet) ──logs──► Loki ───┐
      ▲                               ├──► Grafana (3 dashboards, log ↔ traza)
      └──OTLP :4318───► Tempo ────────┘
```

- **Todo lo instala Argo CD** desde `pollos-gitops`: 6 Applications nuevas en `apps/monitoring/`.
- **6 alertas** obligatorias, con pruebas unitarias de `promtool` que simulan cada falla.
- **Telegram** recibe solo las alertas del equipo (etiqueta `equipo: pollos`), no las reglas por defecto del chart (como Watchdog).
- **3 dashboards** (Infraestructura, Aplicación, Negocio) cargados como ConfigMaps.
- **Logs y trazas enlazados:** desde un log de error en Loki se salta a la traza en Tempo, y viceversa.
- **k6** genera pedidos reales cada 2 min en horario de servicio y tiene modos manuales para la Demo 3 y el HPA.

## Qué se reutilizó de las VMs de clase

| De la VM de clase (`monitoreo-Limpio`) | Cómo se usó aquí |
|---|---|
| Esquema de Loki (tsdb v13) y configuración de Tempo | Base de `values/loki.yaml` y `values/tempo.yaml`, pasados a los charts Helm fijados |
| Datasources de Grafana (Loki, Tempo) | Base de `additionalDataSources`, más el enlace log ↔ traza |
| Etiqueta PodSecurity `privileged` del `namespace.yaml` | `managedNamespaceMetadata` de la Application `kube-prometheus-stack` (node-exporter necesita `hostPath`) |
| Promtail | **Reemplazado** por Grafana Alloy (lo pide la propuesta; Promtail está deprecado) |

Los manifiestos originales quedaron en `pollos-gitops/monitoring/base-referencia/` solo como referencia. No se despliegan.

## Archivos, en una línea cada uno

```text
pollos-gitops/
├── apps/monitoring/                     6 Applications de Argo CD
├── monitoring/
│   ├── values/                          Helm values: kube-prometheus-stack, loki, tempo, alloy
│   ├── servicemonitors/                 4 ServiceMonitors
│   ├── scrapeconfig-nfs.yaml            node_exporter de la VM NFS
│   ├── prometheusrules/                 6 alertas + tests/ (promtool)
│   ├── alertmanagerconfig/telegram.yaml Ruta y receptor de Telegram
│   ├── dashboards/                      3 dashboards JSON
│   ├── kustomization.yaml               Arma todo lo anterior (App monitoring-config)
│   └── README.md                        Guía operativa del equipo
└── tienda/jobs/k6/                      3 CronJobs + copia de pedido.js + script de sincronización
pollos-app/
└── loadtest/                            pedido.js (script canónico) + README
```
