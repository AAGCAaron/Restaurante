# Verificación del clúster — 2026-12-04

Clúster importado desde `pollos-cluster.ova` en una laptop nueva (Intel i5-13420H,
24 GB, VirtualBox 7.2.22). Salida completa de `kubectl` en
[`cluster-estado.txt`](cluster-estado.txt).

## Estado

| Revisión | Resultado |
|---|---|
| Nodos | 3 Ready (Kubernetes 1.31.14) |
| Argo CD | 24/24 Applications `Synced` / `Healthy` |
| PVC | Todos `Bound`: postgres 5Gi, prometheus 10Gi, loki 10Gi, tempo 5Gi, grafana 2Gi, alertmanager 1Gi |
| Datos tras la importación | 111 pedidos, 24 platillos, 111 comandas |
| Tienda | `http://pollos.192.168.56.101.nip.io` → 200, `/api/health` ok |
| Admin, Grafana, Argo CD, Tekton | Responden por el Ingress |

## Demos (medidas)

| Demo | Resultado | Tiempo |
|---|---|---|
| 2b · Self-heal | `scale svc-lealtad --replicas=5` → Argo CD lo regresa a 1 | **5 s** |
| HPA | k6 `navegacion`, 50 VUs, 6.5 min: `frontend` 2 → **5** réplicas | 34,635 peticiones, 0 % fallidas, p95 1.28 s |
| 3 · Observabilidad | Commit `CHAOS_ERROR_RATE=0.3` → Argo CD aplica | **< 12 s** (webhook smee.io) |
| | 5xx en `svc-cocina` (del `/metrics` del pod) | 66 de 213 ≈ **31 %** |
| | Loki `{service="svc-cocina", level="error"}` con `trace_id` | ✅ |
| | Tempo: traza `frontend → svc-cocina` con el span en error | ✅ |
| | `Errores5xxAltos` FIRING en Alertmanager (critical, tienda, svc-cocina) | **6 min 27 s** después del push |
| | `git revert` → RESOLVED | **6 min 12 s** después del revert |
| | Envíos a Telegram | 0 fallos (`alertmanager_notifications_failed_total` = 0) |
| 1 · Commit → producción | PipelineRun `frontend` con caché caliente | **9 min 20 s** (clone 9 s, test 1:17, build-push 7:49, update-gitops 8 s) + ~12 s de Argo CD |

La Demo 2a (persistencia de `postgres-0`) ya estaba probada en el clúster
original (~7 s); los 111 pedidos sobrevivieron además a la exportación e
importación del `.ova`.

## Problemas encontrados al importar y cómo se resolvieron

| Problema | Causa | Solución |
|---|---|---|
| VMs muy lentas, *soft lockups* | Windows corría VirtualBox sobre Hyper-V (modo NEM) | Desactivar Integridad de memoria, `hypervisorlaunchtype off`, Plataforma del hipervisor, VBS y la seguridad mejorada de Windows Hello (sin biometría registrada) |
| VMs 8× más lentas que el host | *Power throttling* (EcoQoS) de Windows 11 sobre VirtualBox sin ventana, en CPU Intel híbrida | `powercfg /powerthrottling disable /path` para `VBoxHeadless.exe` y `VirtualBoxVM.exe`; laptop conectada y en modo rendimiento |
| DNS de 9.6 s en pods del worker 1 | Red de pods (Flannel) del worker 1 dañada tras arranques forzados | Reiniciar los pods de Flannel y CoreDNS del worker 1 (DNS: 9.6 s → 0.23 s) |
| `svc-cocina` / `svc-lealtad` en CrashLoopBackOff tras arrancar en frío | Sin `startupProbe`: la liveness los mataba antes de abrir el puerto | `startupProbe` de hasta 3 min (`pollos-gitops` PR #17) |
| Tempo en CrashLoopBackOff (`OOMKilled`) | Pico de memoria > 1 GiB al recibir de golpe las trazas acumuladas por Alloy tras la carga del HPA | Límite de memoria de 1 Gi a 1.5 Gi (`pollos-gitops` PR #18). Además, el HPA se corre **después** de la Demo 3 |

## Pendientes

- **Demo 1 tarda ~9.5–10.5 min** (meta < 2:30): el cuello de botella es `build-push`
  (Kaniko + subida a Docker Hub). En la presentación se arranca al inicio.
- **Video de respaldo** de la demo (máx. 5 min), lo pide el enunciado.

## Capturas

En [`capturas/`](capturas/). Los navegadores de la laptop bloquean los
archivos de `*.nip.io` (`ERR_BLOCKED_BY_CLIENT`, probable filtro web de un
antivirus), así que Prometheus, Tekton y Argo CD se abrieron con un
`kubectl port-forward` temporal desde el master (por eso la barra muestra
`192.168.56.102:<puerto>`).

| Evidencia | Archivo |
|---|---|
| Targets UP (4 ServiceMonitors) | `01-prometheus-targets-up.png` |
| PipelineRun exitoso (`frontend-vxbsw`, 4 tareas) | `02-tekton-pipelinerun.png` |
| Argo CD: 24 Applications Synced / Healthy | `03-argocd-synced-healthy-1.png`, `03-argocd-synced-healthy-2.png` |
| Telegram: `Errores5xxAltos` FIRING y RESOLVED | `04-telegram-firing-resolved.webp` |
| Grafana · Infraestructura (3 nodos, 0 targets DOWN, 11 PVC, NFS UP) | `05-grafana-infraestructura.png` |
| Grafana · Aplicación (targets por servicio, req/s, % 5xx con el pico de la Demo 3, p95) | `06-grafana-aplicacion.png` |
| Grafana · Negocio (pedidos por minuto con tráfico de k6, 135 pedidos, checkout 100 %, puntos) | `07-grafana-negocio.png` |

Al tomar estas capturas el panel "Éxito del checkout" salía en *No data*:
buscaba la ruta `/store/carts/:id/complete`, pero `svc-tienda` la etiqueta
como `/store/carts/:cart/complete`. Se corrigió en `pollos-gitops`
(`monitoring/dashboards/negocio.json`) y la captura es posterior al arreglo.
