# Los Pollos Hermanos — `pollos-app`

Restaurante de pollo en línea: menú → carrito → pedido → **"¿Dónde está mi
pedido?"**, con puntos de lealtad por cada compra. Cuatro microservicios en
Kubernetes con CI/CD y GitOps: **Tekton construye, Argo CD despliega**.

Este repositorio tiene el **código** (servicios, pruebas, `Containerfile`s,
pipelines de Tekton y k6). El estado del clúster vive en
[`pollos-gitops`](https://github.com/AAGCAaron/pollos-gitops), que es lo único
que lee Argo CD.

![Arquitectura](docs/arquitectura.png)

## Microservicios

| Servicio | Stack | Qué hace | Réplicas | Puerto |
|---|---|---|---|---|
| [`frontend`](frontend/) | Next.js 15 (Medusa Starter adaptado) | Tienda: menú, carrito, checkout y `/pedido/:id` | 2–5 (HPA, CPU 60 %) | 8000 |
| [`svc-tienda`](svc-tienda/) | Medusa 2.23.1, modo `server` | Catálogo, carrito, pedidos, Admin y `/metrics` | 2 | 9000 |
| `svc-tienda-worker` | Misma imagen, modo `worker` | Subscriber `order.placed` → cocina y lealtad (timeout 2 s, 3 reintentos) | 1 | — |
| [`svc-cocina`](svc-cocina/) | Node 22 + Fastify | Comandas: recibido → preparando → listo → entregado | 2 | 3000 |
| [`svc-lealtad`](svc-lealtad/) | Node 22 + Fastify | **Servicio distintivo:** 1 punto por cada $10 MXN | 1 | 3000 |

Datos: **PostgreSQL 16** (StatefulSet sobre NFS, PVC 5 Gi; 1 base, 3 esquemas
y 3 usuarios aislados) y **Redis 7.4** (event bus y caché de Medusa).

**Si cocina o lealtad se caen, la tienda sigue vendiendo:** el aviso es
asíncrono y nunca revierte un pedido confirmado.

## Cómo fluye un cambio

```text
git push (main, carpeta de un servicio)
  └─► GitHub webhook ─► smee.io ─► gosmee ─► Tekton EventListener (filtro CEL por carpeta)
        └─► build-servicio: clone ─► npm test ─► Kaniko ─► docker.io/agcaaron/pollos-<svc>:<SHA>
              └─► update-gitops: commit "ci(<svc>): <SHA>" en pollos-gitops
                    └─► webhook ─► smee.io (canal 2) ─► Argo CD ─► rolling update en el clúster
```

Ningún despliegue es manual: después de `apps/root.yaml` todo cambio entra por
`git push`. Las imágenes se etiquetan con el SHA del commit (nunca `:latest`).

## Versiones

| Componente | Versión |
|---|---|
| Kubernetes | 1.31.14 (kubeadm, 3 nodos; los componentes están fijados para ≥ 1.28) |
| Tekton Pipelines / Triggers / Dashboard | v0.62.9 / v0.29.2 / v0.51.0 |
| Argo CD | v2.14.21 |
| kube-prometheus-stack | 72.9.1 |
| Loki / Tempo / Alloy (charts) | 6.55.0 / 1.24.4 / 1.16.0 |
| Sealed Secrets | 2.22.0 (controller 0.41.2) |
| ingress-nginx | 4.11.8 |
| nfs-subdir-external-provisioner | 4.0.18 |
| metrics-server | 3.12.2 |
| Kaniko | v1.23.2 |
| gosmee | v0.26.0 (Tekton) / v0.32.1 (Argo CD) |
| PostgreSQL / Redis | 16 / 7.4 |
| Node.js / Medusa | 22 / 2.23.1 (exacto) |

## Desarrollo local

```bash
docker compose -f compose.dev.yaml up -d     # PostgreSQL 16 + Redis 7.4 con los 3 esquemas
cp .env.example <servicio>/.env              # deja solo el bloque del servicio
cd <servicio> && npm ci && npm test
```

Detalles en [`dev/README.md`](dev/README.md). Para probar `/health`, `/metrics`
y los logs contra el contrato: [`loadtest/contrato/`](loadtest/contrato/).
Observabilidad local (Prometheus, Loki, Tempo y Grafana):
[`loadtest/observabilidad-local/`](loadtest/observabilidad-local/README.md).

## Instalación del clúster

El clúster se entrega ya montado en 3 VMs de VirtualBox (`.ova`). Para
importarlo y arrancarlo:
[`docs/equipo/04-exportar-e-importar-vms.md`](docs/equipo/04-exportar-e-importar-vms.md).

Para montarlo desde cero (resumen; detalle en el
[README de `pollos-gitops`](https://github.com/AAGCAaron/pollos-gitops#readme)):

1. Preparar los nodos y el NFS en el master: `pollos-gitops/infra/cluster/`.
2. Instalar Argo CD v2.14.21:
   `kubectl apply -n argocd --server-side --force-conflicts -k infra/argocd`.
3. **Último `kubectl apply` manual:** `kubectl apply -f apps/root.yaml`.
   Argo CD instala el resto: plataforma, Tekton, tienda y monitoreo.
4. Cifrar los secretos con `kubeseal` (`sealed-secrets/generar-secretos-*.sh`).
5. Registrar los webhooks de GitHub en los dos canales de smee.io.

## URLs

Todas por el Ingress del worker 1 (`192.168.56.101`), con `nip.io`:

| Qué | URL |
|---|---|
| Tienda | http://pollos.192.168.56.101.nip.io |
| Admin de Medusa | http://admin.pollos.192.168.56.101.nip.io/app |
| Grafana | http://grafana.pollos.192.168.56.101.nip.io |
| Argo CD | http://argocd.pollos.192.168.56.101.nip.io |
| Tekton Dashboard | http://tekton.pollos.192.168.56.101.nip.io |

Cómo se usa cada una y de dónde salen las contraseñas (ninguna está en Git):
[`docs/equipo/01-manual-de-usuario.md`](docs/equipo/01-manual-de-usuario.md).

## Tiempos medidos

| Qué | Tiempo |
|---|---|
| Demo 1: commit del frontend → cambio visible (caché caliente) | ~10–11 min (build ~9 min + ~1 min de despliegue) |
| Build de `svc-tienda` en frío | ~45 min |
| Argo CD: commit en `pollos-gitops` → sincronizado | ~1 min |
| Demo 2a: `postgres-0` borrado → `Running` con los datos | ~7 s |
| Demo 2b: `scale --replicas=5` → Argo CD lo regresa a 1 | < 1 min |
| Demo 3: falla inyectada → alerta FIRING en Telegram | ~6 min (RESOLVED ~5 min después del revert) |
| HPA del frontend: 2 → 5 réplicas con k6 | sube en 2–3 min |

La meta de la propuesta para el build del frontend era < 2:30. El cuello de
botella es la red de las VMs (descarga de capas de Docker Hub), así que en la
presentación la Demo 1 se arranca al inicio y se muestra el resultado al final.

## Documentación

| Documento | Contenido |
|---|---|
| [`docs/PROPUESTA.md`](docs/PROPUESTA.md) | Propuesta técnica y decisiones |
| [`docs/equipo/`](docs/equipo/README.md) | Manual de usuario, manual técnico, acceso, VMs, herramientas y guion de demos |
| [`docs/rol-b/`](docs/rol-b/README.md) | Plataforma y CD: Argo CD, datos, servicios, secretos |
| [`docs/README.md`](docs/README.md) | Observabilidad: métricas, alertas, dashboards, logs, trazas y k6 |
| [`../../AGENTS.md`](../../AGENTS.md) | Contrato técnico del proyecto |
| [`docs/evidencias/`](docs/evidencias/) | Capturas de Argo CD, Tekton, Prometheus y Telegram |

## Roles

| Integrante | Frente | Responsabilidad |
|---|---|---|
| Alfonso Zendejas | Frontend y marca | Tienda en Next.js (menú, carrito, checkout y `/pedido/:id`), marca e imágenes del menú |
| David Sánchez | Backend y CI | Servicios de backend, pruebas, `Containerfile`s y pipeline de Tekton |
| Aldo Gutiérrez | Plataforma y observabilidad | Clúster, NFS, Postgres/Redis, Ingress, Sealed Secrets, Argo CD (App-of-Apps), HPA, Prometheus, Grafana, alertas a Telegram, Loki, Tempo, Alloy y k6 |
