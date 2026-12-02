# loadtest: k6

`pedido.js` es el **único** script de carga del proyecto. Su modo se elige con `MODE`:

| `MODE` | Qué hace | Dónde corre |
|---|---|---|
| `pedido` (default) | Menú → carrito → checkout en la Store API de Medusa (región MXN, "Para llevar", `pp_system_default`) | CronJob `k6-pedidos`, cada 2 min de 18:00 a 04:00 UTC |
| `seguimiento` | Crea 3 pedidos y consulta en bucle `/pedido/:id` del frontend (frontend → svc-cocina) | Job manual, Demo 3 |
| `navegacion` | Rampa de usuarios sobre las páginas del frontend | Job manual, prueba del HPA |

## Variables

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

## Uso local

```bash
k6 run -e PUBLISHABLE_KEY=pk_... -e MEDUSA_URL=http://localhost:9000 loadtest/pedido.js
k6 run -e MODE=navegacion -e FRONTEND_URL=http://localhost:8000 -e VUS=20 -e DURATION=2m loadtest/pedido.js
```

## En el clúster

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
