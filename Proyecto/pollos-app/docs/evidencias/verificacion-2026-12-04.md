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
| `svc-cocina` / `svc-lealtad` en CrashLoopBackOff tras arrancar en frío | Sin `startupProbe`: la liveness los mataba antes de abrir el puerto | PR en `pollos-gitops`: rama `fix/startup-probe-fastify` |
| Tempo en CrashLoopBackOff (`OOMKilled`) | Pico de memoria > 1 GiB al recibir de golpe las trazas acumuladas por Alloy tras la carga del HPA | Se estabiliza sin carga (≈ 350 MiB). Pendiente con el Rol C: subir el límite o no correr el HPA justo antes de la Demo 3 |

## Pendientes

- **Demo 1 tarda ~9.5 min** (meta < 2:30): el cuello de botella es `build-push`
  (Kaniko + subida a Docker Hub). En la presentación se arranca al inicio.
- **Tempo** puede reiniciarse por memoria bajo carga alta (ver arriba).
- **Capturas de pantalla:** los navegadores Chromium de la laptop bloquean
  `*.nip.io` del lado del cliente (`ERR_BLOCKED_BY_CLIENT`, probable filtro web
  de un antivirus); las capturas de Argo CD, Grafana y Telegram se toman a mano.
