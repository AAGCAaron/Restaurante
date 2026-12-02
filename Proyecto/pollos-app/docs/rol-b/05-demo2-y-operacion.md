# 05 · Demo 2 y operación

## Guion de la Demo 2 (Rol B)

**Antes de empezar:** Argo CD con todas las Applications `Synced` / `Healthy`,
un pedido hecho en la tienda y las pestañas abiertas: Admin de Medusa
(`admin.pollos.<IP>.nip.io`), Argo CD (`argocd.pollos.<IP>.nip.io`) y una terminal.

### Demo 2a · Persistencia de la base de datos

```bash
kubectl get pvc -n tienda                     # data-postgres-0  Bound  5Gi  nfs-client
kubectl delete pod postgres-0 -n tienda
kubectl get pod postgres-0 -n tienda -w       # vuelve a Running con el MISMO PVC
```

Mostrar que el pedido sigue en el Admin de Medusa y en `psql`:

```bash
kubectl exec -it postgres-0 -n tienda -- psql -U postgres -d pollos \
  -c 'SELECT id, display_id, created_at FROM medusa."order" ORDER BY created_at DESC LIMIT 5;'
```

Qué se ve: el pod se recrea en segundos y conserva los datos porque el volumen
vive en el servidor NFS, no en el nodo.

### Demo 2b · Self-heal de Argo CD

```bash
kubectl scale deploy/svc-lealtad --replicas=5 -n tienda
kubectl get deploy svc-lealtad -n tienda -w   # 5 -> 1
```

Qué se ve: Argo CD marca `svc-lealtad` como `OutOfSync` y en segundos lo
regresa a 1 réplica, porque el estado deseado en Git dice `replicas: 1`.

> Se usa `svc-lealtad` y no `frontend` porque el frontend no define réplicas
> (las controla el HPA).

## Operación diaria (todo por Git)

| Quiero… | Hago… |
|---|---|
| Cambiar una variable de un servicio | Editar `configMapGenerator` en `tienda/<servicio>/kustomization.yaml`, commit + push. El hash cambia y los pods se reinician solos |
| Inyectar la falla de la Demo 3 | `CHAOS_ERROR_RATE=0.3` en `tienda/svc-cocina/kustomization.yaml`, commit + push. Para revertir: `git revert` |
| Plan B de la Demo 3 | `CRASH_ON_START=true` en `tienda/svc-lealtad/kustomization.yaml` |
| Cambiar réplicas | Editar `replicas` del Deployment (no aplica al frontend: usar el HPA) |
| Desplegar una imagen nueva | Lo hace Tekton (`kustomize edit set image` + commit `ci(<servicio>): <SHA>`) |
| Agregar un secreto | Crear el Secret con `--dry-run=client -o yaml \| kubeseal`, guardarlo en `sealed-secrets/<namespace>/`, commit + push |

**Nunca** `kubectl apply`, `kubectl edit` ni `kubectl scale` para cambios
permanentes: Argo CD (`selfHeal`) los revierte.

## Verificación rápida

```bash
kubectl get applications -n argocd                  # todas Synced / Healthy
kubectl get pvc -A                                  # todos Bound
kubectl get deploy,sts,svc,hpa,ingress -n tienda
kubectl get storageclass                            # solo nfs-client (default)
kubectl top nodes                                   # metrics-server funciona
kubectl get pods -n tekton-pipelines                # Tekton + Dashboard + gosmee de Tekton
```

## Solución de problemas

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| PVC en `Pending` | No hay StorageClass default o el provisioner no llega al NFS | `kubectl get sc`; revisar `REEMPLAZAR_IP_NFS` y el export (`showmount -e <IP>`) |
| `postgres-0` en `CrashLoopBackOff` con error de permisos | Falta `no_root_squash` en el export | Corregir `/etc/exports.d/k8s.exports` y `exportfs -rav` |
| Pods de servicios `CreateContainerConfigError` | No existen los Secrets | Correr `generar-secretos-tienda.sh` y hacer push |
| `ImagePullBackOff` con tag `REEMPLAZAR_SHA` | Tekton aún no ha construido ese servicio | Esperado hasta el primer build del Rol A |
| `medusa-migrate` falla con `permission denied for schema public` | Medusa no usa `DATABASE_SCHEMA` | Rol A: `databaseSchema: process.env.DATABASE_SCHEMA` en `medusa-config` |
| Pods de servicios: `container has runAsNonRoot and image will run as root` | La imagen no usa usuario no root | Rol A: `USER node` (UID 1000) en el `Containerfile` |
| Argo CD tarda en ver commits | El webhook no llega | Revisar `kubectl logs -n argocd deploy/gosmee-argocd` y el webhook en GitHub; el respaldo es 60 s |
| Ingress sin respuesta | No hay Ingress controller o la IP no coincide | `kubectl get ingressclass`; usar `infra/opcional/ingress-nginx.yaml` |
| Application `tekton` `OutOfSync` en bucle | Los webhooks de Tekton reescriben su configuración | Revisar `ignoreDifferences` en `apps/plataforma/tekton.yaml` |
