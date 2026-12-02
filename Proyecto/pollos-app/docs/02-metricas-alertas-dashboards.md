# 02 · Métricas, alertas y dashboards

## Qué se recolecta

| Fuente | Recurso | Ruta / puerto | Intervalo |
|---|---|---|---|
| `frontend` | `servicemonitors/frontend.yaml` | `/api/metrics`, puerto `http` | 30s |
| `svc-tienda` | `servicemonitors/svc-tienda.yaml` | `/metrics`, puerto `http` | 30s |
| `svc-cocina` | `servicemonitors/svc-cocina.yaml` | `/metrics`, puerto `http` | 30s |
| `svc-lealtad` | `servicemonitors/svc-lealtad.yaml` | `/metrics`, puerto `http` | 30s |
| VM NFS | `scrapeconfig-nfs.yaml` (ScrapeConfig v1alpha1) | `REEMPLAZAR_IP_NFS:9100` | por defecto |
| Nodos y pods | node-exporter y kube-state-metrics del chart | — | por defecto |

Los ServiceMonitors viven en `monitoring` y buscan en el namespace `tienda` los Services con la etiqueta `app.kubernetes.io/name: <servicio>`. Cada uno elimina la etiqueta `exported_service`, que aparece cuando la app ya emite su propia etiqueta `service`.

El ScrapeConfig del NFS reescribe `instance` a `nfs-server`, así las alertas y los dashboards muestran un nombre legible en vez de la IP.

## Las 6 alertas (`prometheusrules/alertas-pollos.yaml`)

| Alerta | Condición | `for` | Severidad | `namespace` / `service` |
|---|---|---|---|---|
| `MicroservicioCaido` | `up == 0` en alguno de los 4 servicios, **o** `absent(up{service="<svc>"})` (4 reglas, una por servicio) | 1m | critical | `tienda` / servicio |
| `PodReiniciandose` | `increase(kube_pod_container_status_restarts_total{namespace="tienda"}[10m]) > 3` | 0m | warning | `tienda` / contenedor |
| `NodoNotReady` | `kube_node_status_condition{condition="Ready",status="true"} == 0` | 2m | critical | `infra` / nodo |
| `DiscoArriba80` | Uso de disco > 80 % en nodos y VM NFS | 5m | warning | `infra` / instancia |
| `Errores5xxAltos` | % de respuestas 5xx > 5 % por servicio (solo `namespace="tienda"`) | 5m | critical | `tienda` / servicio |
| `SinPedidosEnHorario` | `restaurante_pedidos_total` sin aumento en 10 min, entre 18:00 y 04:00 UTC | 10m | warning | `tienda` / `svc-tienda` |

Son 10 reglas en total (`MicroservicioCaido` tiene 5).

### Detalles que no son obvios

- **`absent()`**: si un Deployment se queda sin pods, el target desaparece y `up == 0` nunca se evalúa. Las reglas `absent()` cubren ese punto ciego. Cada una lleva su etiqueta `service` explícita, porque `absent()` no hereda etiquetas con regex.
- **Alertas de nodo y disco**: no tienen namespace propio. Se les asigna `namespace: infra` y `service: <nodo/instancia>` para que el mensaje de Telegram siempre salga completo.
- **`DiscoArriba80`** excluye, además de `tmpfs|overlay`, los sistemas `squashfs`, `nfs.*` y `fuse.*`, y los montajes `/run.*` y `/var/lib/kubelet/.*`. Si no, el mismo disco del NFS alertaría una vez por cada nodo que lo monta.
- **`SinPedidosEnHorario`**: `hour()` está en UTC (12:00–22:00 CDMX = 18:00–04:00 UTC). El `or vector(0)` hace que la alerta también dispare si la serie no existe.
- **Etiqueta `equipo: pollos`** en todas: es la que usa la ruta de Telegram para filtrar.

### Pruebas unitarias (`prometheusrules/tests/`)

`alertas-pollos.test.yaml` simula series de tiempo para cada falla y verifica cuándo dispara la alerta, con qué etiquetas y con qué texto:

