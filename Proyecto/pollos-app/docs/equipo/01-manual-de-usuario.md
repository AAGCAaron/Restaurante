# Manual de usuario

Cómo usar lo que está desplegado. Todas las URLs funcionan en la PC donde
corren las VMs y, desde fuera, a través de Tailscale
([03-acceso-remoto.md](03-acceso-remoto.md)).

## URLs

Todas entran por el Ingress del worker1 (`192.168.56.101`, puerto 80). `nip.io`
convierte el nombre en esa IP, así que no hay que tocar el archivo `hosts`.

| Qué | URL | Acceso |
|---|---|---|
| Tienda | http://pollos.192.168.56.101.nip.io | Público; redirige a `/mx/store` |
| Admin de Medusa | http://admin.pollos.192.168.56.101.nip.io/app | Usuario de Medusa (ver abajo) |
| Grafana | http://grafana.pollos.192.168.56.101.nip.io | Secret `grafana-admin` |
| Argo CD | http://argocd.pollos.192.168.56.101.nip.io | Usuario `admin` |
| Tekton Dashboard | http://tekton.pollos.192.168.56.101.nip.io | Sin login |

### Contraseñas

Ninguna contraseña está escrita en Git. Se leen del clúster cuando hacen falta,
desde el master (`ssh root@192.168.56.102`):

```bash
# Argo CD (usuario admin)
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d; echo

# Grafana (usuario y contraseña)
kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-user}' | base64 -d; echo
kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d; echo
```

El admin de Medusa no trae ningún usuario. Para crear uno, cada quien escribe
su propio correo y contraseña:

```bash
kubectl -n tienda exec -it deploy/svc-tienda -- npx medusa user -e <correo> -p '<contraseña>'
```

## Tienda (recorrido del cliente)

1. **Menú:** en `/mx/store` aparecen 24 platillos en 4 categorías (Entradas,
   Platos fuertes, Bebidas y Postres), con precios en MXN.
2. **Carrito:** se agregan platillos desde la página de cada producto.
3. **Checkout:** dirección de México, envío "Para llevar" ($0) o
   "A domicilio" ($35) y pago manual (no hay pasarela real).
4. **¿Dónde está mi pedido?:** `/mx/pedido/<id-del-pedido>` muestra el estado
   que reporta `svc-cocina`: recibido → preparando → listo → entregado.
5. Los puntos de lealtad (1 por cada $10) los registra `svc-lealtad` en segundo
   plano.

Para encontrar un ID de pedido real, que crea k6 cada 2 minutos en horario de
servicio:

```bash
kubectl -n tienda exec postgres-0 -- psql -U postgres -d pollos -tAc \
  "select order_id, estado from cocina.comandas order by creada_en desc limit 5"
```

## Grafana

Hay 3 dashboards propios (búscalos por "Pollos Hermanos"):

| Dashboard | Qué muestra |
|---|---|
| Pollos Hermanos — Infraestructura | Nodos, disco (incluido el NFS del master), pods y reinicios |
| Pollos Hermanos — Aplicación | Peticiones, latencia y 5xx por servicio (variable `$servicio`) |
| Pollos Hermanos — Negocio | Pedidos por minuto, comandas pendientes, tiempo de preparación y puntos |

**Explore → Loki:** `{service="svc-cocina", level="error"}`. Junto a cada log
con `trace_id` aparece un enlace a Tempo.
**Explore → Tempo:** se busca por servicio, o se abre la traza desde Loki.

El detalle de cada panel está en
[02-metricas-alertas-dashboards.md](../02-metricas-alertas-dashboards.md).

## Argo CD

- La App `root` agrupa todas las demás (App-of-Apps). Todas deben estar
  **Synced / Healthy**.
- Para ver un cambio de Git aplicado sin esperar los 60 s, entra a la App y
  dale **Refresh**.
- **No** se edita nada desde la UI ni con `kubectl apply`: todo cambio es un
  commit en `pollos-gitops`.

## Tekton Dashboard

- **PipelineRuns** muestra un build por cada push a `main` que toca la carpeta
  de un servicio.
- Las etapas son `clone → test → build-push (Kaniko) → update-gitops`.
- Al terminar, en `pollos-gitops` aparece un commit `ci(<servicio>): <SHA>`.

## Telegram

Las alertas llegan al grupo del equipo con 🔥 FIRING y ✅ RESOLVED, e incluyen
severidad, namespace, servicio y detalle. Avisos normales que no son fallas:

- `MicroservicioCaido` del frontend o de otro servicio durante un despliegue,
  mientras se cambian los pods viejos por los nuevos. Se resuelve sola.
- `DiscoArriba80` en un worker durante un build de Kaniko. Se resuelve al
  terminar el build.

## Demos

Paso a paso, tiempos y orden sugerido:
[06-como-correr-las-demos.md](06-como-correr-las-demos.md).
