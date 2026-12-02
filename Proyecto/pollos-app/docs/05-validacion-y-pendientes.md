# 05 · Validación y pendientes

## Qué se validó (sin clúster)

Las VMs de clase estaban apagadas y no cumplen los requisitos (K8s 1.31, un solo worker, sin NFS), así que todo se validó localmente con las mismas herramientas y versiones que usará el clúster.

| Prueba | Herramienta | Resultado |
|---|---|---|
| Render de los 4 charts con nuestros values | `helm template --kube-version 1.28.0` | ✅ Sin errores |
| Render de Kustomize | `kustomize build monitoring` y `tienda/jobs/k6` | ✅ 10 y 5 recursos |
| Esquemas de Kubernetes y CRDs | `kubeconform -strict`, K8s 1.28 + catálogo de CRDs | ✅ 21/21 recursos propios y 129/129 de los charts |
| Sintaxis de las alertas | `promtool check rules` | ✅ 10 reglas |
| Comportamiento de las alertas | `promtool test rules` (ver [02](02-metricas-alertas-dashboards.md)) | ✅ Todas las pruebas pasan |
| PromQL de los dashboards | Parser de Prometheus | ✅ 47/47 expresiones válidas |
| Config de Alloy | Alloy v1.22.0 (misma versión del chart) | ✅ Sin errores de configuración |
| Pipeline de logs | Alloy con logs de ejemplo | ✅ `50` → `error`, `"error"` → `error`, `30` → `info`; solo quedan las etiquetas `namespace`, `service` y `level`; `trace_id` sigue en el cuerpo |
| Plantilla de Telegram | `amtool` | ✅ Renderiza `FIRING` y `RESOLVED` con todos los campos |
| k6 modo `pedido` | Mock local de la Store API de Medusa | ✅ 32/32 checks |
| k6 modo `seguimiento` | Mock con 30 % de errores inyectados | ✅ ~22 % de 5xx detectados, como se esperaba |
| k6 modo `navegacion` | Mock | ✅ 0 % de fallas |
| k6 sin `PUBLISHABLE_KEY` o con `MODE` inválido | — | ✅ Error claro antes de mandar tráfico |
| Copia del script | `sync-desde-app.sh --check` | ✅ Idénticas |
| Reglas del proyecto | `grep` | ✅ Ningún `:latest`, ningún secreto, ninguna IP privada; versiones coinciden con AGENTS.md §8 |

**Lo que no se pudo validar sin clúster:** que los PVCs queden `Bound`, que Prometheus vea los targets, que los mensajes lleguen de verdad a Telegram y la correlación log ↔ traza con tráfico real. Los pasos están en [06-demo3-y-operacion.md](06-demo3-y-operacion.md).

## Errores encontrados durante la validación

Los tres habrían fallado en el clúster:

| Error | Síntoma | Corrección |
|---|---|---|
| A `loki.process` de Alloy le faltaba `forward_to` | Alloy no arranca | Se agregó `forward_to = [loki.write.default.receiver]` |
| El chart de Alloy procesa la config con `tpl` de Helm | `function "ToLower" not defined` en `helm template` | La plantilla de `stage.template` va dentro de un raw string de Helm |
| Reglas `absent()` marcadas como duplicadas | Aviso de `promtool` | Cada regla lleva su etiqueta `service` explícita |

## Placeholders por llenar

| Placeholder | Archivo | Valor |
|---|---|---|
| `REEMPLAZAR_ORG` | `pollos-gitops/apps/**/*.yaml` (Rol B y Rol C) | Usuario de GitHub del repo `pollos-gitops`; se llena al separar el repo |
| `REEMPLAZAR_IP` | `monitoring/values/kube-prometheus-stack.yaml` | IP del nodo Ingress (`grafana.pollos.<IP>.nip.io`) |
| `REEMPLAZAR_IP_NFS` | `monitoring/scrapeconfig-nfs.yaml` **y** `apps/plataforma/nfs-provisioner.yaml` (Rol B) | IP del servidor NFS; poner la misma en ambos. node_exporter 1.8 en el puerto 9100 |
| `REEMPLAZAR_PUBLISHABLE_KEY` | `tienda/jobs/k6/kustomization.yaml` | La key que imprime el Job `medusa-seed` |

Reemplazar primero `REEMPLAZAR_IP_NFS` y luego `REEMPLAZAR_IP`, porque el segundo también coincide con el primero. El `chatID` de Telegram ya está configurado.

