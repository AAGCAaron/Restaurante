# 01 · Plataforma y Argo CD

## Componentes de plataforma

Todos, salvo Argo CD, los instala **Argo CD** desde `apps/plataforma/`. Las
versiones son las fijadas en AGENTS.md §8 para Kubernetes 1.28.

| Componente | Application | Origen | Versión | Namespace | Notas |
|---|---|---|---|---|---|
| NFS provisioner | `nfs-provisioner` | Helm `nfs-subdir-external-provisioner` | 4.0.18 | `kube-system` | Crea la StorageClass **`nfs-client`** (default). `archiveOnDelete: true`. Ruta del export `/srv/nfs/k8s-storage` |
| metrics-server | `metrics-server` | Helm | 3.12.2 (app 0.7.2) | `kube-system` | Requerido por el HPA. `--kubelet-insecure-tls` por los certificados del clúster de clase |
| Sealed Secrets | `sealed-secrets-controller` | Helm | 2.22.0 (controller 0.41.2) | `kube-system` | `fullnameOverride: sealed-secrets-controller` para usar `kubeseal` sin parámetros extra |
| Tekton | `tekton` | Releases oficiales (`infra/tekton/`) | Pipelines v0.62.9, Triggers v0.29.2, Dashboard v0.49.0 | `tekton-pipelines` | Dashboard `release-full` para poder relanzar PipelineRuns desde la UI. `ignoreDifferences` en los `caBundle` de los webhooks |
| Webhook de Argo CD | `argocd-webhook` | `infra/argocd-webhook/` | gosmee v0.32.1 | `argocd` | GitHub → smee.io (canal 2) → `argocd-server/api/webhook` |
| Ingress de plataforma | `ingress-plataforma` | `infra/ingress-plataforma/` | — | `argocd`, `tekton-pipelines` | `argocd.pollos.<IP>.nip.io`, `tekton.pollos.<IP>.nip.io` |
| ingress-nginx (opcional) | — | `infra/opcional/` | 4.11.8 (controller 1.11.8) | `ingress-nginx` | Solo si el clúster no tiene Ingress controller. DaemonSet con `hostPort` 80/443 y ServiceMonitor |
| Argo CD | — (arranque manual) | `infra/argocd/` | v2.14.21 | `argocd` | `timeout.reconciliation: 60s`, `server.insecure: "true"` |

**Tekton: quién hace qué.** El Rol B instala la plataforma Tekton (CRDs,
controladores, interceptores y Dashboard). El Rol A escribe en
`pollos-app/tekton/` las Tasks, el Pipeline `build-servicio`, los Triggers CEL,
el EventListener `pollos-listener` y el gosmee de Tekton (canal 1 de smee.io).

## App-of-Apps

`apps/root.yaml` es una Application que lee **recursivamente** la carpeta `apps/`
(contrato con el Rol C: `directory.recurse: true`) y crea una Application por
archivo. Se excluye a sí misma (`exclude: root.yaml`).

Todas las Applications del Rol B usan:

```yaml
syncPolicy:
  automated: { prune: true, selfHeal: true }
  syncOptions: [CreateNamespace=true, ServerSideApply=true]
  retry: { limit: 10, backoff: { duration: 15s, factor: 2, maxDuration: 5m } }
```

- `prune`: lo que se borra de Git se borra del clúster.
- `selfHeal`: un cambio manual (como `kubectl scale`) se revierte solo.
- `ServerSideApply`: obligatorio por el tamaño de los CRDs (Tekton, kube-prometheus-stack).
- `retry`: si una dependencia todavía no está lista, Argo CD reintenta.

## Sync-waves

Hay dos niveles de orden:

**1. Entre Applications** (anotación en cada archivo de `apps/`):

| Wave | Applications |
|---|---|
| -5 | `nfs-provisioner`, `metrics-server`, `sealed-secrets-controller` |
| -4 | `tekton`, `argocd-webhook`, `ingress-plataforma` |
| -3 | `kube-prometheus-stack`, `loki`, `tempo` (Rol C) |
| -2 | `secretos`, `secretos-tekton`, `alloy` (Rol C) |
| -1 | `postgres`, `redis`, `monitoring-config` (Rol C) |
| 1 | `svc-tienda` |
| 2 | `svc-cocina`, `svc-lealtad`, `frontend`, `tienda-ingress` |
| 3 | `loadtest-k6` (Rol C) |

