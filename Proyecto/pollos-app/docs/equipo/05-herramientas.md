# Herramientas: qué hace cada una y dónde se ve

Cada herramienta del proyecto, en el orden en que la toca un pedido o un
commit. Para cada una: **qué hace**, **para qué la usamos** y **dónde se ve**.

Las URLs `*.nip.io` y las IPs `192.168.56.x` funcionan en la PC donde corren
las VMs y, desde fuera, con Tailscale ([03-acceso-remoto.md](03-acceso-remoto.md)).
Las contraseñas se leen del clúster: [01-manual-de-usuario.md](01-manual-de-usuario.md#contraseñas).

## Resumen: lo que tiene interfaz web

| Herramienta | Dónde entrar | Login |
|---|---|---|
| Tienda (frontend) | http://pollos.192.168.56.101.nip.io | No |
| Admin de Medusa | http://admin.pollos.192.168.56.101.nip.io/app | Usuario de Medusa |
| Argo CD | http://argocd.pollos.192.168.56.101.nip.io | `admin` |
| Tekton Dashboard | http://tekton.pollos.192.168.56.101.nip.io | No |
| Grafana (incluye Loki y Tempo) | http://grafana.pollos.192.168.56.101.nip.io | Secret `grafana-admin` |
| Prometheus | http://localhost:9090 con túnel SSH ([abajo](#interfaces-sin-ingress-túnel-ssh)) | No |
| Alertmanager | http://localhost:9093 con túnel SSH | No |
| Alloy | http://localhost:12345 con túnel SSH | No |
| GitHub | https://github.com/AAGCAaron/Restaurante y https://github.com/AAGCAaron/pollos-gitops | Cuenta de GitHub |
| Docker Hub | https://hub.docker.com/u/agcaaron (imágenes `pollos-*`) | Público para ver |
| smee.io | La URL del canal está en `infra/tekton/kustomization.yaml` y `infra/argocd-webhook/` de `pollos-gitops` | No |
| Telegram | Grupo del equipo (bot de alertas) | Ser miembro del grupo |
| Tailscale | https://login.tailscale.com/admin/machines | Cuenta de la tailnet |
| VirtualBox | App de escritorio en la PC de las VMs | — |

## Infraestructura

### VirtualBox
**Qué hace:** corre las 3 máquinas virtuales (master, worker1, worker2) en una
sola PC.
**Para qué:** es el "centro de datos" del proyecto.
**Dónde se ve:** la app *Oracle VirtualBox* en la PC de las VMs, o
`VBoxManage list runningvms`. Exportar e importar:
[04-exportar-e-importar-vms.md](04-exportar-e-importar-vms.md).

### Rocky Linux
**Qué hace:** es el sistema operativo de las 3 VMs (Rocky 10.2, compatible
con Red Hat).
**Dónde se ve:** `ssh root@192.168.56.102` (master).

### Kubernetes (kubeadm, containerd, Flannel)
**Qué hace:** orquesta los contenedores. Decide en qué nodo corre cada pod, los
reinicia si se caen, les da red y DNS, y reparte la carga.
- **kubeadm** instaló el clúster (versión 1.31.14).
- **containerd** es el motor que ejecuta los contenedores en cada nodo.
- **Flannel** es la red entre pods de nodos distintos.

**Dónde se ve:** no tiene interfaz web; se usa con `kubectl` desde el master.
Lo de Argo CD y Grafana es la forma gráfica de verlo.
```bash
kubectl get nodes
kubectl -n tienda get pods -o wide
```

### NFS + nfs-subdir-external-provisioner
**Qué hace:** el master comparte la carpeta `/srv/nfs/k8s-storage` por red. El
provisioner crea ahí una subcarpeta por cada volumen (PVC) que pide un pod.
**Para qué:** los datos de PostgreSQL, Prometheus, Grafana, Loki y Tempo
sobreviven aunque el pod se borre o se mueva de nodo. Es lo que prueba la
Demo 2a.
**Dónde se ve:** `kubectl get pvc -A` y, en el master, `ls /srv/nfs/k8s-storage`.

### ingress-nginx + nip.io
**Qué hace:** ingress-nginx es la puerta de entrada HTTP del clúster: según el
nombre (`pollos.`, `grafana.`, `argocd.`...) manda la petición al servicio
correcto. **nip.io** es un DNS público que convierte
`cualquiercosa.192.168.56.101.nip.io` en `192.168.56.101`, así que no hay que
editar el archivo `hosts`.
**Dónde se ve:** `kubectl get ingress -A`.

### Tailscale
**Qué hace:** VPN. El master anuncia la red `192.168.56.0/24` (subnet router),
y quien esté en la tailnet entra a las VMs como si estuviera en esa PC.
**Para qué:** operar y presentar desde la facultad.
**Dónde se ve:** https://login.tailscale.com/admin/machines y, en el master,
`tailscale status`.

## La aplicación

### Next.js (frontend)
**Qué hace:** la tienda que ve el cliente: menú, carrito, checkout y
"¿Dónde está mi pedido?".
**Dónde se ve:** http://pollos.192.168.56.101.nip.io

### Medusa 2.23.1 (svc-tienda y svc-tienda-worker)
**Qué hace:** el backend de comercio: catálogo, carritos, pedidos, regiones,
envíos y el panel de administración. El *worker* usa la misma imagen y
procesa eventos en segundo plano (avisa a cocina y lealtad de cada pedido).
**Dónde se ve:** http://admin.pollos.192.168.56.101.nip.io/app (hay que crear
un usuario: [01-manual-de-usuario.md](01-manual-de-usuario.md#contraseñas)).

### Fastify (svc-cocina y svc-lealtad)
**Qué hace:** dos microservicios chicos en Node.js. `svc-cocina` lleva el
estado de cada comanda (recibido → preparando → listo → entregado);
`svc-lealtad` suma puntos (1 por cada $10).
**Dónde se ve:** en la página `/mx/pedido/<id>` de la tienda, y en el dashboard
"Negocio" de Grafana.

### PostgreSQL 16
**Qué hace:** la base de datos. Una sola base `pollos` con 3 esquemas
(`medusa`, `cocina`, `lealtad`), cada uno con su usuario.
**Dónde se ve:** sin interfaz web:
```bash
kubectl -n tienda exec -it postgres-0 -- psql -U postgres -d pollos
```

### Redis 7.4
**Qué hace:** memoria compartida de Medusa: bus de eventos (`order.placed`),
caché, sesiones y candados. Permite tener 2 réplicas de `svc-tienda`.
**Dónde se ve:** sin interfaz; `kubectl -n tienda exec -it deploy/redis -- redis-cli`.

## CI: construir (Tekton)

### GitHub
**Qué hace:** guarda los dos repos y avisa (webhook) cada vez que hay un push.
- `Restaurante`: el código. Un push a `main` dispara un build.
- `pollos-gitops`: el estado deseado del clúster. Lo lee Argo CD.

**Dónde se ve:** https://github.com/AAGCAaron/Restaurante (pestaña *Settings →
Webhooks* para ver las entregas) y https://github.com/AAGCAaron/pollos-gitops
(los commits `ci(<servicio>): <SHA>` los hace Tekton).

### smee.io + gosmee
**Qué hace:** GitHub no puede llegar a una red privada como la de las VMs.
GitHub manda el webhook a un canal público de **smee.io**, y **gosmee** (un pod
dentro del clúster) lo lee de ahí y lo entrega adentro. Hay dos canales: uno
para Tekton y otro para Argo CD.
**Dónde se ve:** abriendo la URL del canal en el navegador (está en
`infra/tekton/kustomization.yaml` de `pollos-gitops`) se ven los eventos en
vivo. En el clúster: `kubectl -n tekton-pipelines logs deploy/gosmee-tekton`.

### Tekton Pipelines + Triggers
**Qué hace:** el CI. **Triggers** recibe el webhook y, con un filtro CEL,
decide qué servicio cambió. **Pipelines** corre el pipeline `build-servicio`:
`clone → test → build-push → update-gitops`.
**Dónde se ve:** http://tekton.pollos.192.168.56.101.nip.io → *PipelineRuns*.
Ahí se ven los logs de cada paso en vivo. Por consola:
`kubectl -n tekton-pipelines get pipelinerun`.

### Kaniko
**Qué hace:** construye la imagen del contenedor dentro de un pod, sin Docker
y sin privilegios, y la sube a Docker Hub. Usa una caché de capas en Docker
Hub (`pollos-cache`).
**Dónde se ve:** en Tekton Dashboard, paso `build-push` del PipelineRun.

### Docker Hub
**Qué hace:** el registro donde quedan las imágenes. Cada imagen lleva como
tag el SHA del commit (nunca `latest`).
**Dónde se ve:** https://hub.docker.com/u/agcaaron → `pollos-frontend`,
`pollos-svc-tienda`, `pollos-svc-cocina`, `pollos-svc-lealtad`.

## CD: desplegar (Argo CD)

### Argo CD
**Qué hace:** el CD con GitOps. Compara lo que dice `pollos-gitops` con lo que
hay en el clúster y, si no coinciden, aplica Git. Lo hace al recibir el
webhook y, además, cada 60 s.
- **App-of-Apps:** una App `root` crea todas las demás.
- **Sync-waves:** respeta el orden (secretos → base de datos → migración →
  backend → resto).
- **Self-heal:** si alguien cambia algo a mano, lo regresa a lo que dice Git
  (Demo 2b).

**Dónde se ve:** http://argocd.pollos.192.168.56.101.nip.io (usuario `admin`).
Cada cuadro es una App; verde = *Synced/Healthy*. Al entrar a una App se ve el
árbol de recursos y el historial de syncs. Por consola:
`kubectl -n argocd get applications`.

### Kustomize
**Qué hace:** arma los manifiestos de cada servicio. Su `configMapGenerator`
le pone un sufijo hash al ConfigMap; cuando cambia una variable (por ejemplo
`CHAOS_ERROR_RATE`), cambia el nombre y los pods se reinician solos.
**Dónde se ve:** los `kustomization.yaml` de `pollos-gitops/tienda/<servicio>/`.
Tekton cambia ahí el `newTag` de la imagen.

### Helm
**Qué hace:** instala software de terceros empaquetado en *charts*: el stack
de monitoreo, Loki, Tempo, Alloy, Sealed Secrets, ingress-nginx y
metrics-server. Argo CD lo usa por dentro con versiones fijas.
**Dónde se ve:** en Argo CD, las Apps de esos componentes.

### Sealed Secrets
**Qué hace:** permite guardar secretos en Git. Se cifran con la llave pública
del controller (`kubeseal`) y solo el clúster puede descifrarlos. En Git solo
hay `SealedSecret`, nunca contraseñas en claro.
**Dónde se ve:** sin interfaz. `kubectl get sealedsecrets -A`; los archivos
están en `pollos-gitops/sealed-secrets/`.
**Importante:** la llave privada vive dentro del clúster (y en un respaldo).
Si se reinstala el clúster sin ella, hay que volver a cifrar todos los secretos.

### metrics-server + HPA
**Qué hace:** metrics-server mide CPU y memoria de cada pod. El **HPA**
(Horizontal Pod Autoscaler) usa esa medida para subir el frontend de 2 a 5
réplicas cuando pasa del 60% de CPU.
**Dónde se ve:** `kubectl -n tienda get hpa frontend -w` y `kubectl top pods -A`.

## Observabilidad

### Prometheus
**Qué hace:** cada 30 s lee el `/metrics` de cada servicio y de los nodos, y
guarda las series de tiempo. Evalúa las 6 reglas de alerta.
**Dónde se ve:** casi siempre desde Grafana. La interfaz propia (pestañas
*Targets*, *Alerts*, *Graph*) se abre con el túnel SSH de abajo.

### ServiceMonitor
**Qué hace:** le dice a Prometheus qué servicios leer y en qué ruta. Hay uno
por servicio.
**Dónde se ve:** Prometheus → *Status → Targets* (todos deben estar `UP`).

### Alertmanager
**Qué hace:** recibe las alertas de Prometheus, las agrupa y las manda a
Telegram, con aviso de RESOLVED cuando se arreglan.
**Dónde se ve:** túnel SSH al puerto 9093, o directamente en Telegram.

### Telegram (bot)
**Qué hace:** el canal de alertas: 🔥 FIRING y ✅ RESOLVED, con severidad,
namespace, servicio y detalle.
**Dónde se ve:** el grupo del equipo.

### Grafana
**Qué hace:** la pantalla de todo: dashboards de métricas, búsqueda de logs
(Loki) y de trazas (Tempo), y el salto entre ellos.
**Dónde se ve:** http://grafana.pollos.192.168.56.101.nip.io
- *Dashboards* → buscar "Pollos Hermanos": Infraestructura, Aplicación y
  Negocio.
- *Explore* → elegir **Loki** (logs) o **Tempo** (trazas).

### Loki
**Qué hace:** guarda los logs de todos los pods. Solo indexa `namespace`,
`service` y `level`; el `trace_id` va dentro del JSON.
**Dónde se ve:** Grafana → Explore → Loki:
`{service="svc-cocina", level="error"}`.

### Tempo
**Qué hace:** guarda las trazas: el recorrido de una petición por los
servicios (frontend → svc-cocina → PostgreSQL), con cuánto tardó cada paso.
**Dónde se ve:** Grafana → Explore → Tempo, o el enlace del `trace_id` en un
log de Loki.

### OpenTelemetry
**Qué hace:** la librería dentro de cada servicio que genera las trazas y las
manda por OTLP. En el frontend es `@vercel/otel`; en cocina y lealtad,
`@opentelemetry/sdk-node`.
**Dónde se ve:** su resultado está en Tempo.

### Grafana Alloy
**Qué hace:** el recolector. Corre en cada nodo, lee los logs de los pods y
los manda a Loki, y recibe las trazas OTLP y las manda a Tempo.
**Dónde se ve:** túnel SSH al puerto 12345 (muestra su grafo de componentes).

### k6
**Qué hace:** simula clientes: abre el menú, arma un carrito y hace un pedido.
- `k6-pedidos`: CronJob cada 2 min de 12:00 a 22:00 (hora CDMX), para que
  siempre haya datos.
- `k6-seguimiento` (Demo 3) y `k6-navegacion` (HPA): suspendidos, se lanzan a
  mano.

**Dónde se ve:** `kubectl -n tienda get cronjob,job` y el dashboard "Negocio".

## Interfaces sin Ingress: túnel SSH

Prometheus, Alertmanager y Alloy no tienen URL propia (no hacía falta exponerlos).
Para abrirlos, desde tu PC (con Tailscale si estás fuera):

```bash
# Prometheus → http://localhost:9090
ssh -L 9090:localhost:9090 root@192.168.56.102 \
  kubectl -n monitoring port-forward svc/kube-prometheus-stack-prometheus 9090:9090

# Alertmanager → http://localhost:9093
ssh -L 9093:localhost:9093 root@192.168.56.102 \
  kubectl -n monitoring port-forward svc/kube-prometheus-stack-alertmanager 9093:9093

# Alloy → http://localhost:12345
ssh -L 12345:localhost:12345 root@192.168.56.102 \
  kubectl -n monitoring port-forward svc/alloy 12345:12345
```

Deja la terminal abierta mientras lo usas; `Ctrl+C` lo cierra.
