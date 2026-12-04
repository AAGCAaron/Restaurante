# Los Pollos Hermanos — Proyecto Final DevOps 2026

Restaurante de pollo en línea desplegado en Kubernetes con CI/CD y GitOps:
**Tekton construye, Argo CD despliega**.

El proyecto vive en dos repositorios:

| Repositorio | Contenido |
|---|---|
| **Este repo** (`Restaurante`) | Código de los microservicios en `Proyecto/pollos-app/` (frontend, svc-tienda, svc-cocina, svc-lealtad), pipelines de Tekton, scripts de k6 y documentación |
| [`pollos-gitops`](https://github.com/AAGCAaron/pollos-gitops) | Estado deseado que lee Argo CD: Applications, plataforma, tienda, monitoreo y Sealed Secrets |

## Guía para el profesor

Esta es una ruta corta para revisar el proyecto. Cada enlace lleva directo al documento o a la carpeta.

**Repositorio GitOps:** <https://github.com/AAGCAaron/pollos-gitops>. Ya se entregó también en Classroom; aquí queda el enlace por si acaso.

### 1. Para empezar (5 min)

| Qué | Dónde |
|---|---|
| Resumen del proyecto, arquitectura, versiones, URLs y tiempos medidos | [README de `pollos-app`](Proyecto/pollos-app/README.md) |
| Diagrama de arquitectura | [`arquitectura.png`](Proyecto/pollos-app/docs/arquitectura.png) |
| Presentación | [`presentacion.pdf`](Proyecto/pollos-app/docs/presentacion.pdf) |
| Propuesta técnica y decisiones tomadas | [`PROPUESTA.md`](Proyecto/pollos-app/docs/PROPUESTA.md) |

### 2. Evidencias de que funciona

| Qué | Dónde |
|---|---|
| Verificación del clúster (3 nodos Ready, 24 Applications Synced/Healthy, PVC Bound, demos medidas) | [`verificacion-2026-12-04.md`](Proyecto/pollos-app/docs/evidencias/verificacion-2026-12-04.md) |
| Salida completa de `kubectl` | [`cluster-estado.txt`](Proyecto/pollos-app/docs/evidencias/cluster-estado.txt) |
| Capturas: targets de Prometheus UP, PipelineRun de Tekton, Argo CD, Telegram y los 3 dashboards de Grafana | [`evidencias/capturas/`](Proyecto/pollos-app/docs/evidencias/capturas/) |

### 3. Por rol

| Rol | Código / manifiestos | Documentación |
|---|---|---|
| **A · Desarrollo / CI** | [`frontend`](Proyecto/pollos-app/frontend/), [`svc-tienda`](Proyecto/pollos-app/svc-tienda/), [`svc-cocina`](Proyecto/pollos-app/svc-cocina/), [`svc-lealtad`](Proyecto/pollos-app/svc-lealtad/), [pipeline de Tekton](Proyecto/pollos-app/tekton/) | [README de Tekton](Proyecto/pollos-app/tekton/README.md) |
| **B · Plataforma / CD** | En `pollos-gitops`: [`apps/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/apps) (App-of-Apps), [`tienda/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/tienda), [`infra/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/infra) y [`sealed-secrets/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/sealed-secrets) | [`docs/rol-b/`](Proyecto/pollos-app/docs/rol-b/README.md) |
| **C · SRE / Observabilidad** | En `pollos-gitops`: [`monitoring/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/monitoring) (alertas, dashboards, ServiceMonitors, Telegram). En este repo: [`loadtest/`](Proyecto/pollos-app/loadtest/) (k6) | [`docs/README.md`](Proyecto/pollos-app/docs/README.md) |

### 4. Demos y operación

| Qué | Dónde |
|---|---|
| Paso a paso de las demos (1: CI/CD, 2: persistencia y self-heal, 3: observabilidad, HPA) | [`06-como-correr-las-demos.md`](Proyecto/pollos-app/docs/equipo/06-como-correr-las-demos.md) |
| Manual de usuario: cómo usar cada URL y de dónde salen las contraseñas (ninguna está en Git) | [`01-manual-de-usuario.md`](Proyecto/pollos-app/docs/equipo/01-manual-de-usuario.md) |
| Manual técnico | [`02-manual-tecnico.md`](Proyecto/pollos-app/docs/equipo/02-manual-tecnico.md) |
| Importar y arrancar el clúster desde los `.ova` | [`04-exportar-e-importar-vms.md`](Proyecto/pollos-app/docs/equipo/04-exportar-e-importar-vms.md) |

### 5. Detalles a revisar en el código

- **Separación CI / CD:** Tekton solo escribe en `pollos-gitops` con commits `ci(<servicio>): <SHA>` ([historial](https://github.com/AAGCAaron/pollos-gitops/commits/main)). Después de `apps/root.yaml` no hay `kubectl apply` manual.
- **Imágenes inmutables:** se etiquetan con el SHA del commit, nunca `:latest` (ver los `kustomization.yaml` en [`pollos-gitops/tienda/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/tienda)).
- **Cero secretos en Git:** solo hay `SealedSecret` cifrados en [`sealed-secrets/`](https://github.com/AAGCAaron/pollos-gitops/tree/main/sealed-secrets) y un [`.env.example`](Proyecto/pollos-app/.env.example).
- **Resiliencia:** si `svc-cocina` o `svc-lealtad` se caen, la tienda sigue vendiendo (subscriber [`order-placed.ts`](Proyecto/pollos-app/svc-tienda/src/subscribers/order-placed.ts): timeout de 2 s y 3 reintentos).
- **Contrato técnico completo:** [`AGENTS.md`](AGENTS.md).

## Estructura local recomendada

Clona `pollos-gitops` dentro de `Proyecto/` para tener los dos repos lado a lado
(la carpeta está en `.gitignore` de este repo):

```bash
git clone https://github.com/AAGCAaron/Restaurante.git
cd Restaurante/Proyecto
git clone https://github.com/AAGCAaron/pollos-gitops.git
```

```text
Restaurante/
├── AGENTS.md                 # Contrato técnico del proyecto
└── Proyecto/
    ├── pollos-app/           # Este repo
    │   └── docs/             # PROPUESTA.md, documentación de los roles B y C
    └── pollos-gitops/        # Repo aparte (clonado aquí)
```

## Documentación

- [Guía del equipo](Proyecto/pollos-app/docs/equipo/README.md): mapa de la documentación, manuales de usuario y técnico, acceso remoto y exportar/importar las VMs
- [Propuesta técnica](Proyecto/pollos-app/docs/PROPUESTA.md)
- [Rol B · Plataforma / CD](Proyecto/pollos-app/docs/rol-b/README.md)
- [Rol C · Observabilidad](Proyecto/pollos-app/docs/README.md)