**2. Dentro de una Application** (anotación en cada recurso). Ejemplo, `svc-tienda`:

| Wave | Recurso |
|---|---|
| -2 | ConfigMap `svc-tienda-config-<hash>` |
| 0 | Job `medusa-migrate` (hook `Sync`) |
| 1 | Deployments `svc-tienda` y `svc-tienda-worker`, Service |
| 2 | Job `medusa-seed` (hook `Sync`) |

Dentro de una Application, Argo CD **sí espera** a que cada wave quede sana
antes de seguir. Entre Applications solo ordena la creación (ver la decisión
siguiente).

### Decisión: sin regla de salud para Applications

Argo CD permite agregar en `argocd-cm` una regla de salud
(`resource.customizations.health.argoproj.io_Application`) para que `root`
espere a que cada wave de Applications quede `Healthy`. **No se agregó** porque
bloquearía el arranque:

- Grafana (wave -3) espera el secret `grafana-admin`, que llega en la wave -2.
- Un Ingress sin IP publicada se queda `Progressing`.
- `svc-tienda` no sana hasta que Tekton publique su primera imagen.

Sin la regla, las waves ordenan la creación y cada Application se recupera sola
con `retry` mientras sus dependencias arrancan.

## Detección rápida de cambios (Demo 1)

Por defecto Argo CD revisa Git cada 3 minutos; la Demo 1 debe durar menos de 4.

1. **Webhook** (principal): repo `pollos-gitops` → smee.io (canal 2) → gosmee
   (`infra/argocd-webhook/`) → `http://argocd-server.argocd.svc.cluster.local/api/webhook`.
2. **Respaldo**: `timeout.reconciliation: 60s` en `argocd-cm` (`infra/argocd/argocd-cm.yaml`).

Para activarlo:

1. Crear un canal en <https://smee.io/new> (distinto al de Tekton).
2. Ponerlo en `SMEE_URL` de `infra/argocd-webhook/kustomization.yaml`
   (`REEMPLAZAR_CANAL_ARGOCD`), commit + push.
3. GitHub → repo `pollos-gitops` → *Settings → Webhooks → Add webhook*:
   Payload URL = URL del canal, `application/json`, solo evento `push`.

## Arranque del clúster (una sola vez)

```bash
# 0. 3 nodos Ready
kubectl get nodes -o wide

# 1. VM NFS: export + node_exporter (infra/nfs/README.md)
#    Si existe otra StorageClass default (p. ej. nfs-csi), quitarle la marca:
kubectl annotate storageclass nfs-csi storageclass.kubernetes.io/is-default-class-

# 2. Sin Ingress controller ("kubectl get ingressclass" vacío):
#    mover infra/opcional/ingress-nginx.yaml a apps/plataforma/ y hacer push.

# 3. Argo CD v2.14.21
kubectl create namespace argocd
kubectl apply -n argocd --server-side --force-conflicts -k infra/argocd
kubectl -n argocd rollout status deploy/argocd-server
kubectl -n argocd get secret argocd-initial-admin-secret \
  -o jsonpath='{.data.password}' | base64 -d; echo     # contraseña inicial de admin

# 4. App-of-Apps: ÚLTIMO kubectl apply manual
kubectl apply -f apps/root.yaml

# 5. Con sealed-secrets-controller arriba: cifrar los secretos y subirlos
./sealed-secrets/generar-secretos-tienda.sh
git add sealed-secrets && git commit -m "feat(gitops): sealed secrets de tienda" && git push

# 6. Webhooks de smee.io (canal 1 Tekton = Rol A, canal 2 Argo CD = Rol B)
```

> `--server-side` en el paso 3 evita el error `metadata.annotations: Too long`
> de los CRDs de Argo CD.

## Repositorio `pollos-gitops`

Hoy la carpeta vive dentro del repo `Restaurante` (`Proyecto/pollos-gitops/`).
Argo CD necesita que `apps/`, `infra/`, `tienda/`, `monitoring/` y
`sealed-secrets/` estén en la **raíz** de un repo propio. Todas las rutas de las
Applications ya están escritas así (`path: tienda/frontend`), de modo que basta:

1. Crear el repo `pollos-gitops` en GitHub.
2. Copiar el contenido de `Proyecto/pollos-gitops/` a su raíz.
3. Reemplazar `REEMPLAZAR_ORG` en `apps/**/*.yaml` (Rol B y Rol C).
