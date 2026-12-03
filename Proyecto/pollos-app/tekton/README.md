# CI con Tekton (Rol A)

Un `git push` a `main` construye la imagen del servicio que cambió y escribe
el tag nuevo en `pollos-gitops`. De ahí en adelante es trabajo de Argo CD.

```
GitHub push ─► smee.io ─► gosmee ─► EventListener ─► PipelineRun
                                                        │
                        clone ─► test ─► build-push ─► update-gitops
                                           (Kaniko)      (commit a
                                                        pollos-gitops)
```

**El Rol B instala Tekton** (Pipelines `v0.62.9`, Triggers `v0.29.2`,
Dashboard `v0.51.0`) desde `pollos-gitops/infra/tekton/`. Lo de esta carpeta
son las Tasks, el Pipeline y los Triggers.

## Archivos

| Archivo | Qué define |
|---|---|
| `00-rbac.yaml` | ServiceAccount `pollos-ci` y sus permisos |
| `01-task-git-clone.yaml` | Clona el SHA exacto que disparó el webhook |
| `02-task-test.yaml` | `npm ci && npm test` en la carpeta del servicio |
| `03-task-build-push.yaml` | Kaniko `v1.23.2` con caché en Docker Hub |
| `04-task-update-gitops.yaml` | `kustomize edit set image` + commit a `pollos-gitops` |
| `05-pipeline-build-servicio.yaml` | El pipeline único parametrizado |
| `06-triggers.yaml` | TriggerBinding, TriggerTemplate y EventListener con los 4 filtros CEL |
| `07-gosmee.yaml` | Túnel smee.io → EventListener |
| `pipelinerun-manual.yaml` | Lanzar un build a mano (plan B de la demo) |

## Instalar

No se aplica a mano: la Application `tekton-ci` de `pollos-gitops`
(`apps/plataforma/tekton-ci.yaml`) despliega esta carpeta desde `main`, sin
`pipelinerun-manual.yaml`. Un cambio aquí llega al clúster al fusionarlo.

```bash
kubectl get pipeline,task -n tekton-pipelines
kubectl get eventlistener -n tekton-pipelines   # READY=True
```

Antes hay que reemplazar dos marcadores:

| Marcador | Dónde | Qué poner |
|---|---|---|
| `REEMPLAZAR_DOCKERHUB_USER` | `06-triggers.yaml` | El usuario de Docker Hub del equipo |
| `REEMPLAZAR_CANAL_TEKTON` | `07-gosmee.yaml` | La URL del canal de smee.io |

Y deben existir los tres Secrets, que crea el Rol B como SealedSecrets en
`pollos-gitops/sealed-secrets/tekton-pipelines/`:

| Secret | Clave | Para qué |
|---|---|---|
| `dockerhub-config` | `.dockerconfigjson` | Kaniko empuja la imagen |
| `github-gitops-token` | `token` | PAT *fine-grained* con escritura **solo** en `pollos-gitops` |
| `github-webhook-secret` | `secretToken` | El interceptor valida la firma de GitHub |

## Probar sin webhook

```bash
sed -i "s/REEMPLAZAR_SHA/$(git rev-parse HEAD)/; s/REEMPLAZAR_DOCKERHUB_USER/tuusuario/" \
  pipelinerun-manual.yaml
kubectl create -f pipelinerun-manual.yaml      # create, NO apply
tkn pipelinerun logs -f -n tekton-pipelines
```

## Decisiones que no son obvias

- **Un Pipeline parametrizado, no cuatro.** Los pasos son idénticos y lo único
  que cambia es la carpeta; cuatro copias se desincronizan a la primera
  corrección.
- **Se clona el SHA, no `main`.** Entre el push y el arranque del pipeline
  puede entrar otro commit, y la imagen quedaría etiquetada con un SHA que no
  corresponde a lo que se construyó.
- **`test` corre antes de `build-push`.** Construir y subir una imagen que no
  pasa sus pruebas solo ensucia Docker Hub y el historial de GitOps.
- **El filtro CEL mira las carpetas del commit**, así que tocar el frontend no
  reconstruye los cuatro servicios.
- **`generateName` en el TriggerTemplate, `kubectl create` en el manual.** Un
  nombre fijo falla en el segundo push, y `kubectl apply` no admite
  `generateName` (`cannot use generate name with apply`).
- **El workspace no declara `storageClassName`**: toma la default. Por eso no
  puede haber dos StorageClass marcadas como default en el clúster, o el PVC
  del workspace deja de ser predecible.
- **`update-gitops` hace `git pull --rebase` antes del push.** Con cuatro
  servicios construyendo en paralelo, dos pipelines se pelean por `main`.
- **El token va en la URL del `git clone`**, no en `.git/config`: así no queda
  escrito dentro del workspace que comparten las tasks.
- **Son dos repositorios por esto mismo:** si Tekton commiteara en el repo de
  la aplicación, su propio push dispararía el webhook otra vez y el pipeline
  se llamaría a sí mismo para siempre.

## Validación hecha

Los nueve archivos pasan `kubectl apply --dry-run=server` contra los CRD
reales de Tekton Pipelines `v0.62.9` y Triggers `v0.29.2`
(`pipelinerun-manual.yaml` con `kubectl create`, por el `generateName`).
