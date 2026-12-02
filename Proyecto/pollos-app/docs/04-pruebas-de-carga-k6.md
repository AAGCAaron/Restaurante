# 04 · Pruebas de carga con k6

## El script (`pollos-app/loadtest/pedido.js`)

Es el **único** script de carga del proyecto. Se elige el modo con la variable `MODE`:

| `MODE` | Qué hace | Para qué |
|---|---|---|
| `pedido` (default) | Recorre el flujo completo de compra en la Store API de Medusa v2 | Generar pedidos reales en horario de servicio |
| `seguimiento` | Crea 3 pedidos y consulta en bucle `/pedido/:id` del frontend (frontend → svc-cocina) | Demo 3: genera el tráfico donde aparecen los 5xx |
| `navegacion` | Rampa de usuarios sobre las páginas del frontend | Prueba del HPA del frontend |

### Flujo del modo `pedido`

```text
GET  /store/regions                    → región MXN
GET  /store/products                   → el menú (en setup se cargan las variantes una vez)
POST /store/carts                      → crea el carrito
POST /store/carts/:id/line-items       → agrega de 1 a 3 platillos al azar
POST /store/carts/:id                  → email + dirección (country_code mx)
GET  /store/shipping-options           → "Para llevar"
POST /store/carts/:id/shipping-methods
POST /store/payment-collections
POST /store/payment-collections/:id/payment-sessions   → pp_system_default
POST /store/carts/:id/complete         → pedido creado
```

Cada petición lleva la cabecera `x-publishable-api-key` y un tag `name` con el patrón de ruta (`/store/carts/:id`), para que las métricas de k6 no exploten en cardinalidad.

### Métricas y umbrales

- Contadores propios: `pollos_pedidos_creados` y `pollos_pedidos_fallidos`.
- `thresholds` por modo:
  - `pedido`: más del 95 % de checks correctos y menos del 5 % de peticiones fallidas.
  - `seguimiento`: solo p95 < 5 s. **No tiene umbral de fallas** a propósito: durante la Demo 3 se esperan 5xx.
  - `navegacion`: menos del 5 % de peticiones fallidas.

### Variables

| Variable | Default | Notas |
|---|---|---|
| `MEDUSA_URL` | `http://svc-tienda.tienda:9000` | |
| `FRONTEND_URL` | `http://frontend.tienda:8000` | |
| `PUBLISHABLE_KEY` | — | **Obligatoria** en `pedido` y `seguimiento`. La imprime el Job `medusa-seed` |
| `PEDIDO_PATH` | `/pedido/{id}` | Usar `/mx/pedido/{id}` si el frontend tiene prefijo de país |
| `PATHS` | `/,/store` | Rutas para `navegacion` |
| `VUS` / `DURATION` / `ITERATIONS` | `1` / `5m` / `3` | |
| `PEDIDOS_SETUP` | `3` | Pedidos que crea `seguimiento` antes de consultar |
| `CONSULTAR_PEDIDO` | `false` | En `pedido`, consulta también `/pedido/:id` al final |
| `SLEEP` | `1` | Pausa entre iteraciones (s) |

Si falta `PUBLISHABLE_KEY` o `MODE` no es válido, el script termina con un error claro antes de mandar tráfico.

## En el clúster (`pollos-gitops/tienda/jobs/k6/`)

| CronJob | Estado | Horario / carga | Deadline |
|---|---|---|---|
| `k6-pedidos` | **Activo** | `*/2 18-23,0-3 * * *` UTC: 3 pedidos cada 2 min, de 12:00 a 22:00 CDMX | 110 s |
| `k6-seguimiento` | Suspendido | 5 VUs durante 15 min | 1200 s |
| `k6-navegacion` | Suspendido | 50 VUs durante 5 min | 900 s |

`k6-pedidos` alimenta `restaurante_pedidos_total`, cocina y lealtad, y evita que `SinPedidosEnHorario` dispare sin motivo.

Los dos suspendidos se lanzan a mano, creando un Job a partir del CronJob. Esto no contradice la regla de "no `kubectl apply`": no se cambia ningún recurso que gestione Argo CD.

```bash
kubectl create job --from=cronjob/k6-seguimiento demo3-k6 -n tienda   # Demo 3
kubectl create job --from=cronjob/k6-navegacion  hpa-k6   -n tienda   # HPA
```

Todos corren con `timeZone: Etc/UTC`, usuario no root (12345), `readOnlyRootFilesystem`, sin capabilities y con `concurrencyPolicy: Forbid`.

### Configuración

`kustomization.yaml` genera dos ConfigMaps **con sufijo hash**:

- `k6-script`: el archivo `pedido.js`.
- `k6-config`: `MEDUSA_URL`, `FRONTEND_URL`, `PEDIDO_PATH`, `PATHS`, `SHIPPING_OPTION` y `PUBLISHABLE_KEY`.

La publishable key **no es secreta** (el navegador la recibe), por eso va en un ConfigMap. Debe coincidir con `MEDUSA_PUBLISHABLE_KEY` del frontend.

### Por qué hay una copia del script

Kustomize no puede leer archivos de otro repositorio, así que `tienda/jobs/k6/pedido.js` es una copia del script de `pollos-app/loadtest/`. Después de editar el original:

```bash
cd pollos-gitops/tienda/jobs/k6
./sync-desde-app.sh          # copia el script
./sync-desde-app.sh --check  # sale con código 1 si las copias difieren
```

## Uso local

```bash
k6 run -e PUBLISHABLE_KEY=pk_... -e MEDUSA_URL=http://localhost:9000 loadtest/pedido.js
k6 run -e MODE=navegacion -e FRONTEND_URL=http://localhost:8000 -e VUS=20 -e DURATION=2m loadtest/pedido.js
```

En Git Bash de Windows, usar `MSYS_NO_PATHCONV=1`. Si no, MSYS convierte `PATHS=/` en una ruta de Windows y el modo `navegacion` falla en la mitad de las peticiones.
