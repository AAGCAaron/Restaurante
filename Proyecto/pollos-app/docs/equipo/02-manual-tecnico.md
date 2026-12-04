# Manual técnico

Estado real del clúster desplegado y cómo operarlo. El diseño y sus razones
están en [PROPUESTA.md](../PROPUESTA.md); aquí está lo que de verdad corre.

## Infraestructura

| VM (VirtualBox) | Hostname | IP host-only | RAM / vCPU | Papel |
|---|---|---|---|---|
| `Rocky-Linux-DevOps` | `k8s-master` | 192.168.56.102 | 3 GB / 2 | Control plane, servidor NFS y `kubectl` |
| `Rocky-Linux-DevOps-worker` | `k8s-worker1` | 192.168.56.101 | 5 GB / 3 | Cargas, Ingress (IP de `nip.io`) |
| `Rocky-Linux-DevOps-worker2` | `k8s-worker2` | 192.168.56.103 | 5 GB / 3 | Cargas, monitoreo |

- Rocky Linux 10.2, Kubernetes 1.31.14, containerd 2.4.2 y Flannel.
- Disco de 40 GB por VM (26 GB para la raíz).
- **Red:**
  - Adaptador 1 = NAT, para salir a internet.
  - Adaptador 2 = host-only `192.168.56.0/24`, sin DHCP. Las 3 VMs tienen IP
    fija en esta red.
- **NFS:** el master exporta `/srv/nfs/k8s-storage` a `192.168.56.0/24`. El
  provisioner `nfs-subdir-external-provisioner` crea ahí los PVC de la
  StorageClass `nfs-client`, que es la default.
- **Ingress:** `ingress-nginx` corre como DaemonSet con `hostPort` 80/443, así
  que responde en la IP de cualquier worker. `nip.io` usa la del worker1.
- **Acceso:** SSH como `root` con llave, y `kubectl` desde el master.

