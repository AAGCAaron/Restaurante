# Desglose del Proyecto y Estructura de Carpetas

Este documento explica qué contiene cada carpeta dentro de `Proyecto/` y **por qué está organizada así** para cumplir con la arquitectura GitOps y el trabajo en paralelo de los 3 desarrolladores.

---

## 1. ¿Por qué se divide en DOS repositorios?

La regla central del proyecto es: **Tekton construye, Argo CD despliega**.

- **`pollos-app/` (Código fuente + CI):** aquí vive el código de los microservicios, pruebas, `Containerfile`s y los pipelines de Tekton. Cuando un desarrollador hace `git push`, Tekton compila la imagen, la sube a Docker Hub con el tag del commit (`:<SHA>`) y **actualiza el tag en `pollos-gitops`**.
- **`pollos-gitops/` (Manifiestos Kubernetes + CD):** es **lo único que lee Argo CD**. Aquí viven los Deployments, Services, StatefulSet, Ingress, ConfigMaps, Sealed Secrets y observabilidad.

**¿Por qué no juntar todo en un solo repo?**
1. **Evita bucles infinitos:** si Tekton hiciera commit al mismo repo de la app, dispararía otro webhook de Tekton en ciclo infinito.
2. **Seguridad y control:** el código de aplicación y los manifiestos de producción tienen historiales y permisos separados.
3. **Requisito de rúbrica:** el proyecto final pide explícitamente dos repositorios en GitHub (`equipoN-app` y `equipoN-gitops`).

---

## 2. Desglose de `pollos-app/`

```text
pollos-app/
├── frontend/
│   └── public/images/menu/   # Imágenes locales del menú (no depender de internet en la demo)
├── svc-tienda/               # Medusa.js v2 (catálogo, carrito, pedidos, admin, subscriber, /metrics)
├── svc-cocina/               # Microservicio Fastify: cola de comandas (/comandas, /health, /metrics)
├── svc-lealtad/              # Microservicio Fastify: puntos por compra (/puntos, /health, /metrics)
├── tekton/                   # Tasks, Pipeline, Triggers CEL, EventListener y gosmee
├── loadtest/                 # Script k6 para tráfico simulado y prueba de carga HPA
└── docs/
    ├── PROPUESTA.md          # Propuesta técnica completa (arquitectura, versiones, guion de demos)
    ├── ESTRUCTURA_PROYECTO.md# Este documento
    ├── proyecto-final-devops-2026.html # Enunciado y rúbrica oficial
    └── evidencias/           # Capturas de Argo CD, PipelineRun, Prometheus y Telegram
```

**Archivos reutilizados aquí:**
- En `tekton/` se copiaron como base las plantillas de `kubernetes/tekton-argocd/` (`task-git-clone.yaml`, `task-build-push.yaml`, `pipeline-build-deploy.yaml`, `pipelinerun-demo.yaml`).

---

## 3. Desglose de `pollos-gitops/`

```text
pollos-gitops/
├── apps/                     # Applications de Argo CD (patrón app-of-apps: root.yaml)
├── infra/
│   └── nfs/                  # StorageClass NFS y provisioner (base copiada de 11-storageclass-nfs-csi)
├── tienda/
│   ├── postgres/             # StatefulSet + PVC de PostgreSQL (base copiada de 12-statefulset)
│   ├── redis/                # Deployment de Redis (event bus y caché de Medusa)
│   ├── svc-tienda/           # Deployment, Service, ConfigMap de Medusa (server + worker)
│   ├── svc-cocina/           # Deployment, Service, ConfigMap de cocina
│   ├── svc-lealtad/          # Deployment, Service, ConfigMap de lealtad
│   ├── frontend/             # Deployment, Service, HPA, ConfigMap del storefront
│   └── jobs/                 # Jobs idempotentes (medusa-migrate, medusa-seed, k6)
├── monitoring/
│   ├── base-referencia/      # Reutilizado de monitoreo-Limpio (datasources Prometheus+Loki+Tempo, Loki, Tempo, dashboard Tekton/Argo)
│   ├── servicemonitors/      # Un ServiceMonitor por microservicio + ScrapeConfig del NFS
│   ├── prometheusrules/      # Las 6 reglas de alerta
│   ├── alertmanagerconfig/   # Configuración del bot de Telegram
│   ├── dashboards/           # 3 dashboards JSON (infraestructura, aplicación, negocio)
│   └── values/               # Values de Helm para kube-prometheus-stack, Loki, Tempo y Alloy
└── sealed-secrets/           # Secretos cifrados (seguros para subir a Git)
```

---

## 4. Cómo se dividen estas carpetas los 3 desarrolladores

Para trabajar en paralelo sin conflictos de Git ni pisarse archivos:

1. **Integrante 1 (Backend Medusa + CI):** trabaja en `pollos-app/svc-tienda/`, `pollos-app/tekton/` y `compose.dev.yaml`.
2. **Integrante 2 (Frontend):** trabaja exclusivamente en `pollos-app/frontend/`.
3. **Integrante 3 (Fastify + Plataforma/Observabilidad):** trabaja en `pollos-app/svc-cocina/`, `pollos-app/svc-lealtad/`, `pollos-app/loadtest/` y adapta los manifiestos de `pollos-gitops/`.
