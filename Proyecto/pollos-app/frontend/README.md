# frontend

Storefront de Los Pollos Hermanos: Medusa Next.js Starter adaptado a la marca
y, sobre todo, a correr en Kubernetes con **una sola imagen para cualquier
entorno**.

## Correr en local

```bash
docker compose -f ../compose.dev.yaml up -d     # PostgreSQL y Redis
# en otra terminal: svc-tienda en :9000 y svc-cocina en :3001
npm install

MEDUSA_BACKEND_URL=http://localhost:9000 \
MEDUSA_PUBLISHABLE_KEY=pk_...                 `# la imprime el seed de svc-tienda` \
COCINA_URL=http://localhost:3001 \
OTEL_SERVICE_NAME=frontend \
npm run dev                                   # http://localhost:8000
```

```bash
npm test                                          # Vitest
npm run lint
node ../loadtest/contrato/verificar.mjs frontend  # verificador del contrato
```

## Rutas propias

| Ruta | Para qué |
|---|---|
| `/[countryCode]/pedido/[orderId]` | "¿Dónde está mi pedido?": consulta `GET $COCINA_URL/comandas/:orderId` |
| `/api/health` | Liveness y readiness |
| `/api/metrics` | Métricas por defecto de Node para Prometheus |

El resto es el storefront del starter: menú, carrito y checkout contra
`svc-tienda`.

## Variables de entorno (todas en runtime)

| Variable | Valor en el clúster |
|---|---|
| `MEDUSA_BACKEND_URL` | `http://svc-tienda:9000` |
| `MEDUSA_PUBLISHABLE_KEY` | La que imprime el Job `medusa-seed` |
| `COCINA_URL` | `http://svc-cocina:3000` |
| `BASE_URL`, `HOSTNAME`, `PORT` | Del ConfigMap / Containerfile |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME` | Del ConfigMap |

## Cambios respecto al starter oficial

1. **Nada de `NEXT_PUBLIC_`.** Next hornea esas variables en el bundle durante
   el build y Kaniko construye una sola imagen para cualquier clúster.
   `src/lib/config.ts` y `src/middleware.ts` leen `MEDUSA_PUBLISHABLE_KEY` y
   `MEDUSA_BACKEND_URL` en runtime (el SDK solo se usa desde el servidor), y
   dejan la variante `NEXT_PUBLIC_` como respaldo para desarrollo local.
2. **`check-env-variables.js` ya no exige nada.** Tal cual venía, el build
   fallaba en el pipeline por no encontrar la clave publicable.
3. **`force-dynamic` en producto, categoría y colección**, y
   `generateStaticParams` desactivado: Kaniko construye sin backend vivo y
   esas páginas lo consultaban en build time.
4. **`output: "standalone"`** y `HOSTNAME=0.0.0.0` en el `Containerfile`: por
   defecto el servidor de Next escucha en localhost y el pod quedaría
   inalcanzable desde el Service.
5. **`images.unoptimized`**: el optimizador de Next escribe caché en disco y
   el pod corre con `readOnlyRootFilesystem`.
6. **`src/instrumentation.ts`** (dentro de `src/`, porque el proyecto usa esa
   carpeta; en la raíz Next lo ignora) con `@vercel/otel`, más un logger pino
   que emite JSON con `trace_id` y `span_id`.
7. **Marca**: hero, textos y metadatos de Los Pollos Hermanos, `lang="es-MX"`.

## Pendiente

- **Las imágenes del menú.** `public/images/menu/` solo tiene el README con la
  convención de nombres; faltan los 24 archivos. Sin ellos la tienda funciona
  pero se ve sin fotos.
- El Deployment **no debe fijar `spec.replicas`** (lo gobierna el HPA):
  eso vive en `pollos-gitops/tienda/frontend/` y ya está así.
