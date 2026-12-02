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
| `REEMPLAZAR_ORG` | `pollos-gitops/apps/monitoring/*.yaml` | Organización o usuario de GitHub del repo `pollos-gitops` |
| `REEMPLAZAR_IP` | `monitoring/values/kube-prometheus-stack.yaml` | IP del nodo Ingress (`grafana.pollos.<IP>.nip.io`) |
| `REEMPLAZAR_IP_NFS` | `monitoring/scrapeconfig-nfs.yaml` | IP de la VM NFS (node_exporter 1.8 en el puerto 9100) |
| `chatID: -1000000000000` | `monitoring/alertmanagerconfig/telegram.yaml` | ID del grupo; lo devuelve `https://api.telegram.org/bot<TOKEN>/getUpdates` |
| `REEMPLAZAR_PUBLISHABLE_KEY` | `tienda/jobs/k6/kustomization.yaml` | La key que imprime el Job `medusa-seed` |

## SealedSecrets por crear

Requieren el controller de Sealed Secrets del clúster. Van en `pollos-gitops/sealed-secrets/monitoring/` (wave `-2`).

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

Si alguno no se cumple, los ServiceMonitors, las alertas o los dashboards dejan de funcionar.

| Para | Requisito |
|---|---|
| **Rol B** (`tienda/*`) | Cada Service se llama como el servicio, lleva `app.kubernetes.io/name: <servicio>` y tiene un puerto llamado **`http`** |
| **Rol B** (`tienda/*`) | Los pods llevan `app.kubernetes.io/name: <servicio>` y el contenedor del frontend se llama `frontend` |
| **Rol B** (`apps/root.yaml`) | `directory.recurse: true` para ver `apps/monitoring/` |
| **Rol B** (ConfigMaps) | `OTEL_EXPORTER_OTLP_ENDPOINT=http://alloy.monitoring:4318` y `OTEL_SERVICE_NAME=<servicio>` |
| **Rol A** (servicios) | `/metrics` en los backends y `/api/metrics` en el frontend |
| **Rol A** (servicios) | `http_requests_total{service,method,route,status}` y `http_request_duration_seconds`, con `route` = patrón de ruta, nunca IDs |
| **Rol A** (servicios) | Métricas de negocio: `restaurante_pedidos_total`, `cocina_comandas_pendientes`, `cocina_tiempo_preparacion_seconds`, `lealtad_puntos_otorgados_total` |
| **Rol A** (servicios) | Logs JSON con `level`, `service`, `msg`, `trace_id`, `span_id` |

Recomendación para el Rol A: no contar `/health` ni `/metrics` en `http_requests_total`. Las sondas del kubelet diluyen el % de 5xx de la Demo 3.

## Riesgos conocidos

- **Clúster de clase:** las VMs actuales tienen un solo worker y `/var` de 960 MB. No alcanza para el stack (~3.5 GiB). Si el clúster del proyecto tiene un `/var` así de pequeño, `DiscoArriba80` va a disparar de verdad.
- **`SinPedidosEnHorario`** va a disparar si `k6-pedidos` falla (por ejemplo, con la publishable key equivocada). Es el comportamiento correcto, pero conviene saberlo antes de una demo.

## Estado en Git

Todo está en la rama `feat/monitoring-setup`, **sin commit**. También se borraron los `.gitkeep` de las carpetas que ya tienen contenido.
