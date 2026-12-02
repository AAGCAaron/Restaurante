# Documentación: Rol B (Plataforma / CD)

Documentación de lo que se construyó para el **Rol B** del proyecto Los Pollos
Hermanos: plataforma del clúster, base de datos, manifiestos de los
microservicios, secretos y despliegue continuo con Argo CD.

| Estado | Detalle |
|---|---|
| Rama | `feat/gitops-setup` |
| Alcance | Solo manifiestos y guías. **No se ha desplegado** en ningún clúster |
| Carpetas | `pollos-gitops/apps/` (salvo `monitoring/`), `infra/`, `tienda/` (salvo `jobs/k6/`), `sealed-secrets/` |
| Validación | Local, sin clúster (ver [04-validacion-y-pendientes.md](04-validacion-y-pendientes.md)) |
| Fecha | 2026-12-01 |

## Índice

| Documento | Contenido |
|---|---|
| [01-plataforma-y-argocd.md](01-plataforma-y-argocd.md) | NFS, metrics-server, Sealed Secrets, Tekton, Argo CD, app-of-apps, sync-waves, webhook y arranque del clúster |
| [02-datos-y-servicios.md](02-datos-y-servicios.md) | PostgreSQL, Redis, los 4 microservicios, worker, Jobs de Medusa, HPA e Ingress |
| [03-secretos-y-seguridad.md](03-secretos-y-seguridad.md) | Sealed Secrets, script de generación, endurecimiento de los pods |
| [04-validacion-y-pendientes.md](04-validacion-y-pendientes.md) | Qué se validó y cómo, decisiones, placeholders, contratos con Rol A y Rol C, riesgos |
| [05-demo2-y-operacion.md](05-demo2-y-operacion.md) | Guion de la Demo 2 (persistencia y self-heal), operación diaria y solución de problemas |

## Resumen en 30 segundos

```text
                      git push (pollos-gitops)
                               │  webhook → smee.io (canal 2) → gosmee
                               ▼
kubectl apply root.yaml ──► Argo CD ──► apps/ (App-of-Apps, una Application por componente)
                               │
     ┌─────────────────────────┼──────────────────────────────┐
     ▼                         ▼                              ▼
 Plataforma               namespace tienda                 Rol C
 nfs-client (NFS VM)      postgres-0 (PVC 5Gi) · redis     monitoring
 metrics-server           svc-tienda ×2 + worker ×1        (kube-prometheus-stack,
 sealed-secrets           svc-cocina ×2 · svc-lealtad ×1    Loki, Tempo, Alloy, k6)
 Tekton + Dashboard       frontend (HPA 2-5)
 Ingress argocd/tekton    Ingress pollos./admin.pollos.<IP>.nip.io
```

- **Un solo `kubectl apply` de la aplicación:** `apps/root.yaml`. Desde ahí todo
  entra por `git commit` + `git push`.
- **Postgres 16 sobre NFS** con PVC de 5 Gi, 1 base, 3 esquemas y 3 usuarios aislados.
- **4 microservicios** con réplicas, recursos y sondas según AGENTS.md; el
  frontend escala de 2 a 5 réplicas con HPA.
- **Ningún secreto en texto plano:** un script genera y cifra los secretos con
  `kubeseal` sin escribirlos en disco.
- **Tekton y Argo CD** instalados con versiones fijadas para Kubernetes 1.28.

## Qué se reutilizó de las VMs de clase

| De la clase | Cómo se usó aquí |
|---|---|
| `11-storageclass-nfs-csi` (csi-driver-nfs, `nfs-csi`) | **Reemplazado** por `nfs-subdir-external-provisioner` 4.0.18 con StorageClass `nfs-client`, como fija la propuesta. Se conservó la ruta del export `/srv/nfs/k8s-storage` |
| `12-statefulset` (Postgres 15, `bootcamp`) | Base del StatefulSet: `PGDATA` en subdirectorio y `volumeClaimTemplates`. Se subió a Postgres 16, PVC de 5 Gi, `fsGroup: 999`, initdb con 3 esquemas y **se eliminó la contraseña en texto plano** |
| `tekton-argocd/argocd-application.yaml` (`mi-tienda`) | **Reemplazado** por `apps/root.yaml` (App-of-Apps) y una Application por componente |

## Archivos, en una línea cada uno

```text
pollos-gitops/
├── README.md                           Arranque, waves, placeholders y contratos
├── .gitattributes                      Scripts .sh siempre con fin de línea LF
├── apps/
│   ├── root.yaml                       App-of-Apps (último kubectl apply manual)
│   ├── plataforma/                     nfs-provisioner, metrics-server, sealed-secrets-controller,
│   │                                   tekton, argocd-webhook, ingress-plataforma
│   └── tienda/                         postgres, redis, svc-tienda, svc-cocina, svc-lealtad,
│                                       frontend, tienda-ingress, secretos, secretos-tekton
├── infra/
│   ├── argocd/                         Instalación de Argo CD v2.14.21 + parches
│   ├── argocd-webhook/                 gosmee v0.32.1 → argocd-server/api/webhook
│   ├── tekton/                         Tekton Pipelines, Triggers y Dashboard (releases fijadas)
│   ├── ingress-plataforma/             Ingress de Argo CD y Tekton Dashboard
│   ├── nfs/README.md                   Export NFS y node_exporter 1.8 en la VM NFS
│   └── opcional/ingress-nginx.yaml     Solo si el clúster no tiene Ingress controller
├── tienda/
│   ├── postgres/                       StatefulSet, Service headless, initdb (3 esquemas)
│   ├── redis/                          Deployment + Service
│   ├── svc-tienda/                     server, worker, Service, Jobs migrate/seed
│   ├── svc-cocina/  svc-lealtad/       Deployment + Service + ConfigMap (caos)
│   ├── frontend/                       Deployment sin replicas + Service + HPA
│   └── ingress.yaml                    pollos.<IP>.nip.io y admin.pollos.<IP>.nip.io
└── sealed-secrets/
    ├── generar-secretos-tienda.sh      Genera y cifra los secretos de tienda
    ├── README.md                       Secretos por namespace y comandos kubeseal
    └── tienda/ monitoring/ tekton-pipelines/
```
