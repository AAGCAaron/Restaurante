# 06 · Demo 3 y operación

## Verificación después del primer sync

```bash
# PVCs: prometheus 10Gi, grafana 2Gi, alertmanager 1Gi, loki 10Gi, tempo 5Gi → Bound
kubectl get pvc -n monitoring

# Applications: todas Synced / Healthy
kubectl get applications -n argocd

# Prometheus
kubectl -n monitoring port-forward svc/kube-prometheus-stack-prometheus 9090
#   http://localhost:9090/targets → serviceMonitor/monitoring/{frontend,svc-*} y nfs-node-exporter: UP
#   http://localhost:9090/alerts  → las 6 alertas cargadas
```

En Grafana (`grafana.pollos.<IP>.nip.io`), carpeta **Los Pollos Hermanos**:

1. Los 3 dashboards aparecen y muestran datos.
2. Explore → Loki: `{service="svc-cocina", level="error"}` → clic en **Ver traza en Tempo**.
3. Explore → Tempo: abrir una traza → **Logs for this span** salta a Loki.

Para probar Telegram sin romper nada, basta con esperar a que `SinPedidosEnHorario` dispare en horario de servicio antes de que `k6-pedidos` esté funcionando, o lanzar la Demo 3 en un ensayo.

## Guion de la Demo 3 (observabilidad punta a punta)

| Paso | Acción | Qué se ve |
|---|---|---|
| 1 | Commit en `pollos-gitops/tienda/svc-cocina/` con `CHAOS_ERROR_RATE: "0.3"` y push | Argo CD sincroniza; el hash del ConfigMap cambia y los pods de `svc-cocina` se reinician |
| 2 | `kubectl create job --from=cronjob/k6-seguimiento demo3-k6 -n tienda` | Tráfico constante sobre `/pedido/:id` |
| 3 | Dashboard **Aplicación** | Sube el % de 5xx de `svc-cocina` por encima de la línea del 5 % |
| 4 | Loki: `{service="svc-cocina", level="error"}` → `trace_id` → Tempo | Traza `frontend → svc-cocina → postgres` con el span en error |
| 5 | Telegram | `🔥 [FIRING] Errores5xxAltos … Servicio: svc-cocina`, unos 5 a 6 min después de la inyección |
| 6 | `git revert` del commit de chaos y push | Unos minutos después llega `✅ [RESOLVED]` |

### Por qué tarda 5 a 6 minutos

`rate(...[5m])` necesita acumular errores y luego la alerta tiene `for: 5m`. Con `groupWait: 10s` el mensaje sale casi en cuanto la alerta pasa a firing. Conviene arrancar el paso 1 al inicio del pitch y explicar los dashboards mientras tanto.

### Plan B

Commit con `CRASH_ON_START: "true"` en `svc-lealtad`. Dispara `MicroservicioCaido` y `PodReiniciandose`.

**No** usar `kubectl scale --replicas=0`: Argo CD lo revierte con `selfHeal` y además rompe la regla de que todo cambio entra por Git.

## Prueba del HPA

```bash
kubectl create job --from=cronjob/k6-navegacion hpa-k6 -n tienda
```

En el dashboard **Aplicación**, fila Frontend: la CPU supera el 60 % del request y las réplicas suben de 2 hacia 5.

## Solución de problemas

| Síntoma | Causa probable | Qué revisar |
|---|---|---|
| `monitoring-config` en error en el primer sync | Los CRDs aún no existen | Se reintenta solo (hasta 10 veces, con backoff hasta 5 min) |
| Un servicio no aparece en `/targets` | El Service no tiene `app.kubernetes.io/name` o el puerto no se llama `http` | `kubectl get svc -n tienda --show-labels` y `-o yaml` |
| La alerta dispara pero no llega a Telegram | Falta el Secret `telegram-bot`, el `chatID` es incorrecto o el bot no está en el grupo | Logs del pod de Alertmanager |
| `NodoNotReady` no llega a Telegram | Falta `alertmanagerConfigMatcherStrategy.type: None` | `values/kube-prometheus-stack.yaml` |
| Logs sin etiqueta `level` | El servicio no escribe JSON o el campo tiene otro nombre | Logs crudos del pod |
| El enlace log → traza no aparece | El log no tiene `"trace_id":"..."` en el JSON | Instrumentación OTel del servicio |
| El enlace traza → logs no encuentra nada | `OTEL_SERVICE_NAME` distinto de la etiqueta `app.kubernetes.io/name` | ConfigMap del servicio |
| `SinPedidosEnHorario` dispara en horario | `k6-pedidos` falla o no hay pedidos | `kubectl logs job/<último k6-pedidos> -n tienda`; revisar `PUBLISHABLE_KEY` |
| Alloy en CrashLoop tras editar `values/alloy.yaml` | `{{ }}` sin escapar (Helm `tpl`) | `helm template` local antes del commit |

## Antes de cada commit en `monitoring/`

```bash
sh monitoring/prometheusrules/tests/run.sh   # si se tocaron alertas
kustomize build monitoring > /dev/null
kustomize build tienda/jobs/k6 > /dev/null
tienda/jobs/k6/sync-desde-app.sh --check     # si se tocó pedido.js
```