| Caso | Qué se comprueba |
|---|---|
| `svc-cocina` con `up = 0` | No dispara a los 30 s; dispara a los 2 min |
| `svc-lealtad` sin targets | Dispara la regla `absent()` con `service: svc-lealtad` |
| `CRASH_ON_START` en `svc-lealtad` | 10 reinicios en 10 min → `PodReiniciandose` |
| `worker2` NotReady | Dispara a los 3 min con `namespace: infra` |
| Disco del NFS al 90 % | Dispara; el montaje NFS visto desde `worker1` **no** dispara |
| `CHAOS_ERROR_RATE=0.3` en `svc-cocina` | 30 % de 5xx → `Errores5xxAltos` solo para `svc-cocina`, no para `svc-lealtad` |
| Sin pedidos a las 00:00 UTC | Dispara a los 25 min; a las 10:00 UTC (fuera de horario) no |
| Con pedidos entrando | No dispara |

Se ejecutan con:

```bash
sh pollos-gitops/monitoring/prometheusrules/tests/run.sh   # en Windows: PYTHON=python
```

El script extrae `spec.groups` del PrometheusRule y corre `promtool check rules` y `promtool test rules`.

## Telegram (`alertmanagerconfig/telegram.yaml`)

| Campo | Valor |
|---|---|
| Ruta | Solo alertas con `equipo=pollos`, agrupadas por `alertname, namespace, service` |
| Tiempos | `groupWait: 10s`, `groupInterval: 1m`, `repeatInterval: 1h` |
| Token | Secret `telegram-bot`, key `token` (desde SealedSecret) |
| Chat | ID del grupo de Telegram "Los pollos hermanos" (ya configurado y probado con `sendMessage`) |
| Formato | `parseMode: HTML`, `sendResolved: true` |

Mensaje que llega al grupo:

```text
🔥 [FIRING] Errores5xxAltos
Severidad: critical
Namespace: tienda
Servicio: svc-cocina
Detalle: 30% de respuestas 5xx en 5 min
```

Cuando se resuelve, llega el mismo mensaje con `✅ [RESOLVED]`.

## Dashboards (`dashboards/*.json`)

Se cargan en Grafana dentro de la carpeta **Los Pollos Hermanos**. Fueron generados con un script y luego verificados: las 47 expresiones PromQL son válidas.

### Infraestructura (`uid: pollos-infra`, 18 paneles)

- **Clúster:** nodos Ready, targets DOWN, pods Running en `tienda`, PVCs Bound, estado del servidor NFS, alertas activas del equipo.
- **Nodos y servidor NFS:** CPU y memoria por nodo, uso de disco con el umbral de `DiscoArriba80`, red del NFS, uso de PVCs.
- **Pods de `tienda`:** CPU, memoria (working set), reinicios en 10 min con el umbral de `PodReiniciandose`, tabla de alertas en curso.

### Aplicación (`uid: pollos-app`, 21 paneles, variable `$servicio`)

- **Disponibilidad:** targets UP, peticiones/s, % 5xx y latencia p95.
- **Tráfico y errores:** peticiones/s y % 5xx por servicio (con el umbral de 5 %), latencia p95, respuestas por código, top 10 rutas por tráfico y por 5xx.
- **Frontend:** peticiones vía Ingress, réplicas del HPA, CPU contra el request (objetivo 60 %).
- **Runtime Node.js:** memoria residente y event loop lag p99.
- **Logs de error:** panel de Loki con `{service=~"$servicio", level="error"}`.

Es el dashboard principal de la Demo 3.

### Negocio (`uid: pollos-negocio`, 16 paneles)

- **Ventas:** pedidos/min (`max(rate(restaurante_pedidos_total[5m])) * 60`), pedidos en 24 h, totales, éxito del checkout, indicador de horario de servicio, puntos otorgados en 24 h, y pedidos en 10 min con el umbral de `SinPedidosEnHorario`.
- **Cocina:** comandas pendientes y tiempo de preparación (p50/p95).
- **Lealtad:** puntos por minuto y promedio de puntos por pedido.

`restaurante_pedidos_total` se agrega con `max()` porque las 2 réplicas de `svc-tienda` reportan el mismo total leído de la base de datos.