## SealedSecrets por crear

Requieren el controller de Sealed Secrets del clúster (Application `apps/plataforma/sealed-secrets-controller.yaml`, corregida en el PR #3). Van en `pollos-gitops/sealed-secrets/monitoring/`; la Application `secretos` del Rol B ya incluye esa carpeta (wave `-2`).

```bash
# Token del bot de Telegram (@BotFather)
kubectl create secret generic telegram-bot -n monitoring \
  --from-literal=token='<BOT_TOKEN>' --dry-run=client -o yaml \
| kubeseal --controller-namespace kube-system --format yaml \
  > sealed-secrets/monitoring/telegram-bot.yaml

# Usuario y contraseña de Grafana
kubectl create secret generic grafana-admin -n monitoring \
  --from-literal=admin-user=admin --from-literal=admin-password='<PASSWORD>' \
  --dry-run=client -o yaml \
| kubeseal --controller-namespace kube-system --format yaml \
  > sealed-secrets/monitoring/grafana-admin.yaml
```

## Contratos con los otros roles

Si alguno no se cumple, los ServiceMonitors, las alertas o los dashboards dejan de funcionar. Los del Rol B se verificaron sobre los manifiestos renderizados del PR #2; los del Rol A se verifican cuando exista el código de los servicios.

| Para | Requisito | Estado |
|---|---|---|
| **Rol B** (`tienda/*`) | Cada Service se llama como el servicio, lleva `app.kubernetes.io/name: <servicio>` y tiene un puerto llamado **`http`** | ✅ frontend 8000, svc-tienda 9000, svc-cocina 3000, svc-lealtad 3000 |
| **Rol B** (`tienda/*`) | Los pods llevan `app.kubernetes.io/name: <servicio>` y el contenedor del frontend se llama `frontend` | ✅ |
| **Rol B** (`apps/root.yaml`) | `directory.recurse: true` para ver `apps/monitoring/` | ✅ |
| **Rol B** (ConfigMaps) | `OTEL_EXPORTER_OTLP_ENDPOINT=http://alloy.monitoring:4318` y `OTEL_SERVICE_NAME=<servicio>` | ✅ incluye `svc-tienda-worker` y los Jobs de Medusa |
| **Rol B** (`apps/tienda/secretos.yaml`) | Incluye `sealed-secrets/monitoring/` en la wave `-2` | ✅ |
| **Rol A** (servicios) | `/metrics` en los backends y `/api/metrics` en el frontend | ⏳ |
| **Rol A** (servicios) | `http_requests_total{service,method,route,status}` y `http_request_duration_seconds`, con `route` = patrón de ruta, nunca IDs | ⏳ |
| **Rol A** (servicios) | Métricas de negocio: `restaurante_pedidos_total`, `cocina_comandas_pendientes`, `cocina_tiempo_preparacion_seconds`, `lealtad_puntos_otorgados_total` | ⏳ |
| **Rol A** (servicios) | Logs JSON con `level`, `service`, `msg`, `trace_id`, `span_id` | ⏳ |

Recomendación para el Rol A: no contar `/health` ni `/metrics` en `http_requests_total`. Las sondas del kubelet diluyen el % de 5xx de la Demo 3.

## Riesgos conocidos

- **Clúster:** las VMs se van a mover a una PC de 16 GB (master + 1 worker). Alcanza, pero justo: los `requests` de todo el proyecto suman ~10–12 GB. Recomendado: master ~3 GB con el servidor NFS ahí mismo y worker ~10–11 GB. Los discos de 20 GB no alcanzan para los PVCs (33 Gi en total); hay que agrandarlos. Si `/var` queda pequeño, `DiscoArriba80` va a disparar de verdad.
- **Paneles del Ingress:** las métricas `nginx_ingress_controller_*` solo existen si se activa `infra/opcional/ingress-nginx.yaml` del Rol B (trae su ServiceMonitor). Si el clúster ya tiene otro Ingress controller, esos paneles quedan vacíos hasta crearle un ServiceMonitor.
- **`SinPedidosEnHorario`** va a disparar si `k6-pedidos` falla (por ejemplo, con la publishable key equivocada). Es el comportamiento correcto, pero conviene saberlo antes de una demo.

## Estado en Git

Todo está en `main`: PR #1 (Rol C, 2026-12-02), PR #2 (Rol B) y PR #3 (`repoURL` del chart de Sealed Secrets, que daba 404).
