# loadtest: k6 y herramientas de observabilidad

| Carpeta / archivo | Para qué |
|---|---|
| `pedido.js` | Script de carga k6 (esta página) |
| [`contrato/verificar.mjs`](#verificador-de-contrato) | Revisa que un servicio cumpla el contrato de observabilidad |
| [`observabilidad-local/`](observabilidad-local/README.md) | Prometheus + Loki + Tempo + Alloy + Grafana en local, con los dashboards del clúster |

## Verificador de contrato

Para el Rol A: le pega a tu servicio corriendo en local y revisa lo que necesitan los ServiceMonitors, las alertas, los dashboards y la correlación log → traza. No requiere dependencias (Node 22).

```bash
# desde Proyecto/pollos-app
node loadtest/contrato/verificar.mjs svc-cocina
node loadtest/contrato/verificar.mjs svc-cocina --url http://localhost:3000 --logs svc-cocina.log
```

| Revisa | Detalle |
|---|---|
| Sondas | `/health` → 200 y rápido (sin BD); `/health?ready=1` → 200 con BD (+ Redis en `svc-tienda`). Frontend: `/api/health` |
| Métricas HTTP | `http_requests_total{service,method,route,status}` y el histograma `http_request_duration_seconds`; `service` = nombre del Service; `status` de 3 dígitos |
| Cardinalidad | Manda peticiones con un UUID y falla si aparece en `route` (debe ser el patrón, p. ej. `/comandas/:orderId`) |
| Negocio | `restaurante_pedidos_total`, `cocina_comandas_pendientes`, `cocina_tiempo_preparacion_seconds`, `lealtad_puntos_otorgados_total` con su tipo |
| Logs (`--logs`) | JSON con `level`, `service`, `msg`, `trace_id` (32 hex) y `span_id` |

Puertos por defecto: frontend `8000`, svc-tienda `9000`, svc-cocina `3001`, svc-lealtad `3002`. Sale con código `1` si algo obligatorio falla, así que también sirve en CI.

## k6

`pedido.js` es el **único** script de carga del proyecto. Su modo se elige con `MODE`:

| `MODE` | Qué hace | Dónde corre |
|---|---|---|
| `pedido` (default) | Menú → carrito → checkout en la Store API de Medusa (región MXN, "Para llevar", `pp_system_default`) | CronJob `k6-pedidos`, cada 2 min de 18:00 a 04:00 UTC |
| `seguimiento` | Crea 3 pedidos y consulta en bucle `/pedido/:id` del frontend (frontend → svc-cocina) | Job manual, Demo 3 |
| `navegacion` | Rampa de usuarios sobre las páginas del frontend | Job manual, prueba del HPA |

### Variables

| Variable | Default | Notas |
|---|---|---|
| `MEDUSA_URL` | `http://svc-tienda.tienda:9000` | |
| `FRONTEND_URL` | `http://frontend.tienda:8000` | |
| `PUBLISHABLE_KEY` | — | **Obligatoria** en `pedido` y `seguimiento`. La imprime el Job `medusa-seed` |
| `PEDIDO_PATH` | `/pedido/{id}` | Si el frontend usa prefijo de país: `/mx/pedido/{id}` |
| `PATHS` | `/,/store` | Rutas del frontend para `navegacion` |
| `VUS` / `DURATION` / `ITERATIONS` | `1` / `5m` / `3` | |
| `CONSULTAR_PEDIDO` | `false` | En `pedido`, consulta también `/pedido/:id` al terminar |
| `SLEEP` | `1` | Pausa entre iteraciones (s) |

### Uso local

```bash
k6 run -e PUBLISHABLE_KEY=pk_... -e MEDUSA_URL=http://localhost:9000 loadtest/pedido.js
k6 run -e MODE=navegacion -e FRONTEND_URL=http://localhost:8000 -e VUS=20 -e DURATION=2m loadtest/pedido.js
```

### En el clúster

Los CronJobs están en `pollos-gitops/tienda/jobs/k6/`, con una **copia** de este script. Kustomize no puede leer archivos de otro repo. Después de editar `pedido.js` aquí:

```bash
cd pollos-gitops/tienda/jobs/k6
./sync-desde-app.sh          # copia el script
./sync-desde-app.sh --check  # sale con código 1 si las copias difieren
```

Lanzar los Jobs manuales (se crean a partir de CronJobs suspendidos):

```bash
kubectl create job --from=cronjob/k6-seguimiento demo3-k6 -n tienda   # Demo 3
kubectl create job --from=cronjob/k6-navegacion  hpa-k6   -n tienda   # HPA
```