Cómo se armó: [infra/cluster/README.md](https://github.com/AAGCAaron/pollos-gitops/blob/main/infra/cluster/README.md).

## Namespaces

| Namespace | Qué corre |
|---|---|
| `tienda` | frontend (2, HPA 2–5), svc-tienda (2), svc-tienda-worker (1), svc-cocina (2), svc-lealtad (1), postgres-0, redis, Jobs de Medusa, CronJobs de k6 |
| `monitoring` | kube-prometheus-stack (Prometheus, Alertmanager, Grafana), Loki, Tempo, Alloy |
| `tekton-pipelines` | Tekton Pipelines, Triggers y Dashboard, EventListener, `gosmee-tekton` |
| `argocd` | Argo CD, `gosmee-argocd` |
| `ingress-nginx` | Controller del Ingress |
| `kube-system` | Sealed Secrets controller, NFS provisioner, metrics-server |

Versiones fijadas: [AGENTS.md §8](../../../../AGENTS.md).

## Flujo CI/CD

```
git push a main (pollos-app)
  └─ GitHub webhook → smee.io (canal 1) → gosmee-tekton → EventListener
       └─ Trigger con CEL (solo el servicio cuya carpeta cambió)
            └─ PipelineRun build-servicio: clone → test → Kaniko → update-gitops
                 └─ commit "ci(<svc>): <SHA>" en pollos-gitops
                      └─ webhook → smee.io (canal 2) → gosmee-argocd → Argo CD
                           └─ sync con sus sync-waves → pods nuevos
```

- **Pipeline:** [tekton/](../../tekton/) y [tekton/README.md](../../tekton/README.md).
- **Timeout del PipelineRun:** 1 h 30 min. Un build en frío de `svc-tienda`
  tarda unos 45 min.
- **Kaniko:** request de 1 GiB y límite de 3 GiB. El affinity assistant de
  Tekton pone todas las tareas en el nodo del PVC del workspace; con más
  request, el pod se queda `Pending` (`ExceededNodeResources`).
- **Build manual, sin webhook** (plan B si smee.io falla):
  `pipelinerun-manual.yaml` está en [tekton/](../../tekton/pipelinerun-manual.yaml);
  cópialo al master con `scp` o desde un clon del repo.
  ```bash
  # en el master, con el SHA completo del commit
  sed "s/REEMPLAZAR_SHA/<SHA>/; s/value: svc-cocina/value: <svc>/; s/generateName: manual-svc-cocina-/generateName: manual-<svc>-/" \
    pipelinerun-manual.yaml | kubectl create -f -
  ```
  Ojo: es `kubectl create`, no `apply`, porque `generateName` no funciona con
  `apply`.

## Datos

- **PostgreSQL 16:** una base `pollos` con 3 esquemas y 3 usuarios (`medusa`,
  `cocina`, `lealtad`); cada usuario solo tiene permisos sobre su esquema. PVC
  de 5 GiB.
- **Redis 7.4:** sin PVC. Es el bus de eventos, la caché y el motor de
  workflows de Medusa.
- **Jobs de Medusa:** son hooks de Argo CD, así que corren en cada sync de
  `svc-tienda`.
  - `medusa-migrate` corre en la wave 0.
  - `medusa-seed` corre en la wave 2. Es idempotente y deja la Publishable Key
    ligada solo al canal "Pollos Hermanos".

Consultas útiles:

```bash
kubectl -n tienda exec postgres-0 -- psql -U postgres -d pollos -tAc \
  "select (select count(*) from medusa.\"order\"), (select count(*) from cocina.comandas), (select count(*) from lealtad.puntos)"
```

## Observabilidad

| Señal | Ruta |
|---|---|
| Métricas | `/metrics` de cada servicio → ServiceMonitor → Prometheus |
| Logs | stdout en JSON → Alloy → Loki (etiquetas: `namespace`, `service`, `level`) |
| Trazas | OTLP → `alloy.monitoring:4318` → Tempo |
| Alertas | PrometheusRule (6 propias) → Alertmanager → Telegram |

Revisión rápida de los targets de Prometheus:

```bash
P=$(kubectl -n monitoring get pod -l app.kubernetes.io/name=prometheus -o name | head -1)
kubectl -n monitoring exec $P -c prometheus -- wget -qO- 'http://localhost:9090/api/v1/targets?state=active' | grep -o '"health":"[a-z]*"' | sort | uniq -c
```

Detalle: [01](../01-arquitectura-y-despliegue.md), [02](../02-metricas-alertas-dashboards.md),
[03](../03-logs-y-trazas.md).

## Operación diaria

Regla de oro: **después de `kubectl apply -f apps/root.yaml`, todo cambio entra
por Git**. Argo CD tiene `selfHeal`, así que cualquier cambio manual lo revierte.

| Quiero... | Cómo |
|---|---|
| Cambiar config, réplicas o caos | Commit en `pollos-gitops` (los ConfigMaps tienen sufijo hash, así que los pods se reinician solos) |
| Desplegar código nuevo | Merge a `main` en `pollos-app`; Tekton hace el resto |
| Ver por qué no sincroniza | Argo CD → App → *Sync status* / *Events* |
| Forzar que Argo CD lea Git | `kubectl -n argocd annotate application <app> argocd.argoproj.io/refresh=normal --overwrite` |
| Desatorar un sync que quedó con una revisión vieja | `kubectl -n argocd patch application <app> --type merge -p '{"status":{"operationState":{"phase":"Terminating"}}}'` |
| Cancelar un PipelineRun | `kubectl -n tekton-pipelines patch pipelinerun <pr> --type merge -p '{"spec":{"status":"Cancelled"}}'` |
| Ver logs de un servicio | `kubectl -n tienda logs deploy/<svc> --tail=50` |
| Ver memoria | `kubectl top nodes` y `kubectl top pods -A --sort-by=memory` |

Lo único que se hace a mano con `kubectl` son las pruebas de las demos
(`delete pod`, `scale` para el self-heal, `create job --from=cronjob`) y la
limpieza de PipelineRuns y Jobs viejos.

## Memoria y disco

Medido el 2026-12-03:

- **Memoria:**
  - Los workers tienen ~4.7 GiB asignables cada uno; el master está tapado
    con un taint y no recibe cargas.
  - Kaniko llegó a un pico de ~620 MiB con `svc-tienda` y ~855 MiB con el
    `frontend`.
  - Con la tienda y el monitoreo arriba, a un worker le queda ~1.2 GiB sin
    reservar. Por eso el request de Kaniko se bajó a 1 GiB.
- **Disco:**
  - Un build de `svc-tienda` llevó el disco de worker2 al 83%, y
    `DiscoArriba80` llegó a Telegram.
  - Al terminar el build y borrarse el pod, el disco regresó al 50%.

## Tiempos medidos

| Qué | Tiempo |
|---|---|
| Build `svc-tienda` en frío (Kaniko) | ~31 min (pipeline ~45 min) |
| Build `frontend` en frío | 25 min 29 s |
| Build `frontend` con caché (Demo 1) | 9 min 20 s |
| `postgres-0` recreado y Ready | 7 s |
| Detección de `Errores5xxAltos` | 5–6 min (por el `for: 5m` de la regla) |

## Problemas conocidos

| Problema | Estado |
|---|---|
| La Demo 1 tarda más de 2:30. El build caliente del frontend tarda 9:20: la caché de Kaniko está en Docker Hub y la red de las VMs es lenta para bajar capas. | Abierto. Para la demo, contarlo y tener el build listo |
| `svc-cocina` y `svc-lealtad` se caían al reiniciar `postgres-0` (pool de `pg` sin manejador de `error`; Service headless sin DNS mientras postgres no está Ready). | Corregido en el PR #23 de `Restaurante`. Validar con la Demo 2 |
| `svc-tienda` no se une a la traza del frontend: Medusa no lee el `traceparent` que le llega. Sus trazas existen, pero aparecen sueltas. | Abierto. No afecta a la Demo 3, que pasa por `svc-cocina` |
| Las llamadas del worker a cocina y lealtad no comparten traza con el checkout (el "span link" de AGENTS.md §6.1, semana 4). | Abierto, opcional |
| El CronJob `k6-pedidos` solo corre de 18:00 a 04:00 UTC (12:00 a 22:00 CDMX). Fuera de ese horario no hay pedidos nuevos. | Diseño: lanzar un Job a mano si hace falta |

Problemas ya resueltos (por si preguntan cómo depuramos):

- **Medusa no conectaba a PostgreSQL.** Activa SSL por su cuenta si la URL no
  es `localhost`. Se arregló con `?sslmode=disable` en `DATABASE_URL`.
- **No se podían crear carritos.** La Publishable Key estaba ligada a 2 sales
  channels. Ahora el seed la deja con uno solo.
- **El frontend no propagaba `traceparent`.** Fuera de Vercel, `@vercel/otel`
  solo lo propaga a `localhost`. Se arregló con `propagateContextUrls`.
- **El pipeline se cortaba en builds en frío.** El timeout era de 30 min y se
  subió a 1 h 30 min.
