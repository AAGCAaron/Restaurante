# Los Pollos Hermanos — Proyecto Final DevOps 2026

Restaurante de pollo en línea desplegado en Kubernetes con CI/CD y GitOps:
**Tekton construye, Argo CD despliega**.

El proyecto vive en dos repositorios:

| Repositorio | Contenido |
|---|---|
| **Este repo** (`Restaurante`) | Código de los microservicios en `Proyecto/pollos-app/` (frontend, svc-tienda, svc-cocina, svc-lealtad), pipelines de Tekton, scripts de k6 y documentación |
| [`pollos-gitops`](https://github.com/AAGCAaron/pollos-gitops) | Estado deseado que lee Argo CD: Applications, plataforma, tienda, monitoreo y Sealed Secrets |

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
